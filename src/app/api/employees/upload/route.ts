import { NextRequest, NextResponse } from 'next/server';
import { uploadEmployeeDocumentToS3 } from '@/lib/s3-client';

export const runtime = 'nodejs';
export const maxDuration = 60;

const ALLOWED_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_BYTES = 15 * 1024 * 1024; // 15MB

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');
    const operatorId = String(formData.get('operatorId') || 'general');

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: 'No file provided.' },
        { status: 400 }
      );
    }

    const mimeType = file.type.toLowerCase();
    const lowerName = file.name.toLowerCase();
    const isPdfByExt = lowerName.endsWith('.pdf');
    const isJpegByExt = lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg');
    const isPngByExt = lowerName.endsWith('.png');

    if (!ALLOWED_TYPES.has(mimeType) && !isPdfByExt && !isJpegByExt && !isPngByExt) {
      return NextResponse.json(
        { success: false, message: 'Only PDF, JPG, JPEG, or PNG files are supported.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, message: 'File size must be under 15MB.' },
        { status: 400 }
      );
    }

    const resolvedContentType =
      mimeType ||
      (isPdfByExt ? 'application/pdf' : isPngByExt ? 'image/png' : 'image/jpeg');

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const { key, url } = await uploadEmployeeDocumentToS3({
      buffer,
      fileName: file.name,
      contentType: resolvedContentType,
      operatorId,
    });

    return NextResponse.json({
      success: true,
      url,
      key,
      fileName: file.name,
      contentType: resolvedContentType,
    });
  } catch (error) {
    console.error('Employee document S3 upload error:', error);
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to upload document to S3.',
      },
      { status: 500 }
    );
  }
}
