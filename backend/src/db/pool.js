// Single shared pg Pool. NeonDB/Supabase both require SSL for external
// connections, so we turn it on unless explicitly running against local
// Postgres (DATABASE_URL containing "localhost").
import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    'DATABASE_URL is not set. Copy .env.example to .env and point it at your NeonDB/Supabase Postgres instance.'
  );
}

const isLocal = process.env.DATABASE_URL.includes('localhost') || process.env.DATABASE_URL.includes('127.0.0.1');

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isLocal ? false : { rejectUnauthorized: false },
});

// Small helper so route files don't each import `pool` and repeat
// `pool.query(...)` boilerplate — also gives us one place to add query
// logging/timing later if needed.
export async function query(text, params) {
  const start = Date.now();
  const res = await pool.query(text, params);
  if (process.env.NODE_ENV !== 'production') {
    const ms = Date.now() - start;
    console.log(`[db] ${ms}ms  ${text.replace(/\s+/g, ' ').trim().slice(0, 120)}`);
  }
  return res;
}
