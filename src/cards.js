/**
 * STAT CLASH — 20-Card Default Starter Deck, 20-Card Opponent Deck & Persistence
 */
import { translateStatsToCard } from './engine.js';

const STORAGE_KEY = 'stat_clash_roster_v3';
const DECKS_STORAGE_KEY = 'stat_clash_decks_v1';
const ACTIVE_DECK_KEY = 'stat_clash_active_deck_v1';

function makeCardArt({ number, accent, bg1, bg2, icon, initials, tag = 'STARTER DECK' }) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 220">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bg1}"/>
          <stop offset="100%" stop-color="${bg2}"/>
        </linearGradient>
      </defs>
      <rect width="180" height="220" rx="14" fill="url(#g)"/>
      <circle cx="150" cy="34" r="56" fill="${accent}" fill-opacity="0.18"/>
      <circle cx="28" cy="192" r="64" fill="${accent}" fill-opacity="0.14"/>
      <text x="16" y="34" font-family="system-ui,sans-serif" font-size="22" font-weight="900" fill="${accent}">#${number}</text>
      <text x="164" y="34" text-anchor="end" font-size="22">${icon}</text>
      <circle cx="90" cy="108" r="46" fill="#0f172a" stroke="${accent}" stroke-width="4"/>
      <text x="90" y="122" text-anchor="middle" font-family="system-ui,sans-serif" font-size="34" font-weight="900" fill="#f8fafc">${initials}</text>
      <rect x="18" y="176" width="144" height="24" rx="12" fill="${accent}" fill-opacity="0.22"/>
      <text x="90" y="193" text-anchor="middle" font-family="system-ui,sans-serif" font-size="11" font-weight="800" fill="#f8fafc" letter-spacing="1.4">${tag}</text>
    </svg>
  `.trim();
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildDeckCard(spec, tag = 'STARTER DECK') {
  const palettes = {
    basketball: { accent: '#f97316', bg1: '#431407', bg2: '#0f172a', icon: '🏀' },
    football: { accent: '#22c55e', bg1: '#052e16', bg2: '#0f172a', icon: '🏈' },
    baseball: { accent: '#ef4444', bg1: '#450a0a', bg2: '#0f172a', icon: '⚾' },
    hockey: { accent: '#38bdf8', bg1: '#082f49', bg2: '#0f172a', icon: '🏒' },
  };
  const p = palettes[spec.sport];
  const initials = spec.name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return translateStatsToCard({
    ...spec,
    imageUrl: makeCardArt({
      number: spec.num,
      accent: p.accent,
      bg1: spec.bg1 || p.bg1,
      bg2: p.bg2,
      icon: p.icon,
      initials,
      tag,
    }),
  });
}

export function createCoachTradingCard({ id, name, sport = 'basketball', team = 'Head Coach', year = '2024', imageUrl = null }) {
  const initials = (name || 'HC')
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return {
    id: id || `coach_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    cardType: 'coach',
    name: name || 'Head Coach',
    sport,
    team,
    position: 'COACH',
    year,
    rarity: 'Coach Assist',
    ovr: 99,
    level: 1,
    xp: 0,
    stats: { maxHp: 0, atk: 0, def: 0, spd: 0 },
    moves: [],
    benchPassive: { name: '2× Coaching Assist', desc: 'Instant +50% Attack & +2 Energy when drawn!' },
    imageUrl:
      imageUrl ||
      makeCardArt({
        number: 'HC',
        accent: '#facc15',
        bg1: '#422006',
        bg2: '#0f172a',
        icon: '📋',
        initials,
        tag: 'COACH CARD',
      }),
  };
}

/**
 * Default Starter Coach Trading Cards (mixed into your 20-card deck pool!).
 */
