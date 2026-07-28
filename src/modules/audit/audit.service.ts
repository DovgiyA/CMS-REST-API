import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditLog } from './entities/audit-log.entity';
import { AuditAction, EntityType } from '../../common/enums';
import {
  PaginationDto,
  buildPaginationMeta,
  paginate,
} from '../../common/dto/pagination.dto';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLog)
    private readonly auditRepository: Repository<AuditLog>,
  ) {}

  async log(
    entityType: EntityType,
    entityId: string,
    action: AuditAction,
    userId: string,
    changes?: Record<string, unknown> | null,
  ): Promise<void> {
    const entry = this.auditRepository.create({
      entityType,
      entityId,
      action,
      userId,
      changes: changes ?? null,
    });
    await this.auditRepository.save(entry);
  }

  buildChanges<T extends object>(
    before: T,
    after: T,
    fields: (keyof T)[],
  ): Record<string, { from: unknown; to: unknown }> | null {
    const changes: Record<string, { from: unknown; to: unknown }> = {};

    for (const field of fields) {
      if (before[field] !== after[field]) {
        changes[String(field)] = { from: before[field], to: after[field] };
      }
    }

    return Object.keys(changes).length > 0 ? changes : null;
  }

  async findAll(query: PaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { skip, take } = paginate(page, limit);

    const [data, total] = await this.auditRepository.findAndCount({
      order: { createdAt: 'DESC' },
      skip,
      take,
    });

    return {
      data,
      meta: buildPaginationMeta(page, limit, total),
    };
  }
}
