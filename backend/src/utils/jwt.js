import jwt from 'jsonwebtoken';

const SECRET = process.env.JWT_SECRET;
const EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!SECRET) {
  throw new Error('JWT_SECRET is not set. Add it to your .env file.');
}

/** Payload is intentionally minimal: id + role. Anything else (name, email)
 *  is looked up fresh from the DB when needed, so a token can't go stale
 *  and leak outdated info if a user's profile changes. */
export function signToken({ id, role }) {
  return jwt.sign({ sub: id, role }, SECRET, { expiresIn: EXPIRES_IN });
}

export function verifyToken(token) {
  return jwt.verify(token, SECRET); // throws if invalid/expired
}
