// Seeds the database per the assignment brief:
//   "Fill the data with a script initially. 10 users - 5 mentors - 1 admin"
//
// Run with:  npm run seed
//
// Idempotent-ish: it drops and recreates all tables first (via schema.sql)
// so you can re-run this freely during development.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { pool, query } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DEFAULT_PASSWORD = 'password123'; // same for all seeded users/mentors, for demo login ease

async function resetSchema() {
  console.log('Dropping existing tables (if any)...');
  await query(`
    DROP TABLE IF EXISTS bookings CASCADE;
    DROP TABLE IF EXISTS call_requests CASCADE;
    DROP TABLE IF EXISTS availability_slots CASCADE;
    DROP TABLE IF EXISTS call_types CASCADE;
    DROP TABLE IF EXISTS profiles CASCADE;
    DROP TABLE IF EXISTS users CASCADE;
    DROP TYPE IF EXISTS user_role CASCADE;
    DROP TYPE IF EXISTS booking_status CASCADE;
    DROP TYPE IF EXISTS call_request_status CASCADE;
  `);

  console.log('Applying schema.sql...');
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await query(schema);
}

const MENTORS = [
  {
    name: 'Ananya Rao',
    email: 'ananya.rao@mentorque.dev',
    domain: 'Frontend Engineering',
    tags: ['Tech', 'Big company', 'Senior Developer', 'India'],
    description:
      'Senior Frontend Engineer at a FAANG company with 8 years building consumer-scale React applications. Has reviewed 200+ resumes for referrals and knows exactly what big-tech recruiters screen for.',
  },
  {
    name: 'Rohan Mehta',
    email: 'rohan.mehta@mentorque.dev',
    domain: 'Backend Engineering',
    tags: ['Tech', 'Public company', 'Senior Developer', 'India', 'Good communication'],
    description:
      'Staff Backend Engineer at a large public tech company. Runs internal mock-interview panels and mentors juniors on distributed systems design. Known for calm, structured explanations.',
  },
  {
    name: 'Fiona Walsh',
    email: 'fiona.walsh@mentorque.dev',
    domain: 'Product Management',
    tags: ['Non-tech', 'Good communication', 'Ireland', 'Senior Developer'],
    description:
      'Group Product Manager based in Dublin with a background in career coaching. Excellent at breaking down job-market trends and helping candidates position their story clearly.',
  },
  {
    name: 'Devika Nair',
    email: 'devika.nair@mentorque.dev',
    domain: 'Data Science',
    tags: ['Tech', 'Big company', 'India', 'Good communication'],
    description:
      'Data Scientist at a top-tier big-tech firm, previously ran a career-transition bootcamp. Comfortable discussing both technical depth and how to translate DS work into a resume big tech recognizes.',
  },
  {
    name: 'Liam O\u2019Connor',
    email: 'liam.oconnor@mentorque.dev',
    domain: 'DevOps / Infrastructure',
    tags: ['Tech', 'Public company', 'Ireland', 'Senior Developer', 'Good communication'],
    description:
      'Principal SRE at a publicly listed cloud infrastructure company in Ireland. Runs the team\u2019s hiring loop and is well known internally for clear, encouraging interview feedback.',
  },
];

const USERS = [
  {
    name: 'Aditi Sharma',
    email: 'aditi.sharma@example.com',
    domain: 'Frontend Engineering',
    tags: ['Tech', 'Asks a lot of questions'],
    description: 'Frontend developer with 2 years experience in React, looking to move to a bigger product company.',
  },
  {
    name: 'Karan Verma',
    email: 'karan.verma@example.com',
    domain: 'Backend Engineering',
    tags: ['Tech', 'Good communication'],
    description: 'Backend engineer working with Node.js and Postgres, preparing for system design interviews.',
  },
  {
    name: 'Meera Iyer',
    email: 'meera.iyer@example.com',
    domain: 'Product Management',
    tags: ['Non-tech', 'Good communication'],
    description: 'Associate PM exploring a transition into a senior PM role, wants guidance on the job market.',
  },
  {
    name: 'Siddharth Rao',
    email: 'siddharth.rao@example.com',
    domain: 'Data Science',
    tags: ['Tech', 'Asks a lot of questions'],
    description: 'Data analyst upskilling into data science, wants to understand what big tech DS interviews test for.',
  },
  {
    name: 'Priya Menon',
    email: 'priya.menon@example.com',
    domain: 'DevOps / Infrastructure',
    tags: ['Tech', 'Good communication'],
    description: 'DevOps engineer with Kubernetes experience, targeting an SRE role at a larger company.',
  },
  {
    name: 'Arjun Nair',
    email: 'arjun.nair@example.com',
    domain: 'Frontend Engineering',
    tags: ['Tech', 'Asks a lot of questions'],
    description: 'Self-taught frontend developer, first-time job seeker, needs resume help to get past first screens.',
  },
  {
    name: 'Sneha Kulkarni',
    email: 'sneha.kulkarni@example.com',
    domain: 'Non-tech / Marketing',
    tags: ['Non-tech', 'Good communication'],
    description: 'Marketing professional pivoting careers, wants to understand how the current job market is shifting.',
  },
  {
    name: 'Vikram Singh',
    email: 'vikram.singh@example.com',
    domain: 'Backend Engineering',
    tags: ['Tech', 'Good communication'],
    description: 'Mid-level backend engineer preparing for mock interviews before a big-tech onsite loop.',
  },
  {
    name: 'Isha Kapoor',
    email: 'isha.kapoor@example.com',
    domain: 'Data Science',
    tags: ['Tech', 'Good communication'],
    description: 'Data scientist with 3 years experience, wants her resume repositioned for a senior big-tech role.',
  },
  {
    name: 'Rahul Deshmukh',
    email: 'rahul.deshmukh@example.com',
    domain: 'DevOps / Infrastructure',
    tags: ['Tech', 'Asks a lot of questions'],
    description: 'Infra engineer early in career, wants a mock interview with someone from the same domain.',
  },
];

