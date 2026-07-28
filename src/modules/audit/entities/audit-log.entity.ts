import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { AuditAction, EntityType } from '../../../common/enums';
import { User } from '../../users/entities/user.entity';

@Entity('audit_logs')
@Index('IDX_audit_logs_entityType', ['entityType'])
@Index('IDX_audit_logs_entityId', ['entityId'])
@Index('IDX_audit_logs_userId', ['userId'])
@Index('IDX_audit_logs_createdAt', ['createdAt'])
@Index('IDX_audit_logs_entityType_entityId', ['entityType', 'entityId'])
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'enum', enum: EntityType })
  entityType: EntityType;

  @Column('uuid')
  entityId: string;

  @Column({ type: 'enum', enum: AuditAction })
  action: AuditAction;

  @Column({ type: 'jsonb', nullable: true })
  changes: Record<string, unknown> | null;

  @Column()
  userId: string;

  @ManyToOne(() => User, { eager: true })
  user: User;

  @CreateDateColumn()
  createdAt: Date;
}
