// Availability slots. Both `user` and `mentor` roles use the *same* endpoints
// to manage their own availability (POST/GET "/me") — the brief describes
// identical behavior for both roles ("Adds: Availability... Cannot book calls"),
// so there's no reason to fork this into two separate route files.
//
// Admin-only endpoints let the admin dashboard pull anyone's slots by id,
// which is what powers the "load availability for the coming week" flow
// from the walkthrough video.
import { Router } from 'express';
import { query, pool } from '../db/pool.js';
import { authenticate, requireRole } from '../middleware/auth.js';

const router = Router();

// All availability routes require login; role checks happen per-route below.
router.use(authenticate);

/** POST /api/availability
 *  Body: { slots: [{ start_at, end_at }, ...] }
 *  Replaces the caller's slots for the coming week with the given list
 *  (simplest possible "mark my availability" UX — the frontend sends the
 *  full desired set each time, so there's no separate delete/edit dance).
 */
router.post('/', requireRole('user', 'mentor'), async (req, res) => {
  const { slots } = req.body;
  if (!Array.isArray(slots)) {
    return res.status(400).json({ error: 'slots must be an array of { start_at, end_at }' });
  }

  // IMPORTANT: transactions must run on a single dedicated connection, not
  // through the shared `query()` helper (which borrows a fresh client from
  // the pool on every call). We check one out explicitly here and return it
  // when done, in both the success and error paths.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`DELETE FROM availability_slots WHERE user_id = $1`, [req.user.id]);

    for (const slot of slots) {
      if (!slot.start_at || !slot.end_at) continue;
      await client.query(
        `INSERT INTO availability_slots (user_id, start_at, end_at) VALUES ($1, $2, $3)`,
        [req.user.id, slot.start_at, slot.end_at]
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }

  const result = await query(
    `SELECT id, start_at, end_at FROM availability_slots WHERE user_id = $1 ORDER BY start_at`,
    [req.user.id]
  );
  res.json({ slots: result.rows });
});

/** GET /api/availability/me */
router.get('/me', requireRole('user', 'mentor'), async (req, res) => {
  const result = await query(
    `SELECT id, start_at, end_at FROM availability_slots WHERE user_id = $1 ORDER BY start_at`,
    [req.user.id]
  );
  res.json({ slots: result.rows });
});

/** GET /api/availability/:userId  (admin only — view anyone's slots) */
router.get('/:userId', requireRole('admin'), async (req, res) => {
  const result = await query(
    `SELECT id, start_at, end_at FROM availability_slots WHERE user_id = $1 ORDER BY start_at`,
    [req.params.userId]
  );
  res.json({ slots: result.rows });
});

export default router;
