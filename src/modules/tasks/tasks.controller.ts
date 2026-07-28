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
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { TasksService } from './tasks.service';
import {
  AttachTagsDto,
  CreateTaskDto,
  TaskQueryDto,
  UpdateTaskDto,
} from './dto/task.dto';
import { Roles } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../../common/enums';
import { HttpCacheInterceptor } from '../../common/interceptors/http-cache.interceptor';

@ApiTags('Tasks')
@ApiHeader({ name: 'X-User-Id', required: true })
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Get()
  @UseInterceptors(HttpCacheInterceptor)
  @ApiOperation({ summary: 'List tasks with filters and pagination' })
  findAll(@Query() query: TaskQueryDto, @CurrentUser() currentUser: User) {
    return this.tasksService.findAll(query, currentUser);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get task by id' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: User,
  ) {
    return this.tasksService.findOne(id, currentUser);
  }

  @Post()
  @UseGuards(RolesGuard)
  @Roles(UserRole.AUTHOR, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create task (author, admin)' })
  create(@Body() dto: CreateTaskDto, @CurrentUser() currentUser: User) {
    return this.tasksService.create(dto, currentUser);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update task (owner or admin)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.tasksService.update(id, dto, currentUser);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete task (owner or admin)' })
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() currentUser: User,
  ) {
    await this.tasksService.remove(id, currentUser);
  }

  @Post(':id/tags')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Attach tags to task' })
  attachTags(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AttachTagsDto,
    @CurrentUser() currentUser: User,
  ) {
    return this.tasksService.attachTags(id, dto, currentUser);
  }

  @Delete(':id/tags/:tagId')
  @ApiOperation({ summary: 'Detach tag from task' })
  detachTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
    @CurrentUser() currentUser: User,
  ) {
    return this.tasksService.detachTag(id, tagId, currentUser);
  }
}
