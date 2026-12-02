import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import type { AuthUserPayload } from '../auth/current-user.decorator';
import {
  PaginationQueryDto,
  type PaginatedResult,
} from '../common/dto/pagination-query.dto';
import { MinioService } from '../minio/minio.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AssetsService } from '../assets/assets.service';
import { User, UserRole } from '../users/entities/user.entity';
import { ZoneName } from '../zones/enums/zone-name.enum';
import { ZonesService } from '../zones/zones.service';
import { CreateSupportRequestDto } from './dto/create-support-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import type { UpdateableRequestStatus } from './dto/update-request-status.dto';
import {
  RequestStatus,
  RequestType,
  SupportRequest,
} from './entities/support-request.entity';
import {
  isAllowedRequestDocument,
  REQUEST_DOCUMENT_MAX_BYTES,
} from './request-document.constants';

@Injectable()
export class RequestsService {
  constructor(
    @InjectRepository(SupportRequest)
    private readonly requestsRepository: Repository<SupportRequest>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly notificationsService: NotificationsService,
    private readonly assetsService: AssetsService,
    private readonly zonesService: ZonesService,
    private readonly minioService: MinioService,
  ) {}

  private formatRequestCode(id: number): string {
    return `REQ-${String(id).padStart(2, '0')}`;
  }

  private mapUserSummary(user: User | null | undefined) {
    if (!user) return null;
    return {
      id: user.id,
      name: user.profile
        ? [user.profile.firstName, user.profile.lastName]
            .filter(Boolean)
            .join(' ')
        : '',
      aliasName: user.aliasName,
      department: user.profile?.department || '',
      empNo: user.profile?.empNo || '',
    };
  }

  private mapRow(row: SupportRequest) {
    const { attachmentKey, ...rest } = row;
    return {
      ...rest,
      requestCode: row.requestCode || this.formatRequestCode(row.id),
      hasAttachment: Boolean(attachmentKey),
      attachmentName: row.attachmentName,
      attachmentMimeType: row.attachmentMimeType,
      attachmentSize: row.attachmentSize,
      user: this.mapUserSummary(row.user),
      assignee: this.mapUserSummary(row.assignee),
    };
  }

  private assertOptionalDocument(file?: Express.Multer.File) {
    if (!file) return;
    if (file.size > REQUEST_DOCUMENT_MAX_BYTES) {
      throw new BadRequestException('Document must be at most 10 MB');
    }
    if (!isAllowedRequestDocument(file)) {
      throw new BadRequestException('Only PDF or Word files are allowed');
    }
  }

  async create(
    userId: string,
    dto: CreateSupportRequestDto,
    file?: Express.Multer.File,
  ) {
    this.assertOptionalDocument(file);
    let selectedAssets: Awaited<
      ReturnType<AssetsService['assertSelectedAssets']>
    > | null = null;
    let zone: ZoneName;

    try {
      const validated = await this.zonesService.assertNames([dto.zone]);
      zone = validated[0];
    } catch (err) {
      throw new BadRequestException(
        err instanceof Error ? err.message : 'Invalid zone selected',
      );
    }

    if (!zone) {
      throw new BadRequestException('Select a valid zone');
    }

    if (dto.requestType === RequestType.DEVICE) {
      try {
        selectedAssets = await this.assetsService.assertSelectedAssets(
          dto.selectedAssets ?? [],
        );
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error ? err.message : 'Invalid assets selected',
        );
      }

      if (!selectedAssets.length) {
        throw new BadRequestException('Select at least one asset');
      }
    }

    const request = this.requestsRepository.create({
      userId,
      assigneeId: null,
      requestType: dto.requestType,
      status: RequestStatus.SUBMITTED,
      title: dto.title.trim(),
      zone,
      location: dto.location.trim(),
      description: (dto.description || '').trim(),
      selectedAssets,
      attachmentKey: null,
      attachmentName: null,
      attachmentMimeType: null,
      attachmentSize: null,
    });

    const savedRequest = await this.requestsRepository.save(request);
    savedRequest.requestCode = this.formatRequestCode(savedRequest.id);

    if (file) {
      try {
        const uploaded = await this.minioService.uploadRequestDocument(
          file,
          savedRequest.id,
        );
        savedRequest.attachmentKey = uploaded.key;
        savedRequest.attachmentName = uploaded.originalName;
        savedRequest.attachmentMimeType = uploaded.mimeType;
        savedRequest.attachmentSize = uploaded.size;
      } catch (err) {
        throw new BadRequestException(
          err instanceof Error
            ? `Failed to upload document: ${err.message}`
            : 'Failed to upload document',
        );
      }
    }

