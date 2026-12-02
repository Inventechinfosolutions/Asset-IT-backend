import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { plainToInstance, Transform, Type } from 'class-transformer';

import { ZoneName } from '../../zones/enums/zone-name.enum';
import { RequestType } from '../entities/support-request.entity';
import { SelectedAssetItemDto } from './selected-asset-item.dto';

function parseSelectedAssets({ value }: { value: unknown }) {
  let parsed: unknown = value;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      return value;
    }
  }
  if (!Array.isArray(parsed)) return parsed;
  // Multipart FormData sends JSON as a string; instantiate so whitelist
  // validation recognizes nested DTO properties.
  return plainToInstance(SelectedAssetItemDto, parsed);
}

export class CreateSupportRequestDto {
  @IsEnum(RequestType)
  requestType: RequestType;

  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(200, { message: 'Title must be at most 200 characters' })
  title: string;

  @IsEnum(ZoneName, { message: 'Select a valid zone' })
  zone: ZoneName;

  @IsString()
  @IsNotEmpty({ message: 'Address/location is required' })
  @MaxLength(500, { message: 'Address/location must be at most 500 characters' })
  location: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000, { message: 'Description must be at most 2000 characters' })
  description?: string;

  @ValidateIf((o: CreateSupportRequestDto) => o.requestType === RequestType.DEVICE)
  @Transform(parseSelectedAssets)
  @IsArray({ message: 'Select at least one asset' })
  @ArrayMinSize(1, { message: 'Select at least one asset' })
  @ValidateNested({ each: true })
  @Type(() => SelectedAssetItemDto)
  selectedAssets?: SelectedAssetItemDto[];
}
