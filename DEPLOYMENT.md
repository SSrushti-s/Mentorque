# Mentorque — Run Locally & Deploy Globally

## PART A — Run Locally (recap + troubleshooting)

### 1. Get a free Postgres database
Pick one:
- **NeonDB** (recommended, has pgvector built in): neon.tech → New Project → copy the connection string (looks like `postgresql://user:pass@ep-xxx.neon.tech/dbname?sslmode=require`)
- **Supabase**: supabase.com → New Project → Settings → Database → Connection string (use the "Connection pooling" URI for `DATABASE_URL`)

### 2. Backend
```bash
cd backend
cp .env.example .env
```
Edit `.env`:
```
DATABASE_URL=<paste your Neon/Supabase URL>
JWT_SECRET=<any long random string, e.g. run `openssl rand -hex 32`>
PORT=5000
FRONTEND_URL=http://localhost:5173
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=admin123
```
```bash
npm install
npm run seed     # wipes & recreates tables, inserts 1 admin, 5 mentors, 10 users
npm run dev       # http://localhost:5000
```
Verify it's up: open `http://localhost:5000/api/health` → should return `{"ok":true}`.

### 3. Frontend
```bash
cd frontend
cp .env.example .env    # VITE_API_URL=http://localhost:5000
npm install
npm run dev               # http://localhost:5173
```

### 4. Log in and test all three roles
| Role | Email | Password |
|---|---|---|
| Admin | admin@example.com | admin123 |
| Mentor | ananya.rao@mentorque.dev | password123 |
| User | aditi.sharma@example.com | password123 |

**Smoke-test checklist:**
1. Log in as a user → mark a few availability slots → save → refresh → confirm they persisted.
2. Log in as a mentor → same check.
3. Log in as admin → Users tab → search → click a user with a "pending" badge → "Find mentor & book" → confirm you see ranked mentors with reasons → pick one → confirm overlapping slots show → book → check the Scheduled Calls tab shows it.
4. Toggle GMT/IST on the admin dashboard and confirm times shift by 5:30.

### Common issues
| Symptom | Cause | Fix |
|---|---|---|
| `DATABASE_URL is not set` | `.env` not created/loaded | Confirm `backend/.env` exists and you ran commands from `backend/` |
| `password authentication failed` | Wrong connection string or missing `?sslmode=require` | Re-copy the exact URI from Neon/Supabase dashboard |
| CORS error in browser console | `FRONTEND_URL` in backend `.env` doesn't match the frontend's actual origin | Set it to `http://localhost:5173` locally, and to your deployed frontend URL in production |
| Login works but every other request 401s | Token not attached / `JWT_SECRET` mismatch after restart | Make sure `JWT_SECRET` doesn't change between restarts; log out/in again |
| `relation "users" does not exist` | Seed script never ran, or ran against a different DB | Re-run `npm run seed` and confirm `DATABASE_URL` points at the DB you're checking |

---

## PART B — Deploy Globally

The simplest reliable path uses three free-tier platforms, matching the app's shape exactly: **NeonDB (DB) + Render (backend) + Vercel (frontend)**. No Docker or servers to manage.

### Step 1 — Push the code to GitHub
```bash
cd mentorque
git init
git add .
git commit -m "Mentorque: RBAC scheduling system"
# create a repo on github.com, then:
git remote add origin https://github.com/<you>/mentorque.git
git push -u origin main
```

### Step 2 — Database (skip if you already made one for local dev)
Use the same NeonDB project — it's already globally hosted, nothing to deploy. Just don't re-run `npm run seed` against it accidentally once real bookings exist.

### Step 3 — Backend → Render
1. render.com → New → Web Service → connect your GitHub repo
2. **Root directory**: `backend`
3. **Build command**: `npm install`
4. **Start command**: `npm start`
5. **Environment variables** (Render dashboard → Environment): paste everything from your local `backend/.env`, but:
   - `FRONTEND_URL` → you'll fill this in *after* Step 4, once you have the Vercel URL
   - `NODE_ENV=production`
6. Deploy. Render gives you a URL like `https://mentorque-backend.onrender.com`.
7. Run the seed **once** against production: Render → Shell tab (or a one-off Job) → `npm run seed`. **Do this exactly once** — re-running wipes all real bookings.
8. Confirm `https://mentorque-backend.onrender.com/api/health` returns `{"ok":true}`.

> Alternative to Render: **Railway** or **Fly.io** — same idea (connect repo, set root dir to `backend`, set env vars, deploy). Pick whichever has the free-tier terms you prefer.

### Step 4 — Frontend → Vercel
1. vercel.com → New Project → import the same GitHub repo
2. **Root directory**: `frontend`
3. **Framework preset**: Vite (auto-detected)
4. **Environment variable**: `VITE_API_URL=https://mentorque-backend.onrender.com` (your Render URL from Step 3)
5. Deploy. Vercel gives you a URL like `https://mentorque.vercel.app`.

### Step 5 — Close the loop: CORS
Go back to Render → your backend service → Environment → set:
```
FRONTEND_URL=https://mentorque.vercel.app
```
Redeploy the backend so the new CORS origin takes effect.

### Step 6 — Final verification
Open `https://mentorque.vercel.app`, log in as admin, and run through the same smoke-test checklist from Part A. Check the Render logs tab while you do it — you should see the stubbed "📧 Booking confirmation" log line appear when you book a call, confirming the full request round-trip works in production.

### Step 7 (optional) — Custom domain
Both Render and Vercel let you attach a custom domain under Settings → Domains, with automatic HTTPS. Point your DNS `CNAME`/`A` record as instructed by each platform, and update `FRONTEND_URL`/`VITE_API_URL` to match once the domain is live.

### Notes on the free tiers
- Render's free web services **spin down after inactivity** and take ~30–60s to wake on the next request — fine for a demo/interview, not for production traffic. Upgrade to a paid instance to avoid cold starts.
- NeonDB's free tier has a storage/compute cap that's more than enough for this dataset (15 seeded people + a handful of bookings).
- If you enable `HF_API_KEY` for real embeddings in production, set it as a Render environment variable the same way as the others.
