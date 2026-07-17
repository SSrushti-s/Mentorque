import 'dotenv/config';
import express from 'express';
import cors from 'cors';
// Patches Express route handlers so that rejected promises inside `async`
// handlers are forwarded to the error-handling middleware automatically.
// Without this, an unhandled rejection in e.g. `router.get('/users', async (req,res) => {...})`
// would crash the request silently instead of returning a 500 — most routes
// in this codebase are async and deliberately skip per-route try/catch for
// unexpected errors, relying on this import + the error handler below.
import 'express-async-errors';

import authRoutes from './routes/auth.routes.js';
import availabilityRoutes from './routes/availability.routes.js';
import adminRoutes from './routes/admin.routes.js';

const app = express();

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', authRoutes);
app.use('/api/availability', availabilityRoutes);
app.use('/api/admin', adminRoutes);

// Central error handler — keeps route files free of repetitive try/catch
// blocks for unexpected errors (auth/validation errors are still handled
// inline where the message matters, e.g. 401/403/400 above).
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`Mentorque backend listening on http://localhost:${PORT}`);
});
