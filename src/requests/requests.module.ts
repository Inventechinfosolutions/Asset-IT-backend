import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { MinioModule } from '../minio/minio.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { RolesModule } from '../roles/roles.module';
import { AssetsModule } from '../assets/assets.module';
import { User } from '../users/entities/user.entity';
import { ZonesModule } from '../zones/zones.module';
import { SupportRequest } from './entities/support-request.entity';
import { RequestsController } from './requests.controller';
import { RequestsService } from './requests.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([SupportRequest, User]),
    MinioModule,
    NotificationsModule,
    RolesModule,
    AssetsModule,
    ZonesModule,
  ],
  controllers: [RequestsController],
  providers: [RequestsService],
})
export class RequestsModule {}
