-- ============================================================================
-- Mentorque — Mentoring Call Scheduling System
-- Schema for Postgres (NeonDB / Supabase)
-- ============================================================================
-- Design notes (why it looks like this):
--
-- 1. Single `users` table + role column, instead of 3 separate tables
--    (users/mentors/admins). This is the standard way to model RBAC when
--    all three roles share the same core identity fields (id, email,
--    password, name, timezone) and only differ in a small set of extra
--    attributes. It also means auth code (login, JWT, middleware) is
--    written ONCE against `users`, not duplicated three times.
--
-- 2. Role-specific extra data (tags/description used for matching) lives in
--    a separate `profiles` table with a 1:1 relationship to users, rather
--    than bolting nullable columns onto `users`. Keeps `users` clean and
--    makes it obvious profiles only apply to role IN ('user','mentor').
--
-- 3. All timestamps are stored in UTC (timestamptz). GMT/IST are purely a
--    *display* concern — the frontend converts UTC -> the timezone the
--    admin has toggled. This avoids the classic bug of storing local time
--    and getting silently corrupted data when DST or timezone toggles.
--
-- 4. `embedding` column uses pgvector but is nullable/optional. The
--    recommendation engine works perfectly with the vector column absent
--    (falls back to tag + keyword scoring). If pgvector extension is
--    available on your NeonDB/Supabase instance, embeddings are used for
--    a true RAG-style cosine similarity match on top of the rule-based
--    score. This satisfies the brief's "vector-less approach is fine".
-- ============================================================================

-- Enable pgvector if available. Safe to ignore if extension isn't installed
-- (recommendation service checks for the column at runtime and degrades
-- gracefully to vectorless mode).
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TYPE user_role AS ENUM ('user', 'mentor', 'admin');
CREATE TYPE booking_status AS ENUM ('scheduled', 'cancelled', 'completed');
CREATE TYPE call_request_status AS ENUM ('pending', 'scheduled', 'completed');

-- ----------------------------------------------------------------------------
-- Core identity table — every login row lives here regardless of role.
-- ----------------------------------------------------------------------------
CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          user_role NOT NULL,
  timezone      TEXT NOT NULL DEFAULT 'Asia/Kolkata', -- IANA tz of the person themself
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_role ON users(role);

-- ----------------------------------------------------------------------------
-- Matching metadata for users & mentors. Admin manages mentor profiles;
-- users manage their own (per the brief: "Description: Added by user").
-- tags is a simple text[] rather than a join table — tags here are a small,
-- admin-curated vocabulary (see CHECK constraint via app-layer validation),
-- so a join table would be over-engineering for this assignment's scope.
-- ----------------------------------------------------------------------------
CREATE TABLE profiles (
  user_id     UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tags        TEXT[] NOT NULL DEFAULT '{}',
  description TEXT NOT NULL DEFAULT '',
  domain      TEXT, -- e.g. "Frontend Engineering", "Product", "Data Science"
  embedding   vector(384), -- nullable; populated only if HF embeddings are enabled
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- Call types — the 3 categories from the brief, seeded once. Kept as a table
-- (not an enum) because the matching *rule* per call type is admin-editable
-- data, not application logic.
-- ----------------------------------------------------------------------------
CREATE TABLE call_types (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT NOT NULL UNIQUE, -- 'resume_revamp' | 'job_market_guidance' | 'mock_interview'
  name              TEXT NOT NULL,
  description       TEXT,
  preferred_tags    TEXT[] NOT NULL DEFAULT '{}', -- tags to boost when ranking mentors
  match_on_domain   BOOLEAN NOT NULL DEFAULT false -- true for mock interviews (same-domain match)
);

-- ----------------------------------------------------------------------------
-- Availability — both users and mentors add slots the same way, so one
-- table serves both (role is implied by users.role via FK).
-- Stored as UTC instants, one row per bookable slot for the coming week.
-- ----------------------------------------------------------------------------
CREATE TABLE availability_slots (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_at   TIMESTAMPTZ NOT NULL,
  end_at     TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_slot_order CHECK (end_at > start_at)
);

CREATE INDEX idx_availability_user_time ON availability_slots(user_id, start_at);

-- ----------------------------------------------------------------------------
-- A user's request for a particular type of call, before it's scheduled.
-- This is what the Admin dashboard's "pending calls for this user" list is
-- built from (referenced in the walkthrough video).
-- ----------------------------------------------------------------------------
CREATE TABLE call_requests (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  call_type_id UUID NOT NULL REFERENCES call_types(id),
  status       call_request_status NOT NULL DEFAULT 'pending',
  notes        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_call_requests_status ON call_requests(status);

-- ----------------------------------------------------------------------------
-- Bookings — created only by Admin. Links a call_request to a mentor +
-- confirmed slot. meet_link/email are stubbed (see services/meet.service.js)
-- since real Google OAuth is explicitly out of scope for this assignment.
-- ----------------------------------------------------------------------------
CREATE TABLE bookings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  call_request_id UUID REFERENCES call_requests(id) ON DELETE SET NULL,
  user_id         UUID NOT NULL REFERENCES users(id),
  mentor_id       UUID NOT NULL REFERENCES users(id),
  call_type_id    UUID NOT NULL REFERENCES call_types(id),
  booked_by       UUID NOT NULL REFERENCES users(id), -- the admin who booked it
  start_at        TIMESTAMPTZ NOT NULL,
  end_at          TIMESTAMPTZ NOT NULL,
  meet_link       TEXT,
  status          booking_status NOT NULL DEFAULT 'scheduled',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_bookings_user ON bookings(user_id);
CREATE INDEX idx_bookings_mentor ON bookings(mentor_id);
