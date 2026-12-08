// Owner: Yuvraj
// Explainable duplicate scoring: category + GPS distance (or location text) + shared words.
// Returns a score 0–1 and a human-readable reasons array.

const STOP = new Set(['the','a','an','and','or','of','in','on','at','near','to','from','is','was','there','some']);
const WINDOW_MINUTES = 60;
export const DUPLICATE_THRESHOLD = 0.5;

const words = (text) =>
  new Set(String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w)));

function overlap(a, b) {
  const A = words(a), B = words(b);
  const shared = [...A].filter(w => B.has(w));
  const union = A.size + B.size - shared.length;
  return { ratio: union ? shared.length / union : 0, shared };
}

export function metersBetween(p, q) {
  const rad = d => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(q.lat - p.lat) / 2) ** 2 +
    Math.cos(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.sin(rad(q.lon - p.lon) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/**
 * Score two incidents for duplication.
 * @returns {{ score: number, reasons: string[] }}
 */
export function duplicateScore(a, b) {
  const minutes = Math.abs(new Date(a.createdAt) - new Date(b.createdAt)) / 60000;
  if (!(minutes <= WINDOW_MINUTES)) return { score: 0, reasons: [] };

  let score = 0;
  const reasons = [];

  if (a.category === b.category) {
    score += 0.3;
    reasons.push(`same category (${a.category})`);
  }

  if (a.geo && b.geo) {
    const m = Math.round(metersBetween(a.geo, b.geo));
    if (m < 150)      { score += 0.4; reasons.push(`${m} m apart`); }
    else if (m < 500) { score += 0.2; reasons.push(`${m} m apart`); }
  } else {
    const loc = overlap(a.location, b.location);
    if (loc.ratio > 0) {
      score += 0.4 * loc.ratio;
      reasons.push(`similar location (${Math.round(loc.ratio * 100)}%)`);
    }
  }

  const text = overlap(`${a.title} ${a.description}`, `${b.title} ${b.description}`);
  if (text.shared.length) {
    score += 0.3 * text.ratio;
    reasons.push(`shared words: ${text.shared.slice(0, 4).join(', ')}`);
  }

  return { score: Math.round(score * 100) / 100, reasons };
}

/**
 * Find all existing incidents that are probable duplicates of candidate.
 * Excludes resolved incidents and the candidate itself.
 * @returns {Array<{ id, score, reasons }>}
 */
export function findDuplicates(candidate, existing) {
  return existing
    .filter(e => e.incidentId !== candidate.incidentId && e.status !== 'Resolved')
    .map(e => ({ id: e.incidentId, ...duplicateScore(candidate, e) }))
    .filter(r => r.score >= DUPLICATE_THRESHOLD)
    .sort((a, b) => b.score - a.score);
}
