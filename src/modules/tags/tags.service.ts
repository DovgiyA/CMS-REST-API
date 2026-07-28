import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Tag } from './entities/tag.entity';
import { CreateTagDto, UpdateTagDto } from './dto/tag.dto';
import {
  PaginationDto,
  buildPaginationMeta,
  paginate,
} from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { AuditAction, EntityType } from '../../common/enums';
import { CacheInvalidationService } from '../../common/services/cache-invalidation.service';

@Injectable()
export class TagsService {
  constructor(
    @InjectRepository(Tag)
    private readonly tagsRepository: Repository<Tag>,
    private readonly auditService: AuditService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async findAll(query: PaginationDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { skip, take } = paginate(page, limit);

    const [data, total] = await this.tagsRepository.findAndCount({
      order: { name: 'ASC' },
      skip,
      take,
    });

    return {
      data,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(id: string): Promise<Tag> {
    const tag = await this.tagsRepository.findOne({ where: { id } });
    if (!tag) {
      throw new NotFoundException('Tag not found');
    }
    return tag;
  }

  async create(dto: CreateTagDto, actorId: string): Promise<Tag> {
    const existing = await this.tagsRepository.findOne({
      where: { name: dto.name },
    });
    if (existing) {
      throw new ConflictException('Tag name already exists');
    }

    const tag = this.tagsRepository.create(dto);
    const saved = await this.tagsRepository.save(tag);

    await this.auditService.log(
      EntityType.TAG,
      saved.id,
      AuditAction.CREATE,
      actorId,
      { name: saved.name },
    );

    await this.cacheInvalidation.invalidateTasksAndTags();
    return saved;
  }

  async update(id: string, dto: UpdateTagDto, actorId: string): Promise<Tag> {
    const tag = await this.findOne(id);

    if (dto.name && dto.name !== tag.name) {
      const existing = await this.tagsRepository.findOne({
        where: { name: dto.name },
      });
      if (existing) {
        throw new ConflictException('Tag name already exists');
      }
    }

    const before = { ...tag };
    Object.assign(tag, dto);
    const saved = await this.tagsRepository.save(tag);

    const changes = this.auditService.buildChanges(before, saved, ['name']);
    if (changes) {
      await this.auditService.log(
        EntityType.TAG,
        saved.id,
        AuditAction.UPDATE,
        actorId,
        changes,
      );
    }

    await this.cacheInvalidation.invalidateTasksAndTags();
    return saved;
  }

  async remove(id: string, actorId: string): Promise<void> {
    const tag = await this.findOne(id);
    await this.tagsRepository.softRemove(tag);

    await this.auditService.log(
      EntityType.TAG,
      id,
      AuditAction.DELETE,
      actorId,
    );

    await this.cacheInvalidation.invalidateTasksAndTags();
  }
}
