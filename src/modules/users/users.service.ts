import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { CreateUserDto, UpdateUserDto } from './dto/user.dto';
import {
  PaginationDto,
  buildPaginationMeta,
  paginate,
} from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { AuditAction, EntityType, UserRole } from '../../common/enums';
import { hashPassword } from '../auth/auth.utils';
import { normalizeEmail } from '../../common/utils/email.util';
import { isUniqueViolation } from '../../common/utils/db-error.util';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly auditService: AuditService,
  ) {}

  async findAll(query: PaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { skip, take } = paginate(page, limit);

    const [data, total] = await this.usersRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip,
      take,
    });

    return {
      data,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(id: string): Promise<User> {
    const user = await this.usersRepository.findOne({ where: { id } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  async create(dto: CreateUserDto, actorId: string): Promise<User> {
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
      role: dto.role,
      status: dto.status,
    });

    try {
      const saved = await this.usersRepository.save(user);

      await this.auditService.log(
        EntityType.USER,
        saved.id,
        AuditAction.CREATE,
        actorId,
        { name: saved.name, email: saved.email, role: saved.role },
      );

      return saved;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }
  }

  async update(id: string, dto: UpdateUserDto, actor: User): Promise<User> {
    const user = await this.findOne(id);

    if (actor.role !== UserRole.ADMIN && actor.id !== id) {
      throw new ForbiddenException('Cannot update other users');
    }

    if (actor.role !== UserRole.ADMIN) {
      if (
        dto.role !== undefined ||
        dto.status !== undefined ||
        dto.email !== undefined
      ) {
        throw new ForbiddenException(
          'Only admin can change role, status or email',
        );
      }
    }

    const nextEmail =
      dto.email !== undefined ? normalizeEmail(dto.email) : undefined;

    if (nextEmail && nextEmail !== user.email) {
      const existing = await this.usersRepository.findOne({
        where: { email: nextEmail },
      });
      if (existing) {
        throw new ConflictException('Email already exists');
      }
    }

    const before = { ...user };
    Object.assign(user, dto);
    if (nextEmail) {
      user.email = nextEmail;
    }

    try {
      const saved = await this.usersRepository.save(user);

      const changes = this.auditService.buildChanges(before, saved, [
        'name',
        'email',
        'role',
        'status',
      ]);

      if (changes) {
        await this.auditService.log(
          EntityType.USER,
          saved.id,
          AuditAction.UPDATE,
          actor.id,
          changes,
        );
      }

      return saved;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email already exists');
      }
      throw error;
    }
  }

  async remove(id: string, actorId: string): Promise<void> {
    const user = await this.findOne(id);
    await this.usersRepository.softRemove(user);

    await this.auditService.log(
      EntityType.USER,
      id,
      AuditAction.DELETE,
      actorId,
    );
  }
}
