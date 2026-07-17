// ============================================================================
// Mentor recommendation engine
//
// The brief explicitly allows a "vector-less" approach:
//   "RAG implementation is not compulsory as long as the recommendation
//    works fine with normal AI model API calls... (or vector-less approach)"
//
// This file implements BOTH, layered:
//
//   Layer 1 (always on) — Rule-based tag scoring.
//     Each call_type row has `preferred_tags` (e.g. Resume Revamp prefers
//     mentors tagged "Big company"/"Senior Developer") and a
//     `match_on_domain` flag (Mock Interview -> same domain as the user).
//     This directly encodes the brief's matching table and is deterministic
//     and instantly explainable to the admin ("recommended because: same
//     domain, tagged Senior Developer").
//
//   Layer 2 (always on) — Vectorless semantic overlap.
//     A lightweight bag-of-words cosine similarity between the user's
//     `description` and the mentor's `description`. No external API or
//     network call required, so recommendations work out of the box with
//     zero setup. This is the "RAG" part in spirit: retrieval of the most
//     relevant mentor profile based on free-text similarity, without a
//     vector database.
//
//   Layer 3 (optional, auto-enabled if HF_API_KEY is set) — True embeddings.
//     Calls a free Hugging Face feature-extraction model to embed both
//     descriptions and computes cosine similarity on the resulting vectors.
//     If `profiles.embedding` (pgvector) has been populated (see
//     scripts/embed.js), this can instead be pushed down into Postgres as
//     `ORDER BY embedding <=> $1` for true vector search. Both paths are
//     provided; embed.js explains how to switch NeonDB over to the pgvector
//     path once you've enabled the extension.
//
// Final score = ruleScore * RULE_WEIGHT + textScore * TEXT_WEIGHT
// ============================================================================
import { query } from '../db/pool.js';

const RULE_WEIGHT = 0.6;
const TEXT_WEIGHT = 0.4;

const STOPWORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be',
  'been', 'being', 'to', 'of', 'in', 'on', 'for', 'with', 'at', 'by', 'from',
  'as', 'that', 'this', 'it', 'has', 'have', 'had', 'will', 'would', 'can',
  'could', 'about', 'their', 'his', 'her', 'its', 'who', 'what', 'want',
  'wants', 'like', 'into',
]);

function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

/** Simple term-frequency cosine similarity between two free-text strings.
 *  This is the "vectorless RAG" layer — no embeddings, no external calls,
 *  just bag-of-words overlap weighted by term frequency. Good enough to
 *  rank "same-domain, similar phrasing" descriptions above unrelated ones. */
