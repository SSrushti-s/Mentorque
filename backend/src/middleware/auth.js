// ============================================================================
// RBAC middleware
//
// This replaces the old OAuth + Supabase-client-key based auth mentioned in
// the assignment notes. The model is deliberately simple:
//
//   1. authenticate  -> verifies the JWT on every protected request and
//      attaches { id, role } to req.user. No DB hit needed per-request
//      because the role is embedded in the token itself.
//
//   2. requireRole(...roles) -> a small factory that returns middleware
//      checking req.user.role is one of the allowed roles. This is what
//      actually enforces "Users/Mentors cannot book calls" and
//      "Only Admin can manage mentor metadata" from the brief.
//
// Composing them as `router.get('/x', authenticate, requireRole('admin'), handler)`
// keeps each route's access rules readable at a glance, instead of buried
// inside handler logic.
// ============================================================================
import { verifyToken } from '../utils/jwt.js';

export function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Missing Authorization header' });
  }

  try {
    const payload = verifyToken(token);
    req.user = { id: payload.sub, role: payload.role };
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: this action requires role ${allowedRoles.join(' or ')}, you are ${req.user.role}`,
      });
    }
    next();
  };
}
