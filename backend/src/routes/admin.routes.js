// ============================================================================
// Admin routes — everything the new Admin dashboard needs.
//
// Per the brief, Admin is the ONLY role that can view recommendations and
// book calls ("🛠 Admin: Full control over system... Booking calls" vs
// "👤 User / 🧑‍🏫 Mentor: ❌ Cannot book calls"). Every route below is
// gated with requireRole('admin').
// ============================================================================
import { Router } from 'express';
import { query, pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { recommendMentors } from '../services/recommend.service.js';
import { findConflictingBookings, getOverlapForPair } from '../services/overlap.service.js';
import { generateMeetLink, notifyAttendees } from '../services/meet.service.js';

const router = Router();
router.use(authenticate, requireRole('admin'));

/** GET /api/admin/users?search=xyz
 *  Powers the "Users tab" from the walkthrough video — searchable, replaces
 *  the old dropdown-based user picker. */
router.get('/users', async (req, res) => {
  const search = (req.query.search || '').trim();
  const params = [];
  let where = `u.role = 'user'`;
  if (search) {
    params.push(`%${search.toLowerCase()}%`);
    where += ` AND (LOWER(u.name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length})`;
  }

  const result = await query(
    `SELECT u.id, u.name, u.email, u.timezone, p.tags, p.description, p.domain,
            (SELECT COUNT(*) FROM call_requests cr WHERE cr.user_id = u.id AND cr.status = 'pending') AS pending_calls
     FROM users u
     JOIN profiles p ON p.user_id = u.id
     WHERE ${where}
     ORDER BY u.name`,
    params
  );
  res.json({ users: result.rows });
});

/** GET /api/admin/users/:id — full detail: profile + pending call requests + past bookings */
router.get('/users/:id', async (req, res) => {
  const { id } = req.params;
  const [userRes, requestsRes, bookingsRes] = await Promise.all([
    query(
      `SELECT u.id, u.name, u.email, u.timezone, p.tags, p.description, p.domain
       FROM users u JOIN profiles p ON p.user_id = u.id WHERE u.id = $1 AND u.role = 'user'`,
      [id]
    ),
    query(
      `SELECT cr.id, cr.status, cr.created_at, ct.id AS call_type_id, ct.name AS call_type_name, ct.code
       FROM call_requests cr JOIN call_types ct ON ct.id = cr.call_type_id
       WHERE cr.user_id = $1 ORDER BY cr.created_at DESC`,
      [id]
    ),
    query(
      `SELECT b.id, b.start_at, b.end_at, b.status, b.meet_link, ct.name AS call_type_name, m.name AS mentor_name
       FROM bookings b
       JOIN call_types ct ON ct.id = b.call_type_id
       JOIN users m ON m.id = b.mentor_id
       WHERE b.user_id = $1 ORDER BY b.start_at DESC`,
      [id]
    ),
  ]);

  if (!userRes.rows[0]) return res.status(404).json({ error: 'User not found' });

  res.json({
    user: userRes.rows[0],
    callRequests: requestsRes.rows,
    bookings: bookingsRes.rows,
  });
});

/** GET /api/admin/mentors — list mentors with their metadata */
router.get('/mentors', async (req, res) => {
  const result = await query(
    `SELECT u.id, u.name, u.email, p.tags, p.description, p.domain
     FROM users u JOIN profiles p ON p.user_id = u.id
     WHERE u.role = 'mentor' ORDER BY u.name`
  );
  res.json({ mentors: result.rows });
});

/** PUT /api/admin/mentors/:id — admin edits a mentor's tags/description.
 *  Per brief: "Managing mentor metadata (tags + descriptions)" is an
 *  explicit Admin responsibility. */
router.put('/mentors/:id', async (req, res) => {
  const { id } = req.params;
  const { tags, description, domain } = req.body;

  const result = await query(
    `UPDATE profiles SET tags = COALESCE($2, tags), description = COALESCE($3, description),
            domain = COALESCE($4, domain), updated_at = now()
     WHERE user_id = $1 RETURNING *`,
    [id, tags ?? null, description ?? null, domain ?? null]
  );
  if (!result.rows[0]) return res.status(404).json({ error: 'Mentor not found' });
  res.json({ profile: result.rows[0] });
});

/** GET /api/admin/call-types */
router.get('/call-types', async (req, res) => {
  const result = await query(`SELECT * FROM call_types ORDER BY name`);
  res.json({ callTypes: result.rows });
});

/** POST /api/admin/recommend  { userId, callTypeId } -> ranked mentor list */
router.post('/recommend', async (req, res) => {
  const { userId, callTypeId } = req.body;
  if (!userId || !callTypeId) {
    return res.status(400).json({ error: 'userId and callTypeId are required' });
  }
  try {
    const result = await recommendMentors({ userId, callTypeId });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

/** GET /api/admin/overlap?userId=&mentorId= -> overlapping UTC windows */
router.get('/overlap', async (req, res) => {
  const { userId, mentorId } = req.query;
  if (!userId || !mentorId) {
    return res.status(400).json({ error: 'userId and mentorId query params are required' });
  }
  const overlap = await getOverlapForPair(userId, mentorId);
  res.json({ overlap });
});

/** POST /api/admin/bookings
 *  Body: { userId, mentorId, callTypeId, startAt, endAt, callRequestId? }
 *  Creates the booking, generates a (stub) meet link, "sends" (stub) email,
 *  and marks the originating call_request as scheduled if provided. */
router.post('/bookings', async (req, res) => {
  const { userId, mentorId, callTypeId, startAt, endAt, callRequestId } = req.body;
  if (!userId || !mentorId || !callTypeId || !startAt || !endAt) {
    return res.status(400).json({ error: 'userId, mentorId, callTypeId, startAt, endAt are required' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const conflicts = await findConflictingBookings({ mentorId, startAt, endAt });
    if (conflicts.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'That mentor already has a scheduled call overlapping this time.' });
    }

    const bookingRes = await client.query(
      `INSERT INTO bookings (call_request_id, user_id, mentor_id, call_type_id, booked_by, start_at, end_at, meet_link)
       VALUES ($1, $2, $3, $4, $5, $6, $7, '')
       RETURNING *`,
      [callRequestId || null, userId, mentorId, callTypeId, req.user.id, startAt, endAt]
    );
    const booking = bookingRes.rows[0];

    const meetLink = generateMeetLink(booking.id);
    await client.query(`UPDATE bookings SET meet_link = $2 WHERE id = $1`, [booking.id, meetLink]);
    booking.meet_link = meetLink;

    if (callRequestId) {
      await client.query(`UPDATE call_requests SET status = 'scheduled' WHERE id = $1`, [callRequestId]);
    }

    await client.query('COMMIT');

    const [userRes, mentorRes, callTypeRes] = await Promise.all([
      query(`SELECT name, email FROM users WHERE id = $1`, [userId]),
      query(`SELECT name, email FROM users WHERE id = $1`, [mentorId]),
      query(`SELECT name FROM call_types WHERE id = $1`, [callTypeId]),
    ]);
    notifyAttendees({
      booking,
      user: userRes.rows[0],
      mentor: mentorRes.rows[0],
      callType: callTypeRes.rows[0],
    });

    res.status(201).json({ booking });
  } catch (err) {
    await client.query('ROLLBACK');
    console.error(err);
    res.status(500).json({ error: 'Failed to create booking' });
  } finally {
    client.release();
  }
});

/** GET /api/admin/bookings — all scheduled calls, for the "Scheduled meetings" tab */
router.get('/bookings', async (req, res) => {
  const result = await query(
    `SELECT b.id, b.start_at, b.end_at, b.status, b.meet_link,
            ct.name AS call_type_name,
            u.id AS user_id, u.name AS user_name,
            m.id AS mentor_id, m.name AS mentor_name
     FROM bookings b
     JOIN call_types ct ON ct.id = b.call_type_id
     JOIN users u ON u.id = b.user_id
     JOIN users m ON m.id = b.mentor_id
     ORDER BY b.start_at DESC`
  );
  res.json({ bookings: result.rows });
});

router.delete('/bookings/:id', async (req, res) => {
  const { id } = req.params;
  const result = await query(
    `UPDATE bookings
     SET status = 'cancelled'
     WHERE id = $1 AND status = 'scheduled'
     RETURNING id, status, call_request_id`,
    [id]
  );

  if (!result.rows[0]) {
    return res.status(404).json({ error: 'Booking not found or already cancelled' });
  }

  if (result.rows[0].call_request_id) {
    await query(`UPDATE call_requests SET status = 'pending' WHERE id = $1`, [result.rows[0].call_request_id]);
  }

  res.json({ booking: result.rows[0] });
});

export default router;
