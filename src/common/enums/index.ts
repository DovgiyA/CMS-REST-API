export enum UserRole {
  USER = 'user',
  AUTHOR = 'author',
  ADMIN = 'admin',
}

export enum UserStatus {
  ACTIVE = 'active',
  BLOCKED = 'blocked',
}

export enum TaskStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
}

export enum CommentStatus {
  VISIBLE = 'visible',
  HIDDEN = 'hidden',
}

export enum AuditAction {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
}

export enum EntityType {
  USER = 'user',
  TASK = 'task',
  TAG = 'tag',
  COMMENT = 'comment',
}
