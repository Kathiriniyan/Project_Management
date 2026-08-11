import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

@Injectable()
export class S3Service {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(private readonly config: ConfigService) {
    this.bucket = this.config.get<string>("S3_BUCKET")!;
    this.client = new S3Client({
      endpoint: this.config.get<string>("S3_ENDPOINT"),
      region: this.config.get<string>("S3_REGION"),
      forcePathStyle: this.config.get<boolean>("S3_FORCE_PATH_STYLE"),
      credentials: {
        accessKeyId: this.config.get<string>("S3_ACCESS_KEY")!,
        secretAccessKey: this.config.get<string>("S3_SECRET_KEY")!,
      },
    });
  }

  async presignPut(key: string, contentType: string): Promise<string> {
    const ttl = this.config.get<number>("S3_PRESIGN_TTL")!;
    const command = new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType });
    return getSignedUrl(this.client, command, { expiresIn: ttl });
  }

  async presignGet(key: string): Promise<string> {
    const ttl = this.config.get<number>("S3_PRESIGN_TTL")!;
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return getSignedUrl(this.client, command, { expiresIn: ttl });
  }

  async headObject(key: string) {
    const command = new HeadObjectCommand({ Bucket: this.bucket, Key: key });
    return this.client.send(command);
  }

  async deleteObject(key: string) {
    const command = new DeleteObjectCommand({ Bucket: this.bucket, Key: key });
    await this.client.send(command);
  }

  async getObjectBuffer(key: string): Promise<Buffer> {
    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    const res = await this.client.send(command);
    const chunks: Uint8Array[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for await (const chunk of res.Body as any) chunks.push(chunk);
    return Buffer.concat(chunks);
  }

  async putObjectBuffer(key: string, body: Buffer, contentType: string) {
    const command = new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType });
    await this.client.send(command);
  }
}
