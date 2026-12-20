// =============================================================================
// STAT CLASH — Third-Party Digital Card Vault Sync Engine (Zero-Backend Ready)
// Supports:
//  1. Universal CSV & JSON Vault File Import (CollX, PSA, Arena Club, Courtyard, Alt, eBay)
//  2. Plug-and-Play Partner API / JSON Endpoint Sync (ready for OAuth/Partner keys)
//  3. Built-in Live Partner Demo Vaults for pitching collectors & hobby platforms
// =============================================================================
import { translateStatsToCard } from './engine.js';
import { searchCareerPlayers } from './playerDb.js';

export const VAULT_PROVIDERS = [
  {
    id: 'arenaclub',
    name: 'Arena Club',
    icon: '🏟️',
    badge: 'Slab Vault',
    desc: 'Import graded slabs via CSV/JSON export or Partner API endpoint.',
  },
  {
    id: 'courtyard',
    name: 'Courtyard.io',
    icon: '💎',
    badge: 'Digital Pack Vault',
    desc: 'Sync vaulted graded cards from digital pack rips into playable fighters.',
  },
  {
    id: 'collx',
    name: 'CollX / Ludex',
    icon: '📱',
    badge: 'Collection Export',
    desc: 'Drop in your CollX or Ludex CSV collection export to auto-match career stats.',
  },
  {
    id: 'fanatics',
    name: 'Fanatics / Topps',
    icon: '🏆',
    badge: 'Collect Vault',
    desc: 'Ready for Fanatics Collect / Topps Digital vault JSON & partner OAuth hooks.',
  },
  {
    id: 'psa',
    name: 'PSA / Collectors',
    icon: '🛡️',
    badge: 'Cert & Registry',
    desc: 'Import PSA Set Registry CSV exports with Grade & Cert # preserved on slabs.',
  },
];

// Live Demo Vault Payload for instant pitch demos (uses factual career averages + safe SVG art)
export const DEMO_VAULT_SLABS = [
  {
    player: 'Michael Jordan',
    sport: 'basketball',
    year: '1986',
    team: 'Chicago Bulls',
    grade: 'PSA 10',
    cert: 'AC-860023',
    provider: 'Arena Club Vault',
  },
  {
    player: 'Patrick Mahomes',
    sport: 'football',
    year: '2017',
    team: 'Kansas City Chiefs',
    grade: 'BGS 9.5',
    cert: 'CY-170015',
    provider: 'Courtyard Vault',
  },
  {
    player: 'Shohei Ohtani',
    sport: 'baseball',
    year: '2018',
    team: 'Los Angeles Dodgers',
    grade: 'PSA 10',
    cert: 'FC-180017',
    provider: 'Fanatics Vault',
  },
  {
    player: 'Wayne Gretzky',
    sport: 'hockey',
    year: '1979',
    team: 'Edmonton Oilers',
    grade: 'SGC 9.5',
    cert: 'PS-790099',
    provider: 'PSA Vault',
  },
];

function sanitizeImageUrl(url) {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (/^https:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return trimmed;
  return null;
}

function normalizeSportHint(raw) {
  const s = String(raw || '').toLowerCase();
  if (/basket|nba|wnba|hoop/.test(s)) return 'basketball';
  if (/foot|nfl|gridiron/.test(s)) return 'football';
  if (/base|mlb|diamond/.test(s)) return 'baseball';
  if (/hock|nhl|ice/.test(s)) return 'hockey';
  return 'all';
}

/**
 * Parses a standard RFC-4180 CSV string (handling quoted fields & commas) into row objects.
 */
export function parseVaultCsv(csvText) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const splitRow = (line) => {
    const cells = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitRow(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] || '';
    });
    rows.push(obj);
  }
  return rows;
}

/**
 * Normalizes a single third-party vault record (from CSV, JSON, or Partner API)
 * into a playable, verified STAT CLASH card matched to official Career Averages.
 */
