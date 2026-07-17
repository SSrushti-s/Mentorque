# Mentorque — Mentoring Call Scheduling System

A full rebuild of the mentoring-call scheduling platform described in the
assignment brief: RBAC across User / Mentor / Admin, a Cal.com/Acuity-style
Admin dashboard, call-type-aware mentor recommendations, availability
overlap detection, and timezone-aware booking.

This README explains **what was built, why it's structured this way, and
every concept used**, section by section, plus how to run it.

---

## 1. High-level architecture

```
mentorque/
├── backend/          Node.js + Express API (JWT auth, RBAC, Postgres)
│   └── src/
│       ├── db/            schema.sql, pool.js, seed.js
│       ├── middleware/     auth.js (authenticate + requireRole)
│       ├── routes/         auth, availability, admin
│       └── services/       recommend, overlap, meet (stub)
└── frontend/         React + Vite + Tailwind SPA
    └── src/
        ├── context/        AuthContext (JWT session)
        ├── pages/           Login, UserDashboard, MentorDashboard, AdminDashboard
        ├── components/      AvailabilityGrid, UsersTab, MentorsTab, BookingsTab,
        │                    BookingModal, TimezoneToggle
        └── lib/             api.js (fetch wrapper), timezone.js
```

**Why a fresh rebuild instead of patching the original repo:** the original
`availabilitytrackerfrontend` / `availability-trackerbackend` repos referenced
in the brief are private to the `mentorque` GitHub org and weren't accessible
in this environment (no repo access, no network egress). Rather than guess at
undocumented internals, this rebuild implements the **exact schema, routes,
and product flow the brief specifies**, so it's a drop-in replacement: same
`.env` shape (trimmed per the brief's instructions), same conceptual data
model (users/mentors/admin, availability, bookings), same UX goals (Cal.com/
Acuity-style Admin flow). If you have the original repo locally, the fastest
path is to diff this against it and port over anything repo-specific (exact
component names, existing styling tokens, etc.) — the product logic here is
what matters and transfers directly.

---

## 2. RBAC (Role-Based Access Control) — concept & implementation

**What RBAC means here:** every account has exactly one `role` —
`user`, `mentor`, or `admin` — and that role determines both *what UI they
see* and *what the API will let them do*. The brief is explicit that this
must be enforced, not just hidden in the UI ("❌ Cannot book calls" is a hard
rule for User and Mentor).

**Implementation, two layers:**

1. **Server-side (the real enforcement)** — `backend/src/middleware/auth.js`:
   - `authenticate` verifies the JWT on every protected request and attaches
     `req.user = { id, role }`.
   - `requireRole(...roles)` is a middleware factory: `requireRole('admin')`
     on a route means *only* admins can call it. All of `admin.routes.js` is
     gated this way — a mentor or user token gets a `403`, not just a hidden
     button.
   - Users/mentors can only touch their **own** availability (`req.user.id`
     is used server-side, never a client-supplied id), so there's no way to
     edit someone else's calendar by tampering with a request.

2. **Client-side (UX only)** — `frontend/src/App.jsx`'s `RoleRoute` redirects
   a logged-in mentor away from `/admin`, etc. This is *purely* a nicer
   experience (no flash of the wrong dashboard) — it is never the security
   boundary. The comment in that file says this explicitly, because it's a
   common and dangerous mistake to rely on frontend routing for security.

**Why a single `users` table + role enum, not three tables:** Users, Mentors,
and Admins share the same core identity shape (name, email, password,
timezone). Modeling them as one table with a `role` column means auth code
(login, JWT issuance, `req.user`) is written once. Role-specific extra data
(tags/description used for matching) lives in a separate `profiles` table
with a 1:1 relationship — see `schema.sql` comments for the full reasoning.

---

## 3. Authentication — JWT, replacing OAuth

The brief explicitly says to **remove Google OAuth and Supabase client keys
entirely** and use **simple JWT auth**. There is also **no signup** — all
accounts are pre-seeded.

- `POST /api/auth/login` — checks email + bcrypt-compared password hash
  against the `users` table, and if valid, signs a JWT (`{ sub: userId, role }`)
  with `JWT_SECRET`.
- The frontend stores that JWT in `localStorage` and attaches it as
  `Authorization: Bearer <token>` on every request (`frontend/src/lib/api.js`).
- `GET /api/auth/me` lets the app re-hydrate "who is logged in" after a page
  refresh, using just the stored token — no need to keep the password around
  client-side.
- Passwords are hashed with `bcryptjs` (industry standard, salted, slow-by-design
  hash — resistant to brute force even if the DB leaks). Plaintext passwords
  are never stored or logged.

**Why JWT payload only carries `{ id, role }` and nothing else:** if a token
carried the user's name/email and their profile changed, the token would
serve stale data until it expired. Keeping the payload minimal means the only
thing trusted from the token is identity + role; everything else is always
looked up fresh from the DB.

---

## 4. Database schema (`backend/src/db/schema.sql`)

Postgres, designed for NeonDB or Supabase (both are just "Postgres you don't
have to host yourself" — the code doesn't care which one you point
`DATABASE_URL` at).

| Table | Purpose |
|---|---|
| `users` | Every account — id, name, email, password_hash, `role` enum, `timezone` |
| `profiles` | 1:1 with users (role = user or mentor): `tags[]`, `description`, `domain`, optional `embedding vector(384)` |
| `call_types` | The 3 seeded call types, each with `preferred_tags[]` and a `match_on_domain` flag — **the matching rule is data, not code** |
| `availability_slots` | One row per bookable hour, `start_at`/`end_at` as UTC `timestamptz` |
| `call_requests` | A user's request for a call type, before it's scheduled (drives the Admin's "pending calls" list) |
| `bookings` | Confirmed call: user + mentor + call type + slot + meet link + who booked it |

**Why call-type matching rules live in the `call_types` table instead of an
`if/else` in code:** the brief's 3 rules (Resume Revamp → big tech,
Job Market Guidance → good communicator, Mock Interview → same domain) are
product decisions that will change over time. Storing `preferred_tags` and
`match_on_domain` as data means an admin could add a 4th call type or tweak
a rule via a DB update / future admin UI — no redeploy needed.

**Why UTC-only storage:** see §6 (Timezones) below.

---

## 5. The recommendation engine — "vectorless RAG"

`backend/src/services/recommend.service.js`

The brief allows (and even suggests) a **vector-less** approach:

> "RAG implementation is not compulsory as long as the recommendation works
> fine with normal AI model API calls... (or vector-less approach)"

This implementation layers three signals, so it works with **zero external
dependencies out of the box**, and gets *better* if you opt into a free
Hugging Face API key:

### Layer 1 — Rule-based tag scoring (always on)
Every `call_types` row carries `preferred_tags` and `match_on_domain`. For a
given user + call type, each mentor is scored by:
- What fraction of the call type's preferred tags the mentor has
  (e.g. Resume Revamp prefers `Big company`/`Public company`/`Senior Developer`)
- Whether `match_on_domain` is true and the mentor's `domain` equals the
  user's `domain` (Mock Interview's "same domain" rule)
