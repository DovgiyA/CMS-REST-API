import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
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
import { normalizeEmail } from '../../common/utils/email.util';
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseDurationMs,
  verifyPassword,
} from './auth.utils';
import { MailService } from './mail.service';
import { isUniqueViolation } from '../../common/utils/db-error.util';

export type JwtPayload = {
  sub: string;
  role: UserRole;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokensRepository: Repository<RefreshToken>,
    @InjectRepository(PasswordResetToken)
    private readonly passwordResetTokensRepository: Repository<PasswordResetToken>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    private readonly dataSource: DataSource,
  ) {}

  async signup(dto: SignupDto) {
    const email = normalizeEmail(dto.email);

    const existing = await this.usersRepository.findOne({
      where: { email },
    });
    if (existing) {
      throw new ConflictException('Email already exists');
    }

    const passwordHash = await hashPassword(dto.password);
    const user = this.usersRepository.create({
      name: dto.name,
      email,
      passwordHash,
      role: UserRole.USER,
      status: UserStatus.ACTIVE,
    });

    try {
      const saved = await this.usersRepository.save(user);
      return this.toPublicUser(saved);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }
  }

  async signin(dto: SigninDto) {
    const email = normalizeEmail(dto.email);
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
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
    const email = normalizeEmail(dto.email);
    const generic = {
      message: 'If the email exists, a reset token has been issued',
    };

    const user = await this.usersRepository.findOne({
      where: { email },
    });

    // Avoid email enumeration
    if (!user) {
      return generic;
    }

    const resetToken = generateOpaqueToken();
    const expiresIn = this.configService.getOrThrow<string>(
      'PASSWORD_RESET_EXPIRES',
    );

    await this.passwordResetTokensRepository.save(
      this.passwordResetTokensRepository.create({
        userId: user.id,
        tokenHash: hashToken(resetToken),
        expiresAt: new Date(Date.now() + parseDurationMs(expiresIn)),
        usedAt: null,
      }),
    );

    try {
      await this.mailService.sendPasswordReset(user.email, resetToken);
    } catch (error) {
      this.logger.error(
        `Password reset email failed for ${user.email}`,
        error instanceof Error ? error.stack : undefined,
      );
      // Still return generic message — do not leak delivery status
    }

    return generic;
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = hashToken(dto.token);

    await this.dataSource.transaction(async (manager) => {
      const stored = await manager.findOne(PasswordResetToken, {
        where: {
          tokenHash,
          usedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        lock: { mode: 'pessimistic_write' },
      });

      if (!stored) {
        throw new UnauthorizedException('Invalid or expired reset token');
      }

      const user = await manager
        .createQueryBuilder(User, 'user')
        .addSelect('user.passwordHash')
        .where('user.id = :id', { id: stored.userId })
        .setLock('pessimistic_write')
        .getOne();

      if (!user) {
        throw new UnauthorizedException('Invalid or expired reset token');
      }

      user.passwordHash = await hashPassword(dto.newPassword);
      await manager.save(user);

      stored.usedAt = new Date();
      await manager.save(stored);

      // Invalidate all sessions for this user after password change
      await manager.delete(RefreshToken, { userId: user.id });
    });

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