export function normalizeVaultRecord(raw, providerName = 'External Vault') {
  if (!raw || typeof raw !== 'object') return null;

  const playerName = String(
    raw.player ||
      raw.playername ||
      raw.name ||
      raw.athlete ||
      raw.subject ||
      raw.title ||
      ''
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);

  if (!playerName) return null;

  const sportHint = normalizeSportHint(raw.sport || raw.category || raw.league || '');
  const matches = searchCareerPlayers(playerName, sportHint, 1);
  const careerMatch = matches[0] || null;

  const sport = careerMatch
    ? careerMatch.sport
    : sportHint !== 'all'
    ? sportHint
    : 'basketball';

  const year = String(raw.year || raw.season || careerMatch?.era || '2024').slice(0, 12);
  const team = String(raw.team || careerMatch?.team || providerName).slice(0, 32);
  const position = String(raw.position || raw.pos || careerMatch?.position || 'STAR').slice(0, 10);
  const grade = String(raw.grade || raw.slabgrade || raw.condition || '').trim().slice(0, 18);
  const cert = String(raw.cert || raw.certnumber || raw.serial || raw.tokenid || '').trim().slice(0, 24);
  const imageUrl = sanitizeImageUrl(raw.imageUrl || raw.image || raw.imageurl || raw.frontimage || raw.img);

  // Pull official Career Averages if matched, else clean baseline stats
  const rawStats = careerMatch
    ? { ...careerMatch.rawStats }
    : sport === 'basketball'
    ? { ppg: 18.5, rpg: 5.5, apg: 4.5, def: 1.6 }
    : sport === 'football'
    ? { yds: 2400, td: 18, tkl: 45, ypc: 88 }
    : sport === 'baseball'
    ? { avg: 0.278, hr: 24, rbi: 84, sb: 12 }
    : { goals: 26, assists: 38, hits: 110, toi: 19.2 };

  const card = translateStatsToCard({
    id: `vault_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: careerMatch ? careerMatch.name : playerName,
    sport,
    team,
    position,
    year,
    rawStats,
    imageUrl,
  });

  card.verified = Boolean(careerMatch);
  card.verificationSource = careerMatch ? 'vault_career' : 'vault_import';
  card.vaultProvider = String(raw.provider || providerName).slice(0, 28);
  card.vaultGrade = grade || null;
  card.vaultCert = cert || null;
  return card;
}

/**
 * Parses either a JSON or CSV vault file into playable STAT CLASH cards.
 */
export function parseVaultFileContent(text, providerName = 'External Vault') {
  const trimmed = String(text || '').trim();
  if (!trimmed) return [];

  let records = [];
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    records = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.cards)
      ? parsed.cards
      : Array.isArray(parsed.slabs)
      ? parsed.slabs
      : Array.isArray(parsed.items)
      ? parsed.items
      : [];
  } else {
    records = parseVaultCsv(trimmed);
  }

  return records
    .slice(0, 100) // Cap single sync batch at 100 cards for mobile performance
    .map((r) => normalizeVaultRecord(r, providerName))
    .filter(Boolean);
}

/**
 * Fetches cards from a Partner Vault HTTPS JSON API endpoint (with optional Bearer token).
 */
export async function fetchPartnerVaultEndpoint(endpointUrl, apiToken = '', providerName = 'Partner Vault') {
  const cleanUrl = String(endpointUrl || '').trim();
  if (!/^https:\/\/[^\s]+$/i.test(cleanUrl)) {
    throw new Error('Partner Vault URL must be a valid HTTPS endpoint.');
  }
  const headers = { Accept: 'application/json' };
  if (apiToken && apiToken.trim()) {
    headers.Authorization = `Bearer ${apiToken.trim()}`;
  }
  const res = await fetch(cleanUrl, { method: 'GET', headers });
  if (!res.ok) {
    throw new Error(`Vault endpoint returned HTTP ${res.status}.`);
  }
  const text = await res.text();
  return parseVaultFileContent(text, providerName);
}
