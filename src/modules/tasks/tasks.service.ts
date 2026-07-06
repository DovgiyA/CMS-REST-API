import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Task } from './entities/task.entity';
import {
  AttachTagsDto,
  CreateTaskDto,
  TaskQueryDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { buildPaginationMeta, paginate } from '../../common/dto/pagination.dto';
import { AuditService } from '../audit/audit.service';
import { TagsService } from '../tags/tags.service';
import {
  AuditAction,
  EntityType,
  TaskStatus,
  UserRole,
} from '../../common/enums';
import { User } from '../users/entities/user.entity';
import { CacheInvalidationService } from '../../common/services/cache-invalidation.service';
import { createHash } from 'crypto';

@Injectable()
export class TasksService {
  constructor(
    @InjectRepository(Task)
    private readonly tasksRepository: Repository<Task>,
    private readonly tagsService: TagsService,
    private readonly auditService: AuditService,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  static buildCacheKey(query: TaskQueryDto, userRole: UserRole): string {
    const raw = JSON.stringify({ ...query, role: userRole });
    return `tasks:${createHash('md5').update(raw).digest('hex')}`;
  }

  private assertCanManage(task: Task, user: User): void {
    if (user.role === UserRole.ADMIN) {
      return;
    }
    if (user.role === UserRole.AUTHOR && task.authorId === user.id) {
      return;
    }
    throw new ForbiddenException('Cannot manage this task');
  }

  async findAll(query: TaskQueryDto, currentUser: User) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { skip, take } = paginate(page, limit);

    const qb = this.tasksRepository
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.author', 'author')
      .leftJoinAndSelect('task.tags', 'tags');

    if (currentUser.role === UserRole.USER) {
      qb.andWhere('task.status = :published', {
        published: TaskStatus.PUBLISHED,
      });
    } else if (currentUser.role === UserRole.AUTHOR) {
      qb.andWhere('(task.authorId = :authorId OR task.status = :published)', {
        authorId: currentUser.id,
        published: TaskStatus.PUBLISHED,
      });
    }

    if (query.status) {
      qb.andWhere('task.status = :status', { status: query.status });
    }

    if (query.author) {
      qb.andWhere('task.authorId = :filterAuthor', {
        filterAuthor: query.author,
      });
    }

    if (query.tag) {
      qb.andWhere('tags.id = :tagId', { tagId: query.tag });
    }

    if (query.q) {
      qb.andWhere('(task.title ILIKE :q OR task.content ILIKE :q)', {
        q: `%${query.q}%`,
      });
    }

    qb.orderBy('task.createdAt', 'DESC').skip(skip).take(take);

    const [data, total] = await qb.getManyAndCount();

    return {
      data,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async findOne(id: string, currentUser: User): Promise<Task> {
    const task = await this.tasksRepository.findOne({
      where: { id },
      relations: { author: true, tags: true },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (
      currentUser.role === UserRole.USER &&
      task.status !== TaskStatus.PUBLISHED
    ) {
      throw new ForbiddenException('Task is not published');
    }

    if (
      currentUser.role === UserRole.AUTHOR &&
      task.authorId !== currentUser.id &&
      task.status !== TaskStatus.PUBLISHED
    ) {
      throw new ForbiddenException('Task is not accessible');
    }

    return task;
  }

  async create(dto: CreateTaskDto, currentUser: User): Promise<Task> {
    const task = this.tasksRepository.create({
      ...dto,
      authorId: currentUser.id,
    });
    const saved = await this.tasksRepository.save(task);

    await this.auditService.log(
      EntityType.TASK,
      saved.id,
      AuditAction.CREATE,
      currentUser.id,
      { title: saved.title, status: saved.status },
    );

    await this.cacheInvalidation.invalidateTasksAndTags();
    return this.findOne(saved.id, currentUser);
  }

  async update(
    id: string,
    dto: UpdateTaskDto,
    currentUser: User,
  ): Promise<Task> {
    const task = await this.findOne(id, currentUser);
    this.assertCanManage(task, currentUser);

    const before = { ...task };
    Object.assign(task, dto);
    const saved = await this.tasksRepository.save(task);

    const changes = this.auditService.buildChanges(before, saved, [
      'title',
      'content',
      'status',
    ]);

    if (changes) {
      await this.auditService.log(
        EntityType.TASK,
        saved.id,
        AuditAction.UPDATE,
        currentUser.id,
        changes,
      );
    }

    await this.cacheInvalidation.invalidateTasksAndTags();
    return this.findOne(saved.id, currentUser);
  }

  async remove(id: string, currentUser: User): Promise<void> {
    const task = await this.findOne(id, currentUser);
    this.assertCanManage(task, currentUser);
    await this.tasksRepository.softRemove(task);

    await this.auditService.log(
      EntityType.TASK,
      id,
      AuditAction.DELETE,
      currentUser.id,
    );

    await this.cacheInvalidation.invalidateTasksAndTags();
  }

  async attachTags(
    id: string,
    dto: AttachTagsDto,
    currentUser: User,
  ): Promise<Task> {
    const task = await this.findOne(id, currentUser);
    this.assertCanManage(task, currentUser);

    const tags = await Promise.all(
      dto.tagIds.map((tagId) => this.tagsService.findOne(tagId)),
    );

    task.tags = [...(task.tags ?? []), ...tags].filter(
      (tag, index, self) => self.findIndex((t) => t.id === tag.id) === index,
    );

    await this.tasksRepository.save(task);
    await this.cacheInvalidation.invalidateTasksAndTags();
    return this.findOne(id, currentUser);
  }

  async detachTag(id: string, tagId: string, currentUser: User): Promise<Task> {
    const task = await this.findOne(id, currentUser);
    this.assertCanManage(task, currentUser);

    task.tags = (task.tags ?? []).filter((tag) => tag.id !== tagId);
    await this.tasksRepository.save(task);
    await this.cacheInvalidation.invalidateTasksAndTags();
    return this.findOne(id, currentUser);
  }
}