const CALL_TYPES = [
  {
    code: 'resume_revamp',
    name: 'Resume Revamp',
    description: 'Ideally, we would want a mentor who is from big tech.',
    preferred_tags: ['Big company', 'Public company', 'Senior Developer'],
    match_on_domain: false,
  },
  {
    code: 'job_market_guidance',
    name: 'Job Market Guidance',
    description: 'A mentor who is good at communication.',
    preferred_tags: ['Good communication'],
    match_on_domain: false,
  },
  {
    code: 'mock_interview',
    name: 'Mock Interview',
    description: 'Someone from the same domain as the user.',
    preferred_tags: [],
    match_on_domain: true,
  },
];

/** Returns N slots of 1 hour across the next 7 days, in UTC, at a semi-random
 *  but deterministic-ish spread so admin/user/mentor calendars have visible
 *  overlaps to demo against. */
function generateWeekSlots(seedOffset) {
  const slots = [];
  const now = new Date();
  now.setUTCHours(0, 0, 0, 0);
  for (let day = 1; day <= 7; day++) {
    // Each "person" gets 2 slots a day, offset by their seedOffset so
    // different users/mentors don't all have identical availability.
    const hours = [9 + (seedOffset % 5), 14 + ((seedOffset + day) % 4)];
    for (const hour of hours) {
      const start = new Date(now);
      start.setUTCDate(start.getUTCDate() + day);
      start.setUTCHours(hour, 0, 0, 0);
      const end = new Date(start);
      end.setUTCHours(end.getUTCHours() + 1);
      slots.push({ start, end });
    }
  }
  return slots;
}

async function seed() {
  await resetSchema();

  const passwordHash = await bcrypt.hash(DEFAULT_PASSWORD, 10);
  const adminPasswordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);

  console.log('Creating admin...');
  const adminRes = await query(
    `INSERT INTO users (name, email, password_hash, role, timezone)
     VALUES ($1, $2, $3, 'admin', 'Asia/Kolkata') RETURNING id`,
    [process.env.ADMIN_NAME || 'Admin User', process.env.ADMIN_EMAIL || 'admin@example.com', adminPasswordHash]
  );
  const adminId = adminRes.rows[0].id;

  console.log('Creating call types...');
  const callTypeIds = {};
  for (const ct of CALL_TYPES) {
    const res = await query(
      `INSERT INTO call_types (code, name, description, preferred_tags, match_on_domain)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [ct.code, ct.name, ct.description, ct.preferred_tags, ct.match_on_domain]
    );
    callTypeIds[ct.code] = res.rows[0].id;
  }

  console.log('Creating mentors...');
  const mentorIds = [];
  for (let i = 0; i < MENTORS.length; i++) {
    const m = MENTORS[i];
    const userRes = await query(
      `INSERT INTO users (name, email, password_hash, role, timezone)
       VALUES ($1, $2, $3, 'mentor', $4) RETURNING id`,
      [m.name, m.email, passwordHash, m.tags.includes('Ireland') ? 'Europe/Dublin' : 'Asia/Kolkata']
    );
    const mentorId = userRes.rows[0].id;
    mentorIds.push(mentorId);

    await query(
      `INSERT INTO profiles (user_id, tags, description, domain) VALUES ($1, $2, $3, $4)`,
      [mentorId, m.tags, m.description, m.domain]
    );

    const slots = generateWeekSlots(i);
    for (const s of slots) {
      await query(
        `INSERT INTO availability_slots (user_id, start_at, end_at) VALUES ($1, $2, $3)`,
        [mentorId, s.start, s.end]
      );
    }
  }

  console.log('Creating users...');
  const userIds = [];
  for (let i = 0; i < USERS.length; i++) {
    const u = USERS[i];
    const userRes = await query(
      `INSERT INTO users (name, email, password_hash, role, timezone)
       VALUES ($1, $2, $3, 'user', 'Asia/Kolkata') RETURNING id`,
      [u.name, u.email, passwordHash]
    );
    const userId = userRes.rows[0].id;
    userIds.push(userId);

    await query(
      `INSERT INTO profiles (user_id, tags, description, domain) VALUES ($1, $2, $3, $4)`,
      [userId, u.tags, u.description, u.domain]
    );

    const slots = generateWeekSlots(i + 2); // offset so overlaps aren't trivially identical
    for (const s of slots) {
      await query(
        `INSERT INTO availability_slots (user_id, start_at, end_at) VALUES ($1, $2, $3)`,
        [userId, s.start, s.end]
      );
    }
  }

  console.log('Creating a few pending call requests for demo purposes...');
  const demoRequests = [
    { userIdx: 0, code: 'resume_revamp' },
    { userIdx: 1, code: 'mock_interview' },
    { userIdx: 2, code: 'job_market_guidance' },
    { userIdx: 7, code: 'mock_interview' },
    { userIdx: 8, code: 'resume_revamp' },
  ];
  for (const r of demoRequests) {
    await query(
      `INSERT INTO call_requests (user_id, call_type_id, status) VALUES ($1, $2, 'pending')`,
      [userIds[r.userIdx], callTypeIds[r.code]]
    );
  }

  console.log('\nSeed complete.');
  console.log('----------------------------------------');
  console.log(`Admin login:   ${process.env.ADMIN_EMAIL || 'admin@example.com'} / ${ADMIN_PASSWORD}`);
  console.log(`Any user/mentor login: <their email above> / ${DEFAULT_PASSWORD}`);
  console.log('----------------------------------------');

  await pool.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
