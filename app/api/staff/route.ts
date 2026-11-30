import { NextResponse } from 'next/server';
import { staffDirectory } from '@/lib/staff';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/staff — the staff directory ({ name, email }[]) for sign-in and the attendee picker.
export async function GET() {
  return NextResponse.json({ staff: await staffDirectory() });
}
