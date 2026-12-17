import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const BACKEND_BASE = (
  process.env.BACKEND_API_URL ||
  process.env.NEXT_PUBLIC_BACKEND_API_URL ||
  'http://localhost:3000'
).replace(/\/+$/, '');

async function forwardRequest(
  req: NextRequest,
  pathSegments: string[]
): Promise<NextResponse> {
  if (!Array.isArray(pathSegments) || pathSegments.length === 0 || pathSegments[0] !== 'api') {
    return NextResponse.json(
      { success: false, error: { message: 'Invalid proxy target path' } },
      { status: 400 }
    );
  }

  const session = await auth();
  const incomingAuth = req.headers.get('authorization');
  const accessToken = session?.user?.accessToken;
  const authHeader =
    incomingAuth && !incomingAuth.includes('undefined')
      ? incomingAuth
      : accessToken
        ? `Bearer ${accessToken}`
        : null;

  if (!authHeader) {
    return NextResponse.json(
      { success: false, error: { message: 'Session expired. Please sign in again.' } },
      { status: 401 }
    );
  }

  const targetUrl = `${BACKEND_BASE}/${pathSegments.join('/')}${req.nextUrl.search}`;
  const headers: Record<string, string> = {
    Authorization: authHeader,
    Accept: 'application/json',
  };

  const contentType = req.headers.get('content-type');
  if (contentType) {
    headers['Content-Type'] = contentType;
  }

  const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
  const body = hasBody ? await req.text() : undefined;

  try {
    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: hasBody && body ? body : undefined,
      cache: 'no-store',
    });

    const responseText = await upstream.text();
    return new NextResponse(responseText, {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
      },
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        error: {
          message: err?.message || 'Unable to reach backend API server',
        },
      },
      { status: 502 }
    );
  }
}

export async function GET(req: NextRequest, { params }: { params: { path: string[] } }) {
  return forwardRequest(req, params.path);
}

export async function POST(req: NextRequest, { params }: { params: { path: string[] } }) {
  return forwardRequest(req, params.path);
}

export async function PUT(req: NextRequest, { params }: { params: { path: string[] } }) {
  return forwardRequest(req, params.path);
}

export async function PATCH(req: NextRequest, { params }: { params: { path: string[] } }) {
  return forwardRequest(req, params.path);
}

export async function DELETE(req: NextRequest, { params }: { params: { path: string[] } }) {
  return forwardRequest(req, params.path);
}
