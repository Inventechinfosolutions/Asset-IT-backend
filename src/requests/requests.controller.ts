import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { CurrentUser } from '../auth/current-user.decorator';
import type { AuthUserPayload } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { Permissions } from '../roles/permission.constants';
import { RequirePermissions } from '../roles/permissions.decorator';
import { PermissionsGuard } from '../roles/permissions.guard';
import { AssignRequestDto } from './dto/assign-request.dto';
import { CreateSupportRequestDto } from './dto/create-support-request.dto';
import { ListRequestsQueryDto } from './dto/list-requests-query.dto';
import { UpdateRequestStatusDto } from './dto/update-request-status.dto';
import { REQUEST_DOCUMENT_MAX_BYTES } from './request-document.constants';
import { RequestsService } from './requests.service';

@Controller('requests')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RequestsController {
  constructor(private readonly requestsService: RequestsService) {}

  @Post()
  @RequirePermissions(Permissions.REQUESTS_CREATE)
  @UseInterceptors(
    FileInterceptor('document', {
      storage: memoryStorage(),
      limits: { fileSize: REQUEST_DOCUMENT_MAX_BYTES },
    }),
  )
  create(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreateSupportRequestDto,
    @UploadedFile() document?: Express.Multer.File,
  ) {
    return this.requestsService.create(user.id, dto, document);
  }

  @Get('mine')
  @RequirePermissions(Permissions.REQUESTS_VIEW_OWN)
  findMine(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: PaginationQueryDto,
  ) {
    return this.requestsService.findMine(user.id, query);
  }

  @Get('mine/:id')
  @RequirePermissions(Permissions.REQUESTS_VIEW_OWN)
  findMineOne(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.requestsService.findMineOne(user.id, id);
  }

  @Get()
  @RequirePermissions(Permissions.REQUESTS_VIEW_ALL)
  findAll(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: ListRequestsQueryDto,
  ) {
    return this.requestsService.findAll(query, user);
  }

  @Get(':id/attachment')
  getAttachment(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.requestsService.getAttachmentDownloadUrl(id, user);
  }

  @Get(':id')
  @RequirePermissions(Permissions.REQUESTS_VIEW_ALL)
  findOne(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.requestsService.findOne(id, user);
  }

  @Patch(':id/assign')
  @RequirePermissions(Permissions.REQUESTS_ASSIGN)
  assign(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: AssignRequestDto,
  ) {
    return this.requestsService.assign(id, dto.assigneeId, user.id);
  }

  @Patch(':id/status')
  @RequirePermissions(Permissions.REQUESTS_APPROVE)
  updateStatus(
    @CurrentUser() user: AuthUserPayload,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateRequestStatusDto,
  ) {
    return this.requestsService.updateStatus(
      id,
      dto.status,
      dto.comment ?? '',
      user.id,
    );
  }
}
