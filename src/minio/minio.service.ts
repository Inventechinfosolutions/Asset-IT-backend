import {
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Minio from 'minio';
import { randomUUID } from 'node:crypto';

export type UploadedObject = {
  key: string;
  originalName: string;
  mimeType: string;
  size: number;
};

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private client!: Minio.Client;
  private bucket!: string;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    const endPoint = this.configService.get<string>(
      'MINIO_ENDPOINT',
      'localhost',
    );
    const port = Number(this.configService.get<string>('MINIO_PORT', '9000'));
    const useSSL =
      this.configService.get<string>('MINIO_USE_SSL', 'false') === 'true';
    const accessKey = this.configService.get<string>(
      'MINIO_ACCESS_KEY',
      'minioadmin',
    );
    const secretKey = this.configService.get<string>(
      'MINIO_SECRET_KEY',
      'minioadmin',
    );
    this.bucket = this.configService.get<string>(
      'MINIO_BUCKET',
      'request-documents',
    );

    this.client = new Minio.Client({
      endPoint,
      port,
      useSSL,
      accessKey,
      secretKey,
    });

    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) {
        await this.client.makeBucket(this.bucket, 'us-east-1');
        this.logger.log(`Created MinIO bucket "${this.bucket}"`);
      } else {
        this.logger.log(`MinIO bucket "${this.bucket}" ready`);
      }
    } catch (err) {
      this.logger.error(
        `MinIO init failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async uploadRequestDocument(
    file: Express.Multer.File,
    requestId: number,
  ): Promise<UploadedObject> {
    const safeName = file.originalname.replace(/[^\w.\-() ]+/g, '_');
    const key = `requests/${requestId}/${randomUUID()}-${safeName}`;

    await this.client.putObject(
      this.bucket,
      key,
      file.buffer,
      file.size,
      {
        'Content-Type': file.mimetype,
        'X-Original-Name': encodeURIComponent(file.originalname),
      },
    );

    return {
      key,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  async getPresignedUrl(key: string, expirySeconds = 60 * 10): Promise<string> {
    return this.client.presignedGetObject(this.bucket, key, expirySeconds);
  }
}
