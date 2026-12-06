import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const MAX_LOGO_BYTES = 5 * 1024 * 1024; // 5MB

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  // Block private IPv4 ranges (SSRF guard)
  if (/^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(lower)) {
    return true;
  }
  return false;
}

/**
 * Same-origin cached proxy for company logos (CloudFront / S3 / Cloudinary / external HTTPS).
 * Solves browser CORS blocking on `<img crossOrigin="anonymous">` and allows html2canvas
 * to embed logos cleanly into downloaded & emailed A4 PDFs.
 */
export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get('url');
  if (!rawUrl) {
    return NextResponse.json({ error: 'Missing url parameter.' }, { status: 400 });
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return NextResponse.json({ error: 'Invalid logo URL.' }, { status: 400 });
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return NextResponse.json({ error: 'Only HTTP/HTTPS image URLs are allowed.' }, { status: 400 });
  }

  if (isBlockedHostname(parsed.hostname)) {
    return NextResponse.json({ error: 'Blocked hostname.' }, { status: 403 });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      method: 'GET',
      cache: 'force-cache',
      headers: {
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.8',
      },
    });

    if (!upstream.ok) {
      return NextResponse.json(
        { error: `Upstream logo returned ${upstream.status}` },
        { status: upstream.status }
      );
    }

    const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
    const isImageMime = contentType.startsWith('image/');
    const lowerPath = parsed.pathname.toLowerCase();
    const isImageExt = /\.(png|jpe?g|webp|svg|gif|avif)$/.test(lowerPath);

    if (!isImageMime && !isImageExt) {
      return NextResponse.json({ error: 'URL does not point to an image.' }, { status: 415 });
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_LOGO_BYTES) {
      return NextResponse.json({ error: 'Logo exceeds 5MB limit.' }, { status: 413 });
    }

    const resolvedMime = isImageMime
      ? contentType
      : lowerPath.endsWith('.png')
        ? 'image/png'
        : lowerPath.endsWith('.svg')
          ? 'image/svg+xml'
          : lowerPath.endsWith('.webp')
            ? 'image/webp'
            : 'image/jpeg';

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        'Content-Type': resolvedMime,
        'Cache-Control': 'public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (err) {
    console.error('Company logo proxy error:', err);
    return NextResponse.json({ error: 'Could not fetch logo image.' }, { status: 502 });
  }
}
