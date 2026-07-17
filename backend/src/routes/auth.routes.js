// Simple JWT login — replaces the old Google OAuth flow entirely, per the
// assignment notes ("Remove this completely and keep authentication simple
// (basic JWT login for now)"). There is no signup endpoint: per the brief,
// all users/mentors/admin are pre-seeded by the seed script.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { query } from '../db/pool.js';
import { signToken } from '../utils/jwt.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'email and password are required' });
  }

  const result = await query(
    `SELECT id, name, email, password_hash, role, timezone FROM users WHERE email = $1`,
    [email.toLowerCase().trim()]
  );

  const user = result.rows[0];
  if (!user) {
    // Same generic error whether the email doesn't exist or the password is
    // wrong — avoids leaking which emails are registered.
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = signToken({ id: user.id, role: user.role });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      timezone: user.timezone,
    },
  });
});

// Lets the frontend re-hydrate "who am I" on page refresh, given a stored
// token, without re-sending the password.
router.get('/me', authenticate, async (req, res) => {
  const result = await query(
    `SELECT id, name, email, role, timezone FROM users WHERE id = $1`,
    [req.user.id]
  );
  const user = result.rows[0];
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user });
});

export default router;