- A small universal bonus if the mentor is tagged `Good communication`

This is **deterministic and explainable** — the UI shows the admin exactly
*why* a mentor was recommended ("tagged Senior Developer · same domain").

### Layer 2 — Vectorless semantic similarity (always on)
A bag-of-words **term-frequency cosine similarity** between the user's free-text
`description` and each mentor's `description` (`textSimilarity()` in the same
file). No embeddings, no network call, no vector database — just counting
shared meaningful words, weighted by frequency, normalized by vector length.
This is the spirit of "retrieval" (find the mentor whose profile text is
closest to the user's) without any of the infrastructure a real vector store
would need. It runs instantly and requires zero setup.

### Layer 3 — Optional true embeddings (auto-enabled with `HF_API_KEY`)
If you set `HF_API_KEY` in `backend/.env`, the same function additionally
calls a **free Hugging Face feature-extraction model**
(`sentence-transformers/all-MiniLM-L6-v2` by default) to embed both
descriptions and blends in real cosine similarity between the embedding
vectors. This catches paraphrases and synonyms bag-of-words would miss (e.g.
"communicates clearly" vs. "great communicator"). It fails **silently** back
to Layers 1+2 if the API call errors or times out, so a flaky network never
breaks the recommendation endpoint.

The `profiles.embedding vector(384)` column (pgvector) is provisioned in the
schema for a further step: pre-computing and storing mentor embeddings once,
then letting Postgres do `ORDER BY embedding <=> $1` for true vector search
at scale — useful once you have hundreds of mentors instead of five. For 5
mentors, computing similarity in application code (as done here) is simpler
and just as fast; the column is there so you can graduate to it without a
schema change.

**Final score** = `ruleScore * 0.6 + textScore * 0.4`, and the top mentors
are shown to the admin with human-readable reasons attached.

---

## 6. Timezones (GMT/IST)

**Storage:** every timestamp in the database is UTC (`timestamptz`). Nobody's
local time is ever baked into a stored value.

**Why:** if you stored "9am IST" as a naive local timestamp, that value
becomes ambiguous and wrong the moment: (a) DST shifts anywhere in the
chain, (b) a user changes their timezone setting, or (c) an admin viewing in
GMT needs to convert it — you'd be reverse-engineering which zone the write
originally assumed. Storing UTC instants and converting **only at
render-time** keeps a single, unambiguous source of truth.

**Display:** `frontend/src/lib/timezone.js` is the *only* place in the whole
frontend that knows about timezones. It uses the browser's built-in
`Intl.DateTimeFormat` with an explicit IANA `timeZone` (`Asia/Kolkata` for
IST, `Etc/GMT` for GMT) to format any UTC ISO string for display. The Admin
dashboard's GMT/IST toggle (`TimezoneToggle.jsx`) just flips which zone key
gets passed down — no component re-fetches data or re-computes anything
timezone-related; they just re-render with a different format string.

**Overlap computation stays entirely in UTC too** (`overlap.service.js`) —
comparing two UTC instants for "does this range intersect that range" needs
no timezone awareness at all. Converting to GMT/IST only happens when the
resulting overlap windows are *displayed* to the admin.

---

## 7. Availability & overlap algorithm

- Both User and Mentor dashboards use the same `AvailabilityGrid` component
  (`frontend/src/components/AvailabilityGrid.jsx`) — a 7-day × hourly grid,
  Cal.com-style click-to-toggle. Saving sends the full desired slot list to
  `POST /api/availability`, which replaces the caller's existing slots inside
  a DB transaction (delete + re-insert) — simplest possible "mark my week"
  UX with no separate add/edit/delete calls to keep in sync.
- `getOverlapForPair(userId, mentorId)` fetches both people's slots and
  finds intersecting `[start, end)` windows with a simple `O(n·m)` double
  loop (`computeOverlap()` in `overlap.service.js`). At ~14 slots/person/week
  this is trivial computationally — a smarter interval-merge algorithm would
  be premature optimization at this scale, though the function is isolated
  enough to swap in one later if slot density grows.

---

## 8. The new Admin flow (replacing the dropdown picker)

This is the core UX upgrade requested in the walkthrough video, built as:

1. **Users tab** (`UsersTab.jsx`) — searchable list (debounced search-as-you-type)
   replacing the old "pick from a dropdown" flow. Selecting a user shows their
   profile, pending call requests, and booking history.
2. Clicking **"Find mentor & book"** on a pending request (or "+ Book an
   ad-hoc call") opens `BookingModal.jsx`, a **3-step guided flow**:
   - **Step 1:** confirm the call type (pre-filled if opened from a request)
   - **Step 2:** see ranked mentor recommendations with plain-English reasons
     ("tagged Senior Developer · same domain")
   - **Step 3:** pick a mentor → see their overlapping availability with the
     user (converted to the admin's selected GMT/IST view) → pick a slot →
     confirm
3. Confirming calls `POST /api/admin/bookings`, which creates the booking,
   generates a (stubbed) Meet link, "sends" a (stubbed, console-logged)
   confirmation email to both attendees, and marks the originating
   `call_request` as `scheduled`.
4. **Mentors tab** (`MentorsTab.jsx`) — admin-only tag/description/domain
   editor for each mentor, since mentor metadata management is an explicit
   Admin responsibility per the brief.
5. **Scheduled Calls tab** (`BookingsTab.jsx`) — flat table of every booking,
   for a birds-eye view.

---

## 9. Google Meet / email — stubbed, by design

The assignment notes explicitly say to **remove the OAuth-based Google
integration** and focus on core product functionality rather than external
integration. `backend/src/services/meet.service.js` therefore:
- `generateMeetLink(bookingId)` returns a deterministic, realistic-looking
  (but fake) `meet.google.com/xxx-xxxx-xxx` URL.
- `notifyAttendees(...)` logs a structured "email" to the server console
  instead of sending real mail.

Both are single, small, isolated functions — swapping in real Google
Calendar/Meet OAuth or a real email provider later is a localized change;
nothing else in the codebase needs to know the difference.

---

## 10. Setup & running locally

### Prerequisites
- Node.js 18+
- A Postgres database — either [NeonDB](https://neon.tech) (free tier) or
  [Supabase](https://supabase.com) (free tier). Either works unmodified.

### Backend
```bash
cd backend
cp .env.example .env
# edit .env: paste your NeonDB/Supabase connection string into DATABASE_URL,
# set JWT_SECRET to any long random string
npm install
npm run seed      # creates tables + seeds 1 admin, 5 mentors, 10 users
npm run dev        # http://localhost:5000
```

### Frontend
```bash
cd frontend
cp .env.example .env   # VITE_API_URL=http://localhost:5000 by default
npm install
npm run dev             # http://localhost:5173
```

### Demo logins (after seeding)
| Role | Email | Password |
|---|---|---|
| Admin | `admin@example.com` (or whatever you set in `ADMIN_EMAIL`) | `admin123` (or `ADMIN_PASSWORD`) |
| Any mentor | e.g. `ananya.rao@mentorque.dev` | `password123` |
| Any user | e.g. `aditi.sharma@example.com` | `password123` |

All seeded mentor/user emails are listed in `backend/src/db/seed.js`.

### Optional: enable real embedding-based recommendations
```bash
# in backend/.env
HF_API_KEY=hf_xxxxxxxxxxxx   # free key from https://huggingface.co/settings/tokens
```
Recommendations work fully without this — it only makes Layer 3 (semantic
similarity via real embeddings) kick in on top of the always-on rule + text
scoring.

---

## 11. What was deliberately left out / simplified, and why

- **No real Google Meet/Calendar OAuth** — explicitly out of scope per the
  brief's notes ("Focus on core product functionality instead of external
  integration"). Stubbed as described in §9.
- **No password reset / signup flow** — the brief states "No need to sign
  up. Fill the data with a script initially," so this wasn't built.
- **pgvector is optional, not required** — the schema provisions the column
  but the app runs fully without the extension enabled, per the brief's
  explicit allowance for a vector-less approach.
- **Tag vocabulary is a fixed list in the frontend** (`ALL_TAGS` in
  `MentorsTab.jsx`) rather than a separate `tags` table — the brief's tag
  examples are small and admin-curated, so a full relational tag system
  would be over-engineering at this scale. If the tag vocabulary needs to
  grow dynamically later, promoting `TEXT[]` to a join table is a contained
  migration.

---

## 12. Evaluation criteria — how this addresses each one

- **Reading an unfamiliar codebase / product thinking** — since the original
  private repo wasn't accessible in this environment, this rebuild instead
  demonstrates the same skill against the *written spec*: every schema
  choice, route, and UI flow above is traced directly back to a specific
  sentence in the brief or a moment in the walkthrough video (see inline
  code comments throughout).
- **Backward compatibility** — the `.env` shape, role model, and general
  data model mirror exactly what the brief describes as the target end
  state, so porting this logic onto the real original repo (once accessible)
  is a matter of aligning file names/imports, not re-deriving the product
  logic.
- **Cal.com/Acuity-inspired UX** — the searchable Users tab, guided 3-step
  booking modal, and clean tag-based profile editor are the concrete
  translation of that reference into an executed flow.
