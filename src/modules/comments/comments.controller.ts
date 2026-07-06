import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CommentsService } from './comments.service';
import {
  CreateCommentDto,
  UpdateCommentDto,
  UpdateCommentStatusDto,
} from './dto/comment.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';

@ApiTags('Comments')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller()
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get('tasks/:taskId/comments')
  @ApiOperation({
    summary: 'List comments for task (visible only for non-admin)',
  })
  findByTask(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @CurrentUser() currentUser: User,
  ) {
    return this.commentsService.findByTask(taskId, currentUser);
  }

  @Post('tasks/:taskId/comments')
  @ApiOperation({ summary: 'Create comment' })
  create(
    @Param('taskId', ParseUUIDPipe) taskId: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.commentsService.create(taskId, dto, currentUser);
  }

  @Patch('comments/:id')
  @ApiOperation({ summary: 'Update own comment' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommentDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.commentsService.update(id, dto, currentUser);
  }

  @Patch('comments/:id/status')
  @ApiOperation({ summary: 'Hide/show comment (task author or admin)' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCommentStatusDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.commentsService.updateStatus(id, dto, currentUser);
  }

  @Delete('comments/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete comment (owner or admin)' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: User,
  ) {
    await this.commentsService.remove(id, currentUser);
  }
}
