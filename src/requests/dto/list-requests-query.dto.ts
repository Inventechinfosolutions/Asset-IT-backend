import { IsBoolean, IsEnum, IsOptional, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';

import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import {
  RequestStatus,
  RequestType,
} from '../entities/support-request.entity';

export class ListRequestsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(RequestType, { message: 'requestType must be DEVICE or IT_SUPPORT' })
  requestType?: RequestType;

  @IsOptional()
  @IsEnum(RequestStatus, { message: 'Invalid request status' })
  status?: RequestStatus;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  @IsBoolean()
  unassigned?: boolean;

  @IsOptional()
  @IsUUID('4', { message: 'assigneeId must be a valid user id' })
  assigneeId?: string;
}
