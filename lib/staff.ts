// Server-only: the staff directory used for sign-in and the attendee picker.
// Sourced from the `staff` table, plus any extra addresses in STAFF_EMAILS
// (the same list that receives booking notifications).
import { getSql } from '@/lib/db';
import type { StaffMember } from '@/lib/types';

// Turn "jane.doe@x.org" into "Jane Doe" for addresses that only exist in STAFF_EMAILS.
function nameFromEmail(email: string): string {
  return email
    .split('@')[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(' ');
}

export async function staffDirectory(): Promise<StaffMember[]> {
  const byEmail = new Map<string, StaffMember>();

  try {
    const rows = await getSql()<StaffMember[]>`SELECT name, email FROM staff`;
    for (const r of rows) byEmail.set(r.email.toLowerCase(), { name: r.name, email: r.email });
  } catch (err) {
    // Table not created yet (or DB unreachable): fall back to STAFF_EMAILS alone.
    console.error('Could not load staff table:', err);
  }

  for (const raw of (process.env.STAFF_EMAILS || '').split(',')) {
    const email = raw.trim();
    if (!email || byEmail.has(email.toLowerCase())) continue;
    byEmail.set(email.toLowerCase(), { name: nameFromEmail(email), email });
  }

  return [...byEmail.values()].sort((a, b) => a.name.localeCompare(b.name));
}
