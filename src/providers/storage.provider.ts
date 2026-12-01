import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { env } from '../config/env.js';

export interface UploadResult {
  url: string;
  key: string;
}

export interface StorageProvider {
  upload(key: string, buffer: Buffer, contentType: string): Promise<UploadResult>;
  getBuffer(key: string): Promise<Buffer | null>;
  deleteByKey(key: string): Promise<void>;
  deleteByUrl(url: string): Promise<void>;
}

class LocalStorageProvider implements StorageProvider {
  private readonly baseDir = path.resolve(process.cwd(), env.UPLOAD_DIR);

  async upload(key: string, buffer: Buffer): Promise<UploadResult> {
    const targetPath = path.join(this.baseDir, key);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);
    const version = Date.now();
    const base = env.APP_BASE_URL.replace(/\/$/, '');
    return {
      key,
      url: `${base}/uploads/${key}?v=${version}`,
    };
  }

  async getBuffer(key: string): Promise<Buffer | null> {
    if (!key || key.includes('..')) return null;
    try {
      return await fs.readFile(path.join(this.baseDir, key));
    } catch {
      return null;
    }
  }

  async deleteByKey(key: string): Promise<void> {
    if (!key || key.includes('..')) return;
    try {
      await fs.unlink(path.join(this.baseDir, key));
    } catch {
      // Ignore missing files on cleanup
    }
  }

  async deleteByUrl(url: string): Promise<void> {
    try {
      const parsed = new URL(url);
      const rel = parsed.pathname.replace(/^\/uploads\//, '');
      await this.deleteByKey(rel);
    } catch {
      // Ignore missing files on cleanup
    }
  }
}

class S3StorageProvider implements StorageProvider {
  private readonly client: S3Client;

  constructor() {
    this.client = new S3Client({
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT || undefined,
      credentials:
        env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: env.S3_ACCESS_KEY_ID,
              secretAccessKey: env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
      forcePathStyle: Boolean(env.S3_ENDPOINT),
    });
  }

  async upload(key: string, buffer: Buffer, contentType: string): Promise<UploadResult> {
    if (!env.S3_BUCKET) {
      throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
    }
    await this.client.send(
      new PutObjectCommand({
        Bucket: env.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000',
      }),
    );
    const base = (env.S3_PUBLIC_BASE_URL || `https://${env.S3_BUCKET}.s3.${env.S3_REGION}.amazonaws.com`).replace(/\/$/, '');
    return {
      key,
      url: `${base}/${key}?v=${Date.now()}`,
    };
  }

  async getBuffer(key: string): Promise<Buffer | null> {
    if (!env.S3_BUCKET || !key) return null;
    try {
      const res = await this.client.send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: key }),
      );
      if (!res.Body) return null;
      const bytes = await res.Body.transformToByteArray();
      return Buffer.from(bytes);
    } catch {
      return null;
    }
  }

  async deleteByKey(key: string): Promise<void> {
    if (!env.S3_BUCKET || !key) return;
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
    } catch {
      // Ignore cleanup errors
    }
  }

  async deleteByUrl(url: string): Promise<void> {
    if (!env.S3_BUCKET) return;
    try {
      const parsed = new URL(url);
      const key = parsed.pathname.replace(/^\//, '');
      await this.deleteByKey(key);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export const storageProvider: StorageProvider =
  env.STORAGE_DRIVER === 's3' ? new S3StorageProvider() : new LocalStorageProvider();
