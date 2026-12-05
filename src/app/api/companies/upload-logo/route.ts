import { NextRequest, NextResponse } from 'next/server';
import { uploadCompanyLogoToS3 } from '@/lib/s3-client';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

const MAX_BYTES = 4 * 1024 * 1024; // 4MB

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const companyName = String(formData.get('companyName') || 'company');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: 'No logo file provided.' },
        { status: 400 }
      );
    }

    const mimeType = file.type.toLowerCase();
    const lowerName = file.name.toLowerCase();
    const validExt =
      lowerName.endsWith('.png') ||
      lowerName.endsWith('.jpg') ||
      lowerName.endsWith('.jpeg') ||
      lowerName.endsWith('.webp') ||
      lowerName.endsWith('.svg');

    if (!ALLOWED_TYPES.has(mimeType) && !validExt) {
      return NextResponse.json(
        { success: false, message: 'Only PNG, JPG, JPEG, WEBP, or SVG logos are supported.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, message: 'Logo file size must be under 4MB.' },
        { status: 400 }
      );
    }

    const resolvedContentType =
      mimeType ||
      (lowerName.endsWith('.png')
        ? 'image/png'
        : lowerName.endsWith('.webp')
          ? 'image/webp'
          : lowerName.endsWith('.svg')
            ? 'image/svg+xml'
            : 'image/jpeg');

    const buffer = Buffer.from(await file.arrayBuffer());
    const { key, url } = await uploadCompanyLogoToS3({
      buffer,
      fileName: file.name,
      contentType: resolvedContentType,
      companyName,
    });

    return NextResponse.json({
      success: true,
      url,
      key,
      fileName: file.name,
    });
  } catch (error) {
    console.error('Company logo S3 upload error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to upload logo to S3.',
      },
      { status: 500 }
    );
  }
}
