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

type MinioConnection = {
  endPoint: string;
  port: number;
  useSSL: boolean;
};

function requireEnv(configService: ConfigService, key: string): string {
  const value = configService.get<string>(key)?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

/**
 * MinIO JS client requires host only (no protocol).
 * Accepts either `192.168.1.182` or `http://192.168.1.182:9000` from env.
 */
function resolveMinioConnection(
  rawEndpoint: string,
  rawPort: string,
  rawUseSsl: string,
): MinioConnection {
  let endPoint = rawEndpoint.trim();
  let port = Number(rawPort);
  let useSSL = rawUseSsl === 'true';

  if (!Number.isFinite(port) || port <= 0) {
    throw new Error('MINIO_PORT must be a valid positive number');
  }

  if (/^https?:\/\//i.test(endPoint)) {
    const parsed = new URL(endPoint);
    endPoint = parsed.hostname;
    if (parsed.port) {
      port = Number(parsed.port);
    } else {
      port = parsed.protocol === 'https:' ? 443 : 80;
    }
    useSSL = parsed.protocol === 'https:';
  } else {
    const hostPortMatch = /^([^:/]+)(?::(\d+))?$/.exec(endPoint);
    if (hostPortMatch) {
      endPoint = hostPortMatch[1];
      if (hostPortMatch[2]) {
        port = Number(hostPortMatch[2]);
      }
    }
  }

  if (!endPoint) {
    throw new Error('MINIO_ENDPOINT must be a valid host or URL');
  }

  return { endPoint, port, useSSL };
}

@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private client!: Minio.Client;
  private bucket!: string;

  constructor(private readonly configService: ConfigService) {}

  async onModuleInit() {
    const rawEndpoint = requireEnv(this.configService, 'MINIO_ENDPOINT');
    const rawPort = requireEnv(this.configService, 'MINIO_PORT');
    const rawUseSsl = requireEnv(this.configService, 'MINIO_USE_SSL');
    const accessKey = requireEnv(this.configService, 'MINIO_ACCESS_KEY');
    const secretKey = requireEnv(this.configService, 'MINIO_SECRET_KEY');
    this.bucket = requireEnv(this.configService, 'MINIO_BUCKET');

    const { endPoint, port, useSSL } = resolveMinioConnection(
      rawEndpoint,
      rawPort,
      rawUseSsl,
    );

    this.logger.log(
      `Connecting to MinIO at ${useSSL ? 'https' : 'http'}://${endPoint}:${port}`,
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
        await this.client.makeBucket(this.bucket);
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
