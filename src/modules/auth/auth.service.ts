import {
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { RefreshToken } from './entities/refresh-token.entity';
import { PasswordResetToken } from './entities/password-reset-token.entity';
import {
  ForgotPasswordDto,
  RefreshDto,
  ResetPasswordDto,
  SigninDto,
  SignupDto,
} from './dto/auth.dto';
import { UserRole, UserStatus } from '../../common/enums';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseDurationMs,
  verifyPassword,
} from './auth.utils';

export type JwtPayload = {
  sub: string;
  role: UserRole;
};

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepository: Repository<RefreshToken>,
    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokensRepository: Repository<PasswordResetToken>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async signup(dto: SignupDto) {
    const existing = await this.usersRepository.findOne({
      where: { email: dto.email },
    });
    if (existing) {
      throw new ConflictException('Email already exists');
    }

    const passwordHash = await hashPassword(dto.password);
    const user = this.usersRepository.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });

    const saved = await this.usersRepository.save(user);
    return this.toPublicUser(saved);
  }

  async signin(dto: SigninDto) {
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: dto.email })
      .getOne();

    if (!user || !(await verifyPassword(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.status === UserStatus.BLOCKED) {
      throw new ForbiddenException('User is blocked');
    }

    const tokens = await this.issueTokens(user);
    return {
      ...tokens,
      user: this.toPublicUser(user),
    };
  }

  async refresh(dto: RefreshDto) {
    let payload: JwtPayload;

    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(dto.refreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = hashToken(dto.refreshToken);
    const stored = await this.refreshTokensRepository.findOne({
      where: {
        userId: payload.sub,
        tokenHash,
        expiresAt: MoreThan(new Date()),
      },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = await this.usersRepository.findOne({
      where: { id: payload.sub },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (user.status === UserStatus.BLOCKED) {
      throw new ForbiddenException('User is blocked');
    }

    const accessToken = await this.signAccessToken(user);
    return {
      accessToken,
      refreshToken: dto.refreshToken,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const user = await this.usersRepository.findOne({
      where: { email: dto.email },
    });

    // Avoid email enumeration: always return a generic message when user missing
    if (!user) {
      return {
        message: 'If the email exists, a reset token has been issued',
        resetToken: null as string | null,
      };
    }

    const resetToken = generateOpaqueToken();
    const expiresIn = this.configService.get<string>(
      'JWT_ACCESS_EXPIRES',
      '15m',
    );

    await this.passwordResetTokensRepository.save(
      this.passwordResetTokensRepository.create({
        userId: user.id,
        tokenHash: hashToken(resetToken),
        expiresAt: new Date(Date.now() + parseDurationMs(expiresIn)),
        usedAt: null,
      }),
    );

    return {
      message: 'If the email exists, a reset token has been issued',
      // Skeleton: return token in response instead of sending email
      resetToken,
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashToken(dto.token);
    const stored = await this.passwordResetTokensRepository.findOne({
      where: {
        tokenHash,
        usedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });

    if (!stored) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: stored.userId })
      .getOne();

    if (!user) {
      throw new UnauthorizedException('Invalid or expired reset token');
    }

    user.passwordHash = await hashPassword(dto.newPassword);
    await this.usersRepository.save(user);

    stored.usedAt = new Date();
    await this.passwordResetTokensRepository.save(stored);

    // Invalidate existing refresh sessions after password change
    await this.refreshTokensRepository.delete({ userId: user.id });

    return { message: 'Password has been reset' };
  }

  private async issueTokens(user: User) {
    const accessToken = await this.signAccessToken(user);
    const refreshExpires = this.configService.getOrThrow<string>(
      'JWT_REFRESH_EXPIRES',
    );
    const refreshToken = await this.jwtService.signAsync(
      { sub: user.id, role: user.role } satisfies JwtPayload,
      {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
        expiresIn: refreshExpires as `${number}${'s' | 'm' | 'h' | 'd'}`,
      },
    );

    await this.refreshTokensRepository.save(
      this.refreshTokensRepository.create({
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + parseDurationMs(refreshExpires)),
      }),
    );

    return { accessToken, refreshToken };
  }

  private async signAccessToken(user: User): Promise<string> {
    const expiresIn = this.configService.getOrThrow<string>(
      'JWT_ACCESS_EXPIRES',
    );

    return this.jwtService.signAsync(
      { sub: user.id, role: user.role } satisfies JwtPayload,
      {
        secret: this.configService.getOrThrow<string>('JWT_SECRET'),
        expiresIn: expiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
      },
    );
  }

  private toPublicUser(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