export const DEFAULT_COACH_CARDS = [
  createCoachTradingCard({ id: 'starter_coach_1', name: 'Coach Marcus Bell', sport: 'basketball', team: 'Championship Staff', year: '2024' }),
  createCoachTradingCard({ id: 'starter_coach_2', name: 'Coach Dana Vance', sport: 'football', team: 'Hall of Fame Staff', year: '2024' }),
];

/**
 * Full 20-Card Default Player Starter Deck (5 per sport).
 */
export const DEFAULT_STARTER_DECK = [
  // Basketball (5)
  buildDeckCard({ id: 'starter_b1', num: '07', name: 'Marcus Vance', sport: 'basketball', team: 'Metro Flyers', position: 'PG', year: '2024', rawStats: { ppg: 28.4, rpg: 6.2, apg: 9.1, def: 2.3 } }),
  buildDeckCard({ id: 'starter_b2', num: '33', name: 'Elena Cruz', sport: 'basketball', team: 'Solar Storm', position: 'PF', year: '2024', rawStats: { ppg: 24.1, rpg: 12.4, apg: 4.2, def: 3.4 } }),
  buildDeckCard({ id: 'starter_b3', num: '11', name: 'Trey Holloway', sport: 'basketball', team: 'Bay Hawks', position: 'SG', year: '2023', rawStats: { ppg: 29.8, rpg: 4.5, apg: 5.1, def: 1.9 } }),
  buildDeckCard({ id: 'starter_b4', num: '44', name: 'Andre Okonkwo', sport: 'basketball', team: 'Crown City', position: 'C', year: '2024', rawStats: { ppg: 21.5, rpg: 13.8, apg: 3.4, def: 4.1 } }),
  buildDeckCard({ id: 'starter_b5', num: '02', name: 'Maya Lin', sport: 'basketball', team: 'Neon Sparks', position: 'PG', year: '2024', rawStats: { ppg: 22.7, rpg: 5.4, apg: 10.6, def: 2.8 } }),
  // Football (5)
  buildDeckCard({ id: 'starter_f1', num: '12', name: 'Darius Cole', sport: 'football', team: 'Iron City', position: 'QB', year: '2024', rawStats: { yds: 4480, td: 36, tkl: 45, ypc: 102 } }),
  buildDeckCard({ id: 'starter_f2', num: '55', name: 'Jalen Mercer', sport: 'football', team: 'Steel Ridge', position: 'LB', year: '2024', rawStats: { yds: 950, td: 12, tkl: 132, ypc: 92 } }),
  buildDeckCard({ id: 'starter_f3', num: '88', name: 'Caleb Knight', sport: 'football', team: 'Red Canyon', position: 'WR', year: '2023', rawStats: { yds: 1720, td: 15, tkl: 35, ypc: 96 } }),
  buildDeckCard({ id: 'starter_f4', num: '28', name: 'Malik Boone', sport: 'football', team: 'River Kings', position: 'RB', year: '2024', rawStats: { yds: 1940, td: 21, tkl: 50, ypc: 89 } }),
  buildDeckCard({ id: 'starter_f5', num: '97', name: 'Brock Vance', sport: 'football', team: 'Summit Pack', position: 'DE', year: '2024', rawStats: { yds: 600, td: 6, tkl: 138, ypc: 94 } }),
  // Baseball (5)
  buildDeckCard({ id: 'starter_bb1', num: '24', name: 'Mateo Rivera', sport: 'baseball', team: 'Harbor Sox', position: 'OF', year: '2024', rawStats: { avg: 0.318, hr: 41, rbi: 114, sb: 28 } }),
  buildDeckCard({ id: 'starter_bb2', num: '05', name: 'Hana Takahashi', sport: 'baseball', team: 'Pacific Wave', position: 'SS', year: '2024', rawStats: { avg: 0.334, hr: 26, rbi: 94, sb: 48 } }),
  buildDeckCard({ id: 'starter_bb3', num: '42', name: 'Carlos Vega', sport: 'baseball', team: 'Sun Devils', position: '1B', year: '2023', rawStats: { avg: 0.296, hr: 49, rbi: 128, sb: 9 } }),
  buildDeckCard({ id: 'starter_bb4', num: '17', name: 'Nolan Harper', sport: 'baseball', team: 'Capitol Nine', position: 'CF', year: '2024', rawStats: { avg: 0.311, hr: 34, rbi: 102, sb: 37 } }),
  buildDeckCard({ id: 'starter_bb5', num: '09', name: 'Dante Rossi', sport: 'baseball', team: 'Lakeside', position: '3B', year: '2024', rawStats: { avg: 0.305, hr: 31, rbi: 109, sb: 18 } }),
  // Hockey (5)
  buildDeckCard({ id: 'starter_h1', num: '91', name: 'Viktor Lind', sport: 'hockey', team: 'North Stars', position: 'C', year: '2024', rawStats: { goals: 47, assists: 62, hits: 115, toi: 22.4 } }),
  buildDeckCard({ id: 'starter_h2', num: '04', name: 'Liam O’Connor', sport: 'hockey', team: 'Glacier Kings', position: 'D', year: '2024', rawStats: { goals: 22, assists: 58, hits: 225, toi: 24.8 } }),
  buildDeckCard({ id: 'starter_h3', num: '19', name: 'Sasha Novak', sport: 'hockey', team: 'Ice Breakers', position: 'RW', year: '2023', rawStats: { goals: 54, assists: 49, hits: 98, toi: 21.2 } }),
  buildDeckCard({ id: 'starter_h4', num: '77', name: 'Benoit Roy', sport: 'hockey', team: 'Metro Blades', position: 'LW', year: '2024', rawStats: { goals: 38, assists: 66, hits: 148, toi: 22.0 } }),
  buildDeckCard({ id: 'starter_h5', num: '29', name: 'Mikko Salo', sport: 'hockey', team: 'Tundra Wolves', position: 'C', year: '2024', rawStats: { goals: 43, assists: 55, hits: 172, toi: 23.1 } }),
];

