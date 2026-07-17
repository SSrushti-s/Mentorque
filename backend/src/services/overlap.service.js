// ============================================================================
// Overlap computation
//
// All availability_slots are stored as UTC `timestamptz`. This service just
// finds where a user's and a mentor's UTC ranges intersect — timezone
// conversion for *display* (GMT vs IST toggle on the admin dashboard) is a
// pure frontend concern (see frontend/src/lib/timezone.js), and deliberately
// kept out of the backend so the same overlap data can be rendered in any
// timezone without re-querying.
//
// Why UTC-only storage + frontend conversion, instead of storing each
// person's local time: converting at write-time bakes in whatever timezone
// was current when the slot was created, which breaks the moment a user's
// timezone setting changes or DST shifts. Storing UTC instants and
// converting only at render-time keeps the data source of truth unambiguous.
// ============================================================================
import { query } from '../db/pool.js';

export function hasTimeOverlap(existingStart, existingEnd, candidateStart, candidateEnd) {
  const existingStartMs = new Date(existingStart).getTime();
  const existingEndMs = new Date(existingEnd).getTime();
  const candidateStartMs = new Date(candidateStart).getTime();
  const candidateEndMs = new Date(candidateEnd).getTime();
  return existingStartMs < candidateEndMs && existingEndMs > candidateStartMs;
}

export async function findConflictingBookings({ mentorId, startAt, endAt, excludeBookingId = null }) {
  const result = await query(
    `SELECT id, start_at, end_at
     FROM bookings
     WHERE mentor_id = $1
       AND status = 'scheduled'
       AND ($2::uuid IS NULL OR id <> $2)
       AND start_at < $3
       AND end_at > $4
     ORDER BY start_at`,
    [mentorId, excludeBookingId, endAt, startAt]
  );
  return result.rows.filter((row) => hasTimeOverlap(row.start_at, row.end_at, startAt, endAt));
}

/** Returns overlapping [start,end] windows (UTC) between two people's slots.
 *  O(n*m) is fine here — each person has ~14 slots/week (2/day), so this is
 *  a non-issue at this scale. */
export function computeOverlap(slotsA, slotsB) {
  const overlaps = [];
  for (const a of slotsA) {
    const aStart = new Date(a.start_at).getTime();
    const aEnd = new Date(a.end_at).getTime();
    for (const b of slotsB) {
      const bStart = new Date(b.start_at).getTime();
      const bEnd = new Date(b.end_at).getTime();

      const start = Math.max(aStart, bStart);
      const end = Math.min(aEnd, bEnd);
      if (start < end) {
        overlaps.push({ start_at: new Date(start).toISOString(), end_at: new Date(end).toISOString() });
      }
    }
  }
  return overlaps.sort((x, y) => new Date(x.start_at) - new Date(y.start_at));
}

export async function getOverlapForPair(userId, mentorId) {
  const [userSlots, mentorSlots] = await Promise.all([
    query(`SELECT start_at, end_at FROM availability_slots WHERE user_id = $1 ORDER BY start_at`, [userId]),
    query(`SELECT start_at, end_at FROM availability_slots WHERE user_id = $1 ORDER BY start_at`, [mentorId]),
  ]);
  return computeOverlap(userSlots.rows, mentorSlots.rows);
}