    await this.requestsRepository.save(savedRequest);

    await this.notificationsService.notifyRequestCreated(
      savedRequest.id,
      savedRequest.title,
      userId,
    );

    return this.mapRow(savedRequest);
  }

  async getAttachmentDownloadUrl(id: number, user: AuthUserPayload) {
    const request = await this.requestsRepository.findOne({ where: { id } });
    if (!request) {
      throw new NotFoundException('Request not found');
    }

    const isOwner = request.userId === user.id;
    const canViewAll =
      user.role === UserRole.ADMIN || user.role === UserRole.TICKET_ASSIGNEE;
    if (!isOwner && !canViewAll) {
      throw new ForbiddenException('You cannot access this attachment');
    }

    if (!request.attachmentKey) {
      throw new NotFoundException('No document attached to this request');
    }

    const url = await this.minioService.getPresignedUrl(request.attachmentKey);
    return {
      url,
      fileName: request.attachmentName,
      mimeType: request.attachmentMimeType,
      size: request.attachmentSize,
    };
  }

  async findMine(
    userId: string,
    query: PaginationQueryDto,
  ): Promise<PaginatedResult<SupportRequest>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const search = query.search?.trim();

    const qb = this.requestsRepository
      .createQueryBuilder('request')
      .where('request.userId = :userId', { userId })
      .orderBy('request.id', 'DESC');

    if (search) {
      qb.andWhere(
        '(request.title LIKE :search OR request.location LIKE :search OR request.description LIKE :search OR request.requestType LIKE :search OR request.status LIKE :search OR request.requestCode LIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [data, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: data.map((row) => ({
        ...row,
        requestCode: row.requestCode || this.formatRequestCode(row.id),
      })),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findAll(
    query: ListRequestsQueryDto,
    currentUser: AuthUserPayload,
  ): Promise<PaginatedResult<ReturnType<RequestsService['mapRow']>>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const search = query.search?.trim();

    const qb = this.requestsRepository
      .createQueryBuilder('request')
      .leftJoinAndSelect('request.user', 'user')
      .leftJoinAndSelect('user.profile', 'profile')
      .leftJoinAndSelect('request.assignee', 'assignee')
      .leftJoinAndSelect('assignee.profile', 'assigneeProfile')
      .orderBy('request.id', 'DESC');

    if (currentUser.role === UserRole.TICKET_ASSIGNEE) {
      qb.andWhere('request.assigneeId = :myAssigneeId', {
        myAssigneeId: currentUser.id,
      });
    } else if (query.unassigned === true) {
      qb.andWhere('request.assigneeId IS NULL');
    } else if (query.unassigned === false) {
      qb.andWhere('request.assigneeId IS NOT NULL');
    } else if (query.assigneeId) {
      qb.andWhere('request.assigneeId = :filterAssigneeId', {
        filterAssigneeId: query.assigneeId,
      });
    }

    if (query.requestType) {
      qb.andWhere('request.requestType = :requestType', {
        requestType: query.requestType,
      });
    }

    if (query.status) {
      qb.andWhere('request.status = :status', {
        status: query.status,
      });
    }

    if (search) {
      qb.andWhere(
        `(request.title LIKE :search
          OR request.location LIKE :search
          OR request.description LIKE :search
          OR request.requestType LIKE :search
          OR request.status LIKE :search
          OR request.requestCode LIKE :search
          OR user.aliasName LIKE :search
          OR profile.aliasName LIKE :search
          OR profile.department LIKE :search
          OR assignee.aliasName LIKE :search
          OR CAST(request.id AS CHAR) LIKE :search)`,
        { search: `%${search}%` },
      );
    }

    const [rows, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: rows.map((row) => this.mapRow(row)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findOne(id: number, currentUser: AuthUserPayload) {
    const row = await this.requestsRepository.findOne({
      where: { id },
      relations: [
        'user',
        'user.profile',
        'assignee',
        'assignee.profile',
      ],
    });
    if (!row) {
      throw new NotFoundException('Request not found');
    }

    if (
      currentUser.role === UserRole.TICKET_ASSIGNEE &&
      row.assigneeId !== currentUser.id
    ) {
      throw new ForbiddenException(
        'You can only view tickets assigned to you',
      );
    }

    return this.mapRow(row);
  }

  async findMineOne(userId: string, id: number) {
    const row = await this.requestsRepository.findOne({
      where: { id },
      relations: ['user', 'user.profile', 'assignee', 'assignee.profile'],
    });
    if (!row) {
      throw new NotFoundException('Request not found');
    }
    if (row.userId !== userId) {
      throw new ForbiddenException('You can only view your own requests');
    }

    return this.mapRow(row);
  }

  async assign(id: number, assigneeId: string, actorId: string) {
    const request = await this.requestsRepository.findOne({ where: { id } });
    if (!request) {
      throw new NotFoundException('Request not found');
    }

    const openStatuses: RequestStatus[] = [
      RequestStatus.SUBMITTED,
      RequestStatus.IN_PROGRESS,
      RequestStatus.PENDING_USER,
      RequestStatus.PENDING_VENDOR,
      RequestStatus.ON_HOLD,
    ];

    if (!openStatuses.includes(request.status)) {
      throw new BadRequestException(
        'Closed requests cannot be assigned',
      );
    }

    const assignee = await this.usersRepository.findOne({
      where: { id: assigneeId },
      relations: ['profile'],
    });

    if (!assignee || !assignee.isActive) {
      throw new BadRequestException('Selected assignee was not found');
    }

    if (assignee.role !== UserRole.TICKET_ASSIGNEE) {
      throw new BadRequestException(
        'Assignee must have the Ticket Assignee role',
      );
    }

    request.assigneeId = assignee.id;
    const savedRequest = await this.requestsRepository.save(request);

    await this.notificationsService.clearRequestCreatedNotification(
      savedRequest.id,
    );
    await this.notificationsService.notifyRequestAssigned(
      savedRequest.id,
      savedRequest.title,
      assignee.id,
      actorId,
    );

    const withRelations = await this.requestsRepository.findOne({
      where: { id: savedRequest.id },
      relations: [
        'user',
        'user.profile',
        'assignee',
        'assignee.profile',
      ],
    });

    return this.mapRow(withRelations!);
  }

  async updateStatus(
    id: number,
    status: UpdateableRequestStatus,
    comment: string | undefined,
    senderId: string,
  ) {
    const request = await this.requestsRepository.findOne({ where: { id } });
    if (!request) {
      throw new NotFoundException('Request not found');
    }

    if (!request.assigneeId) {
      throw new BadRequestException(
        'Request must be assigned before status can be updated',
      );
    }

    if (request.assigneeId !== senderId) {
      throw new ForbiddenException(
        'Only the assigned ticket assignee can update this request',
      );
    }

    const openStatuses: RequestStatus[] = [
      RequestStatus.SUBMITTED,
      RequestStatus.IN_PROGRESS,
      RequestStatus.PENDING_USER,
      RequestStatus.PENDING_VENDOR,
      RequestStatus.ON_HOLD,
    ];

    if (!openStatuses.includes(request.status)) {
      throw new BadRequestException('Request status has already been updated');
    }

    const workflowStatuses = [
      'IN_PROGRESS',
      'PENDING_USER',
      'PENDING_VENDOR',
      'ON_HOLD',
    ] as const;

    const isWorkflowStatus = (
      workflowStatuses as readonly string[]
    ).includes(status);

    if (request.requestType === RequestType.DEVICE) {
      if (
        !isWorkflowStatus &&
        status !== 'FULFILLED' &&
        status !== 'REJECTED'
      ) {
        throw new BadRequestException(
          'Device requests can only be Fulfilled, Rejected, or set to a workflow status',
        );
      }
    } else if (
      !isWorkflowStatus &&
      status !== 'RESOLVED' &&
      status !== 'CLOSED'
    ) {
      throw new BadRequestException(
        'IT support tickets can only be Resolved, Closed, or set to a workflow status',
      );
    }

    if (status === request.status) {
      throw new BadRequestException('Select a different status');
    }

    const trimmedComment = (comment || '').trim();

    request.status = status as RequestStatus;
    request.adminComment = trimmedComment || null;
    const savedRequest = await this.requestsRepository.save(request);
    await this.notificationsService.clearRequestCreatedNotification(
      savedRequest.id,
    );
    await this.notificationsService.notifyRequestStatusChanged(
      savedRequest.id,
      savedRequest.title,
      savedRequest.status,
      savedRequest.userId,
      senderId,
    );

    return savedRequest;
  }
}
