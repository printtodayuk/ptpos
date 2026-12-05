import 'server-only';
import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import crypto from 'crypto';

function getS3Config() {
  const region = process.env.AWS_REGION || 'ap-southeast-2';
  const bucket = process.env.S3_BUCKET_NAME;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY;
  const cloudfrontDomain = (process.env.NEXT_PUBLIC_CLOUDFRONT_DOMAIN || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error('AWS S3 environment variables are not configured.');
  }

  const client = new S3Client({
    region,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return { client, bucket, region, cloudfrontDomain };
}

function sanitizeFileName(name: string): string {
  const trimmed = name.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  const base = (dotIdx > 0 ? trimmed.slice(0, dotIdx) : trimmed)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'receipt';
  const ext = dotIdx > 0 ? trimmed.slice(dotIdx).toLowerCase().replace(/[^a-z0-9.]/g, '') : '';
  return `${base}${ext}`;
}

export async function uploadFileToEposS3({
  buffer,
  fileName,
  contentType,
  subFolder,
}: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  subFolder?: string;
}): Promise<{ key: string; url: string }> {
  const { client, bucket, region, cloudfrontDomain } = getS3Config();

  const safeFolder =
    (subFolder || 'general')
      .split('/')
      .map((seg) =>
        seg
          .toLowerCase()
          .replace(/[^a-z0-9-]+/g, '-')
          .replace(/^-+|-+$/g, '')
      )
      .filter(Boolean)
      .join('/') || 'general';

  const safeName = sanitizeFileName(fileName);
  const uniqueId = crypto.randomBytes(6).toString('hex');
  // Strictly store inside /epos folder in the bucket
  const key = `epos/${safeFolder}/${Date.now()}-${uniqueId}-${safeName}`;

  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
      ContentDisposition: 'inline',
      CacheControl: 'public, max-age=31536000',
    })
  );

  const url = cloudfrontDomain
    ? `https://${cloudfrontDomain}/${key}`
    : `https://${bucket}.s3.${region}.amazonaws.com/${key}`;

  return { key, url };
}

export async function uploadExpenseFileToS3({
  buffer,
  fileName,
  contentType,
  companyFolder,
}: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  companyFolder?: string;
}): Promise<{ key: string; url: string }> {
  return uploadFileToEposS3({
    buffer,
    fileName,
    contentType,
    subFolder: companyFolder || 'general',
  });
}

export async function uploadEmployeeDocumentToS3({
  buffer,
  fileName,
  contentType,
  operatorId,
}: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  operatorId: string;
}): Promise<{ key: string; url: string }> {
  return uploadFileToEposS3({
    buffer,
    fileName,
    contentType,
    subFolder: `employees/${operatorId}`,
  });
}

export async function uploadCompanyLogoToS3({
  buffer,
  fileName,
  contentType,
  companyName,
}: {
  buffer: Buffer;
  fileName: string;
  contentType: string;
  companyName?: string;
}): Promise<{ key: string; url: string }> {
  return uploadFileToEposS3({
    buffer,
    fileName,
    contentType,
    subFolder: `logos/${companyName || 'company'}`,
  });
}

export async function deleteS3Object(key?: string | null): Promise<void> {
  if (!key || !key.startsWith('epos/')) return;
  try {
    const { client, bucket } = getS3Config();
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      })
    );
  } catch (err) {
    console.error('Failed deleting S3 object:', err);
  }
}
