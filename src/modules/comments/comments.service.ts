import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Comment } from './entities/comment.entity';
import {
  CreateCommentDto,
  UpdateCommentDto,
  UpdateCommentStatusDto,
} from './dto/comment.dto';
import { TasksService } from '../tasks/tasks.service';
import { AuditService } from '../audit/audit.service';
import {
  AuditAction,
  CommentStatus,
  EntityType,
  UserRole,
} from '../../common/enums';
import { User } from '../users/entities/user.entity';

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
    private readonly tasksService: TasksService,
    private readonly auditService: AuditService,
  ) {}

  async findByTask(taskId: string, currentUser: User): Promise<Comment[]> {
    await this.tasksService.findOne(taskId, currentUser);

    const qb = this.commentsRepository
      .createQueryBuilder('comment')
      .leftJoinAndSelect('comment.user', 'user')
      .where('comment.taskId = :taskId', { taskId })
      .orderBy('comment.createdAt', 'ASC');

    if (currentUser.role !== UserRole.ADMIN) {
      qb.andWhere('comment.status = :visible', {
        visible: CommentStatus.VISIBLE,
      });
    }

    return qb.getMany();
  }

  async findOne(id: string): Promise<Comment> {
    const comment = await this.commentsRepository.findOne({
      where: { id },
      relations: { user: true, task: true },
    });
    if (!comment) {
      throw new NotFoundException('Comment not found');
    }
    return comment;
  }

  async create(
    taskId: string,
    dto: CreateCommentDto,
    currentUser: User,
  ): Promise<Comment> {
    await this.tasksService.findOne(taskId, currentUser);

    const comment = this.commentsRepository.create({
      ...dto,
      taskId,
      userId: currentUser.id,
    });
    const saved = await this.commentsRepository.save(comment);

    await this.auditService.log(
      EntityType.COMMENT,
      saved.id,
      AuditAction.CREATE,
      currentUser.id,
      { taskId, content: saved.content },
    );

    return this.findOne(saved.id);
  }

  async update(
    id: string,
    dto: UpdateCommentDto,
    currentUser: User,
  ): Promise<Comment> {
    const comment = await this.findOne(id);

    if (comment.userId !== currentUser.id) {
      throw new ForbiddenException('Can only edit own comments');
    }

    const before = { ...comment };
    comment.content = dto.content;
    const saved = await this.commentsRepository.save(comment);

    const changes = this.auditService.buildChanges(before, saved, ['content']);
    if (changes) {
      await this.auditService.log(
        EntityType.COMMENT,
        saved.id,
        AuditAction.UPDATE,
        currentUser.id,
        changes,
      );
    }

    return this.findOne(saved.id);
  }

  async updateStatus(
    id: string,
    dto: UpdateCommentStatusDto,
    currentUser: User,
  ): Promise<Comment> {
    const comment = await this.findOne(id);
    const task = await this.tasksService.findOne(comment.taskId, currentUser);

    if (
      currentUser.role !== UserRole.ADMIN &&
      task.authorId !== currentUser.id
    ) {
      throw new ForbiddenException(
        'Only task author or admin can change comment status',
      );
    }

    const before = { ...comment };
    comment.status = dto.status;
    const saved = await this.commentsRepository.save(comment);

    const changes = this.auditService.buildChanges(before, saved, ['status']);
    if (changes) {
      await this.auditService.log(
        EntityType.COMMENT,
        saved.id,
        AuditAction.UPDATE,
        currentUser.id,
        changes,
      );
    }

    return this.findOne(saved.id);
  }

  async remove(id: string, currentUser: User): Promise<void> {
    const comment = await this.findOne(id);

    if (
      comment.userId !== currentUser.id &&
      currentUser.role !== UserRole.ADMIN
    ) {
      throw new ForbiddenException('Cannot delete this comment');
    }

    await this.commentsRepository.softRemove(comment);

    await this.auditService.log(
      EntityType.COMMENT,
      id,
      AuditAction.DELETE,
      currentUser.id,
    );
  }
}
