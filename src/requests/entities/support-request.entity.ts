import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity';
import { ZoneName } from '../../zones/enums/zone-name.enum';
import type { SelectedAssetLine } from '../types/selected-asset-line';

export enum RequestType {
  DEVICE = 'DEVICE',
  IT_SUPPORT = 'IT_SUPPORT',
}

export enum RequestStatus {
  SUBMITTED = 'SUBMITTED',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  IN_PROGRESS = 'IN_PROGRESS',
  PENDING_USER = 'PENDING_USER',
  PENDING_VENDOR = 'PENDING_VENDOR',
  ON_HOLD = 'ON_HOLD',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
  FULFILLED = 'FULFILLED',
}

@Entity('support_requests')
export class SupportRequest {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'varchar', length: 20, unique: true, nullable: true })
  requestCode: string | null;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'varchar', length: 36, nullable: true })
  assigneeId: string | null;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'assigneeId' })
  assignee: User | null;

  @Column({ type: 'enum', enum: RequestType })
  requestType: RequestType;

  @Column({
    type: 'enum',
    enum: RequestStatus,
    default: RequestStatus.SUBMITTED,
  })
  status: RequestStatus;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'enum', enum: ZoneName })
  zone: ZoneName;

  @Column({ type: 'varchar', length: 500 })
  location: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'json', nullable: true })
  selectedAssets: SelectedAssetLine[] | null;

  @Column({ type: 'text', nullable: true })
  adminComment: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  attachmentKey: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  attachmentName: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  attachmentMimeType: string | null;

  @Column({ type: 'int', nullable: true })
  attachmentSize: number | null;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
