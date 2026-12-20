/**
 * STAT CLASH — Career Progression, Win Streaks & Daily Gameday Bounties
 * Lightweight, 100% client-side localStorage retention loop.
 */

const PROFILE_KEY = 'stat_clash_profile_v1';
const BOUNTIES_KEY = 'stat_clash_bounties_v1';

export const CAREER_RANKS = [
  { name: 'Rookie', minPts: 0, icon: '🥉' },
  { name: 'Starter', minPts: 80, icon: '🥈' },
  { name: 'Sixth Man', minPts: 200, icon: '⚡' },
  { name: 'All-Star', minPts: 380, icon: '⭐' },
  { name: 'MVP', minPts: 620, icon: '🏅' },
  { name: 'Hall of Famer', minPts: 950, icon: '🏆' },
  { name: 'GOAT', minPts: 1400, icon: '👑' },
];

const BOUNTY_POOL = [
  { id: 'super_eff', title: 'Type Master', desc: 'Land 3 Super Effective hits', target: 3, rewardPts: 40, metric: 'superEffective' },
  { id: 'high_roller', title: 'High Roller', desc: 'Roll a ⚅ 6 or land a Critical Hit', target: 2, rewardPts: 35, metric: 'bigRolls' },
  { id: 'coach_boost', title: 'Master Coach', desc: 'Use Locker Room or Coach Boost 2×', target: 2, rewardPts: 40, metric: 'coachBoosts' },
  { id: 'trophy_hunt', title: 'Trophy Hunter', desc: 'Capture 6 Opponent Trophies', target: 6, rewardPts: 45, metric: 'trophies' },
  { id: 'big_win', title: 'Gameday Winner', desc: 'Win 1 Match (Solo or Friend)', target: 1, rewardPts: 50, metric: 'wins' },
  { id: 'card_scan', title: 'Collector’s Eye', desc: 'Scan 1 card into your Binder', target: 1, rewardPts: 50, metric: 'scans' },
];

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadProfile() {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p.wins === 'number') return p;
    }
  } catch {}
  return { wins: 0, losses: 0, currentStreak: 0, bestStreak: 0, totalKOs: 0, careerPts: 0 };
}

export function saveProfile(profile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {}
}

export function getRankInfo(careerPts) {
  let current = CAREER_RANKS[0];
  let next = CAREER_RANKS[1] || null;
  for (let i = 0; i < CAREER_RANKS.length; i++) {
    if (careerPts >= CAREER_RANKS[i].minPts) {
      current = CAREER_RANKS[i];
      next = CAREER_RANKS[i + 1] || null;
    }
  }
  const pct = next
    ? Math.min(100, Math.round(((careerPts - current.minPts) / Math.max(1, next.minPts - current.minPts)) * 100))
    : 100;
  return { current, next, pct };
}

export function loadDailyBounties() {
  const today = todayKey();
  try {
    const raw = localStorage.getItem(BOUNTIES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === today && Array.isArray(parsed.items)) {
        return parsed;
      }
    }
  } catch {}

  // Deterministic 3 daily bounties seeded by calendar date
  let seed = 0;
  for (let i = 0; i < today.length; i++) {
    seed = (seed * 31 + today.charCodeAt(i)) >>> 0;
  }
  const pool = [...BOUNTY_POOL];
  const picked = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = (seed + i * 7) % pool.length;
    const item = pool.splice(idx, 1)[0];
    picked.push({ ...item, progress: 0, claimed: false });
  }
  const fresh = { date: today, items: picked };
  saveDailyBounties(fresh);
  return fresh;
}

export function saveDailyBounties(data) {
  try {
    localStorage.setItem(BOUNTIES_KEY, JSON.stringify(data));
  } catch {}
}

/**
 * Increments any matching daily bounty counters and returns newly completed bounties.
 */
export function recordBountyProgress(metric, amount = 1) {
  if (!amount || amount <= 0) return [];
  const data = loadDailyBounties();
  const newlyCompleted = [];
  let changed = false;

  for (const item of data.items) {
    if (item.metric !== metric || item.claimed) continue;
    item.progress = Math.min(item.target, (item.progress || 0) + amount);
    changed = true;
    if (item.progress >= item.target && !item.claimed) {
      item.claimed = true;
      newlyCompleted.push(item);
    }
  }

  if (changed) saveDailyBounties(data);

  if (newlyCompleted.length > 0) {
    const profile = loadProfile();
    for (const b of newlyCompleted) {
      profile.careerPts += b.rewardPts;
    }
    saveProfile(profile);
  }
  return newlyCompleted;
}

/**
 * Records a finished match into the Career Profile and returns streak/rank deltas.
 */
export function recordMatchOutcome({ playerWon, trophiesCaptured }) {
  const profile = loadProfile();
  if (playerWon) {
    profile.wins += 1;
    profile.currentStreak += 1;
    if (profile.currentStreak > profile.bestStreak) {
      profile.bestStreak = profile.currentStreak;
    }
  } else {
    profile.losses += 1;
    profile.currentStreak = 0;
  }
  profile.totalKOs += trophiesCaptured;

  const streakBonusPts = playerWon && profile.currentStreak >= 3 ? 15 : 0;
  const ptsEarned = (playerWon ? 30 : 10) + trophiesCaptured * 5 + streakBonusPts;
  profile.careerPts += ptsEarned;
  saveProfile(profile);

  const completedWins = playerWon ? recordBountyProgress('wins', 1) : [];
  return {
    profile: loadProfile(),
    ptsEarned,
    streakBonusXp: playerWon && profile.currentStreak >= 3 ? 15 : 0,
    completedWins,
  };
}


// --- Career Rank Unlockable Stadium Playmats ---
const PLAYMAT_KEY = 'stat_clash_playmat_v1';

export const PLAYMAT_THEMES = [
  { id: 'obsidian', name: 'Obsidian Arena', icon: '🏟️', minPts: 0, rankName: 'Rookie' },
  { id: 'hardwood', name: 'Pro Hardwood', icon: '🏀', minPts: 80, rankName: 'Starter' },
  { id: 'turf', name: 'Gridiron Turf', icon: '🏈', minPts: 200, rankName: 'Sixth Man' },
  { id: 'ice', name: 'Frozen Rink', icon: '🏒', minPts: 380, rankName: 'All-Star' },
];

export function getSelectedPlaymat() {
  try {
    return localStorage.getItem(PLAYMAT_KEY) || 'obsidian';
  } catch {
    return 'obsidian';
  }
}

export function setSelectedPlaymat(themeId) {
  try {
    localStorage.setItem(PLAYMAT_KEY, themeId || 'obsidian');
  } catch {}
}