/**
 * Full 20-Card Opponent CPU Deck (5 per sport).
 */
export const OPPONENT_DECK = [
  // Hockey (5)
  buildDeckCard({ id: 'opp_h1', num: '19', name: 'Soren Berg', sport: 'hockey', team: 'Frostbite', position: 'LW', year: '2023', bg1: '#1e1b4b', rawStats: { goals: 42, assists: 54, hits: 165, toi: 21.8 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_h2', num: '88', name: 'Ilya Volkov', sport: 'hockey', team: 'Iron Ice', position: 'C', year: '2024', bg1: '#1e1b4b', rawStats: { goals: 51, assists: 59, hits: 120, toi: 22.6 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_h3', num: '03', name: 'Gavin Frost', sport: 'hockey', team: 'Blizzard', position: 'D', year: '2024', bg1: '#1e1b4b', rawStats: { goals: 19, assists: 52, hits: 230, toi: 24.5 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_h4', num: '21', name: 'Henrik Holm', sport: 'hockey', team: 'Fjord FC', position: 'RW', year: '2023', bg1: '#1e1b4b', rawStats: { goals: 39, assists: 48, hits: 140, toi: 20.9 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_h5', num: '64', name: 'Cole Mercer', sport: 'hockey', team: 'Avalanche', position: 'C', year: '2024', bg1: '#1e1b4b', rawStats: { goals: 36, assists: 61, hits: 155, toi: 21.7 } }, 'RIVAL DECK'),
  // Basketball (5)
  buildDeckCard({ id: 'opp_b1', num: '23', name: 'Devon Brooks', sport: 'basketball', team: 'Apex Kings', position: 'SF', year: '2024', bg1: '#3b0764', rawStats: { ppg: 26.8, rpg: 8.9, apg: 5.4, def: 2.6 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_b2', num: '00', name: 'Zane Sterling', sport: 'basketball', team: 'Night Owls', position: 'PG', year: '2024', bg1: '#3b0764', rawStats: { ppg: 25.4, rpg: 5.1, apg: 9.8, def: 2.1 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_b3', num: '34', name: 'Kofi Mensah', sport: 'basketball', team: 'Titan Hoops', position: 'C', year: '2023', bg1: '#3b0764', rawStats: { ppg: 23.0, rpg: 13.5, apg: 3.1, def: 3.9 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_b4', num: '15', name: 'Luka Petrov', sport: 'basketball', team: 'Crown Court', position: 'SG', year: '2024', bg1: '#3b0764', rawStats: { ppg: 29.1, rpg: 6.4, apg: 7.2, def: 1.8 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_b5', num: '08', name: 'Jada Monroe', sport: 'basketball', team: 'Eclipse', position: 'PF', year: '2024', bg1: '#3b0764', rawStats: { ppg: 22.9, rpg: 10.8, apg: 4.5, def: 3.1 } }, 'RIVAL DECK'),
  // Football (5)
  buildDeckCard({ id: 'opp_f1', num: '99', name: 'Tyson Ward', sport: 'football', team: 'Titan Forge', position: 'LB', year: '2022', bg1: '#1e293b', rawStats: { yds: 1200, td: 18, tkl: 128, ypc: 88 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_f2', num: '01', name: 'Kyler Vance', sport: 'football', team: 'Desert Storm', position: 'QB', year: '2024', bg1: '#1e293b', rawStats: { yds: 4320, td: 34, tkl: 40, ypc: 99 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_f3', num: '81', name: 'Devin Cross', sport: 'football', team: 'Blackhawks', position: 'WR', year: '2024', bg1: '#1e293b', rawStats: { yds: 1650, td: 14, tkl: 32, ypc: 95 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_f4', num: '22', name: 'Rayshawn Bell', sport: 'football', team: 'Harbor Bulls', position: 'RB', year: '2023', bg1: '#1e293b', rawStats: { yds: 1810, td: 19, tkl: 48, ypc: 90 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_f5', num: '54', name: 'Hector Cruz', sport: 'football', team: 'Mesa Guard', position: 'DE', year: '2024', bg1: '#1e293b', rawStats: { yds: 700, td: 8, tkl: 135, ypc: 91 } }, 'RIVAL DECK'),
  // Baseball (5)
  buildDeckCard({ id: 'opp_bb1', num: '51', name: 'Kenji Sato', sport: 'baseball', team: 'Bay Aces', position: 'SS', year: '2024', bg1: '#312e81', rawStats: { avg: 0.326, hr: 32, rbi: 98, sb: 44 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_bb2', num: '35', name: 'Miguel Ortiz', sport: 'baseball', team: 'Sol Giants', position: '1B', year: '2024', bg1: '#312e81', rawStats: { avg: 0.299, hr: 47, rbi: 124, sb: 7 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_bb3', num: '14', name: 'Bryce Callahan', sport: 'baseball', team: 'River Nine', position: 'OF', year: '2023', bg1: '#312e81', rawStats: { avg: 0.312, hr: 38, rbi: 111, sb: 24 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_bb4', num: '06', name: 'Riku Tanaka', sport: 'baseball', team: 'Tokyo Stars', position: 'CF', year: '2024', bg1: '#312e81', rawStats: { avg: 0.321, hr: 28, rbi: 92, sb: 50 } }, 'RIVAL DECK'),
  buildDeckCard({ id: 'opp_bb5', num: '27', name: 'Luis Morales', sport: 'baseball', team: 'Port City', position: '3B', year: '2024', bg1: '#312e81', rawStats: { avg: 0.304, hr: 35, rbi: 106, sb: 15 } }, 'RIVAL DECK'),
];

export const DEFAULT_LINEUP_PRESETS = [
  {
    id: 'balanced',
    label: '⚡ All-Sports Balanced',
    cardIds: ['starter_b1', 'starter_f1', 'starter_bb1', 'starter_h1'],
  },
  {
    id: 'speed_crit',
    label: '🔥 Tempo & Crit Rush',
    cardIds: ['starter_b1', 'starter_bb2', 'starter_h1', 'starter_b5'],
  },
  {
    id: 'iron_wall',
    label: '🛡️ Heavy Defense Wall',
    cardIds: ['starter_f2', 'starter_b2', 'starter_h2', 'starter_f5'],
  },
];

export const SAMPLE_SCAN_PRESETS = [
  {
    label: '🏀 1996 Hoops Legend',
    name: 'Jordan-Era Guard',
    sport: 'basketball',
    team: 'Chicago Bulls',
    position: 'SG',
    year: '1996',
    statLine: '30.4 PPG, 6.6 RPG, 4.3 APG, 2.7 STL+BLK',
  },
  {
    label: '🏈 All-Pro Receiver',
    name: 'Justin Jet',
    sport: 'football',
    team: 'Twin Cities',
    position: 'WR',
    year: '2023',
    statLine: '1809 YDS, 14 TD, 68 TKL, 96 EFF',
  },
  {
    label: '⚾ Slugger MVP',
    name: 'Shohei Two-Way',
    sport: 'baseball',
    team: 'LA Dodgers',
    position: 'DH',
    year: '2024',
    statLine: '.310 AVG, 54 HR, 130 RBI, 59 SB',
  },
  {
    label: '🏒 Ice Captain',
    name: 'Connor Speed',
    sport: 'hockey',
    team: 'Edmonton',
    position: 'C',
    year: '2023',
    statLine: '64 G, 89 A, 95 HIT, 22.1 TOI',
  },
];

export function loadRoster() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = [...DEFAULT_STARTER_DECK, ...DEFAULT_COACH_CARDS];
      saveRoster(initial);
      return initial;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length < 4) {
      const initial = [...DEFAULT_STARTER_DECK, ...DEFAULT_COACH_CARDS];
      saveRoster(initial);
      return initial;
    }
    // Ensure default coach cards are available in existing rosters
    const hasCoach = parsed.some((c) => c.cardType === 'coach');
    if (!hasCoach) {
      const merged = [...parsed, ...DEFAULT_COACH_CARDS];
      saveRoster(merged);
      return merged;
    }
    return parsed;
  } catch {
    return [...DEFAULT_STARTER_DECK, ...DEFAULT_COACH_CARDS];
  }
}

export function saveRoster(cards) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
  } catch {
    // Ignore storage quota errors
  }
}

export const DEFAULT_STARTER_IDS = new Set([
  ...DEFAULT_STARTER_DECK.map((c) => c.id),
  ...DEFAULT_COACH_CARDS.map((c) => c.id),
]);

export function addCardToRoster(card) {
  const roster = loadRoster();
  roster.unshift(card);
  saveRoster(roster);
  return roster;
}

export function deleteCardFromRoster(cardId) {
  const roster = loadRoster().filter((c) => c.id !== cardId);
  saveRoster(roster);
  return roster;
}

export function ensureStarterDeckInRoster() {
  const roster = loadRoster();
  const existingIds = new Set(roster.map((c) => c.id));
  const missing = DEFAULT_STARTER_DECK.filter((c) => !existingIds.has(c.id));
  const merged = [...roster, ...missing];
  saveRoster(merged);
  return merged;
}

export function awardXpToCards(cardIds, xpAmount) {
  const roster = loadRoster();
  const summary = [];
  const updated = roster.map((card) => {
    if (!cardIds.includes(card.id) || card.cardType === 'coach') return card;
    const oldXp = card.xp || 0;
    const oldLevel = card.level || 1;
    const oldOvr = card.ovr || 70;
    const newXp = oldXp + xpAmount;
    const newLevel = 1 + Math.floor(newXp / 100);
    let nextCard;
    if (card.rawStats && Object.keys(card.rawStats).length > 0) {
      nextCard = translateStatsToCard({
        ...card,
        xp: newXp,
        level: newLevel,
      });
    } else {
      // Imported cards without rawStats scale cleanly without resetting stats
      const scale = newLevel > oldLevel ? Math.pow(1.03, newLevel - oldLevel) : 1;
      nextCard = {
        ...card,
        xp: newXp,
        level: newLevel,
        stats: {
          maxHp: Math.round((card.stats?.maxHp || 110) * scale),
          atk: Math.round((card.stats?.atk || 30) * scale),
          def: Math.round((card.stats?.def || 20) * scale),
          spd: Math.round((card.stats?.spd || 25) * scale),
        },
      };
    }
    nextCard.verified = card.verified;
    nextCard.verificationSource = card.verificationSource || null;
    nextCard.scanHash = card.scanHash;
    summary.push({
      id: card.id,
      name: card.name,
      sport: card.sport,
      imageUrl: card.imageUrl,
      oldXp,
      newXp,
      oldLevel,
      newLevel,
      oldOvr,
      newOvr: nextCard.ovr,
      leveledUp: newLevel > oldLevel,
    });
    return nextCard;
  });
  saveRoster(updated);
  return { roster: updated, summary };
}

/**
 * Exports the full binder (including embedded scanned card images, stats, XP, and verification hashes)
 * as a single portable JSON backup file.
 */
export function exportBinderFile(cards) {
  const payload = {
    app: 'STAT CLASH',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    cardCount: cards.length,
    cards,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const dateTag = new Date().toISOString().slice(0, 10);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stat-clash-binder-${dateTag}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Merges sanitized imported cards into the current binder without duplicating existing IDs.
 */
export function mergeImportedCards(importedCards) {
  const existing = loadRoster();
  const existingIds = new Set(existing.map((c) => c.id));
  const added = [];
  for (const card of importedCards) {
    if (!card || !card.id) continue;
    if (!existingIds.has(card.id)) {
      existingIds.add(card.id);
      added.push(card);
    }
  }
  const merged = [...added, ...existing];
  saveRoster(merged);
  return { merged, addedCount: added.length };
}

/**
 * Custom 20-Card Deck Persistence
 */
export function loadCustomDecks() {
  try {
    const raw = localStorage.getItem(DECKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomDecks(decks) {
  try {
    localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(decks));
  } catch {}
}

export function upsertCustomDeck(deck) {
  const decks = loadCustomDecks();
  const idx = decks.findIndex((d) => d.id === deck.id);
  if (idx >= 0) decks[idx] = deck;
  else decks.unshift(deck);
  saveCustomDecks(decks);
  return decks;
}

export function deleteCustomDeck(deckId) {
  const decks = loadCustomDecks().filter((d) => d.id !== deckId);
  saveCustomDecks(decks);
  if (getActiveDeckId() === deckId) {
    setActiveDeckId('random');
  }
  return decks;
}

export function getActiveDeckId() {
  try {
    return localStorage.getItem(ACTIVE_DECK_KEY) || 'random';
  } catch {
    return 'random';
  }
}

export function setActiveDeckId(deckId) {
  try {
    localStorage.setItem(ACTIVE_DECK_KEY, deckId || 'random');
  } catch {}
}

/**
 * Exports a single custom 20-card deck as a portable JSON file that includes
 * every card's full stats, moves, verification hash, AND embedded scanned images.
 */
export function exportCustomDeckFile(deck, roster) {
  const cards = (deck.cardIds || [])
    .map((id) => roster.find((c) => c.id === id))
    .filter(Boolean);

  const payload = {
    app: 'STAT CLASH',
    type: 'custom_deck',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    deckName: deck.name || 'Custom 20-Card Deck',
    cardCount: cards.length,
    cards,
  };

  const safeSlug = (deck.name || 'deck')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32) || 'custom';

  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stat-clash-deck-${safeSlug}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