function textSimilarity(textA, textB) {
  const a = tokenize(textA);
  const b = tokenize(textB);
  if (a.length === 0 || b.length === 0) return 0;

  const freqA = {};
  for (const w of a) freqA[w] = (freqA[w] || 0) + 1;
  const freqB = {};
  for (const w of b) freqB[w] = (freqB[w] || 0) + 1;

  const vocab = new Set([...Object.keys(freqA), ...Object.keys(freqB)]);
  let dot = 0, magA = 0, magB = 0;
  for (const w of vocab) {
    const x = freqA[w] || 0;
    const y = freqB[w] || 0;
    dot += x * y;
    magA += x * x;
    magB += y * y;
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/** Rule score in [0, 1] based on the call type's preferred tags + domain match. */
function ruleScore({ callType, userProfile, mentorProfile }) {
  const reasons = [];
  let score = 0;
  let maxScore = 0;

  if (callType.preferred_tags?.length) {
    maxScore += 1;
    const mentorTags = new Set(mentorProfile.tags || []);
    const matched = callType.preferred_tags.filter((t) => mentorTags.has(t));
    if (matched.length > 0) {
      score += matched.length / callType.preferred_tags.length;
      reasons.push(`tagged ${matched.join(', ')}`);
    }
  }

  if (callType.match_on_domain) {
    maxScore += 1;
    if (
      userProfile.domain &&
      mentorProfile.domain &&
      userProfile.domain.trim().toLowerCase() === mentorProfile.domain.trim().toLowerCase()
    ) {
      score += 1;
      reasons.push(`same domain (${mentorProfile.domain})`);
    }
  }

  // "Good communication" tag on the mentor is a soft universal positive
  // signal (helps every call type a little, per real-world intuition, but
  // never dominates the primary rule above).
  if ((mentorProfile.tags || []).includes('Good communication')) {
    maxScore += 0.3;
    score += 0.3;
    reasons.push('good communication');
  }

  const normalized = maxScore > 0 ? score / maxScore : 0;
  return { score: normalized, reasons };
}

/** Optional Layer 3: Hugging Face free feature-extraction embeddings.
 *  Enabled automatically if HF_API_KEY is present in the environment.
 *  Falls back silently (returns null) on any failure so the recommendation
 *  endpoint never breaks due to a flaky external API — it just drops back
 *  to Layer 1 + 2. */
async function embedIfConfigured(text) {
  const apiKey = process.env.HF_API_KEY;
  if (!apiKey) return null;

  const model = process.env.HF_EMBEDDING_MODEL || 'sentence-transformers/all-MiniLM-L6-v2';
  try {
    const res = await fetch(`https://api-inference.huggingface.co/pipeline/feature-extraction/${model}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ inputs: text, options: { wait_for_model: true } }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    // Model returns [tokens][dims]; mean-pool to a single sentence vector.
    if (Array.isArray(data) && Array.isArray(data[0])) {
      const dims = data[0].length;
      const pooled = new Array(dims).fill(0);
      for (const tokenVec of data) {
        for (let i = 0; i < dims; i++) pooled[i] += tokenVec[i];
      }
      return pooled.map((v) => v / data.length);
    }
    return null;
  } catch {
    return null;
  }
}

function cosine(a, b) {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

/** Main entry point: rank all mentors for a given user + call type.
 *  Returns an array sorted best-first: { mentor, score, reasons }. */
export async function recommendMentors({ userId, callTypeId }) {
  const [userRes, callTypeRes, mentorsRes] = await Promise.all([
    query(
      `SELECT u.id, u.name, p.tags, p.description, p.domain
       FROM users u JOIN profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND u.role = 'user'`,
      [userId]
    ),
    query(`SELECT * FROM call_types WHERE id = $1`, [callTypeId]),
    query(
      `SELECT u.id, u.name, u.email, p.tags, p.description, p.domain
       FROM users u JOIN profiles p ON p.user_id = u.id
       WHERE u.role = 'mentor'`
    ),
  ]);

  const userProfile = userRes.rows[0];
  const callType = callTypeRes.rows[0];
  if (!userProfile) throw new Error('User not found or has no profile');
  if (!callType) throw new Error('Call type not found');

  // Try true embeddings for the user's description once, up front, so we
  // don't re-request it per mentor.
  const userEmbedding = await embedIfConfigured(userProfile.description);

  const ranked = [];
  for (const mentor of mentorsRes.rows) {
    const { score: rScore, reasons } = ruleScore({ callType, userProfile, mentorProfile: mentor });
    let tScore = textSimilarity(userProfile.description, mentor.description);

    // If real embeddings are available, blend them in (they're generally
    // better at catching paraphrased/synonym overlap than bag-of-words).
    if (userEmbedding) {
      const mentorEmbedding = await embedIfConfigured(mentor.description);
      if (mentorEmbedding) {
        const semantic = cosine(userEmbedding, mentorEmbedding);
        tScore = (tScore + semantic) / 2;
      }
    }

    if (tScore > 0.15) reasons.push('similar background/description');

    const finalScore = rScore * RULE_WEIGHT + tScore * TEXT_WEIGHT;
    ranked.push({
      mentor: { id: mentor.id, name: mentor.name, email: mentor.email, tags: mentor.tags, domain: mentor.domain },
      score: Math.round(finalScore * 1000) / 1000,
      reasons: reasons.length ? reasons : ['general availability match'],
    });
  }

  ranked.sort((a, b) => b.score - a.score);
  return { callType, ranked };
}
