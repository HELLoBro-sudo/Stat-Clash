/**
 * STAT CLASH — Multi-Sport Stat Translation & Combat Engine
 * Converts real-world sports trading card stats into normalized Pokémon-style
 * battle stats, sport type advantages, moves, and bench passives.
 */

export const SPORTS = {
  basketball: {
    id: 'basketball',
    name: 'Basketball',
    typeLabel: 'Court / Tempo',
    icon: '🏀',
    color: '#f97316',
    strongAgainst: 'baseball',
    weakAgainst: 'hockey',
    benchPassive: { name: 'Fast Break Aura', desc: '+8% Active Attack & +5 Speed', stat: 'atk', bonus: 0.08, spdBonus: 5 },
    statFields: [
      { key: 'ppg', label: 'PPG', full: 'Points / Game', min: 4, max: 34, placeholder: '27.4' },
      { key: 'rpg', label: 'RPG', full: 'Rebounds / Game', min: 1, max: 15, placeholder: '7.5' },
      { key: 'apg', label: 'APG', full: 'Assists / Game', min: 0.5, max: 11, placeholder: '6.8' },
      { key: 'def', label: 'STL+BLK', full: 'Steals + Blocks', min: 0.3, max: 4.5, placeholder: '2.1' },
    ],
    moves: {
      basic: ['Fadeaway Jumper', 'Step-Back Three', 'Eurostep Drive', 'Floater'],
      signature: ['Buzzer Beater', 'Poster Dunk', 'Ankle Breaker Combo', 'Triple-Double Surge'],
    },
  },
  football: {
    id: 'football',
    name: 'Football',
    typeLabel: 'Gridiron / Power',
    icon: '🏈',
    color: '#22c55e',
    strongAgainst: 'hockey',
    weakAgainst: 'baseball',
    benchPassive: { name: 'Goal-Line Wall', desc: '+10% Active Defense', stat: 'def', bonus: 0.10 },
    statFields: [
      { key: 'yds', label: 'YDS', full: 'Season Yards', min: 200, max: 5000, placeholder: '4250' },
      { key: 'td', label: 'TD', full: 'Touchdowns', min: 1, max: 45, placeholder: '34' },
      { key: 'tkl', label: 'TKL/SCK', full: 'Tackles or Rating/10', min: 5, max: 140, placeholder: '65' },
      { key: 'ypc', label: 'EFF', full: 'Yards/Play or QBR', min: 3, max: 110, placeholder: '98' },
    ],
    moves: {
      basic: ['Power Sweep', 'Slant Route', 'Blitz Tackle', 'Stiff Arm'],
      signature: ['Hail Mary Bomb', 'Pick-Six Counter', 'Truck Stick Smash', 'Red Zone Drive'],
    },
  },
  baseball: {
    id: 'baseball',
    name: 'Baseball',
    typeLabel: 'Diamond / Precision',
    icon: '⚾',
    color: '#ef4444',
    strongAgainst: 'football',
    weakAgainst: 'basketball',
    benchPassive: { name: 'Clutch Dugout', desc: '+12% Critical Hit Chance', stat: 'crit', bonus: 0.12 },
    statFields: [
      { key: 'avg', label: 'AVG', full: 'Batting Avg (e.g. .312)', min: 0.180, max: 0.360, placeholder: '0.312' },
      { key: 'hr', label: 'HR', full: 'Home Runs', min: 0, max: 55, placeholder: '38' },
      { key: 'rbi', label: 'RBI', full: 'Runs Batted In', min: 10, max: 135, placeholder: '108' },
      { key: 'sb', label: 'SB', full: 'Stolen Bases', min: 0, max: 55, placeholder: '22' },
    ],
    moves: {
      basic: ['Line Drive', 'Fastball Heat', 'Slider Paint', 'Gap Double'],
      signature: ['Grand Slam', 'Walk-Off Blast', 'No-Hitter Lock', 'Cycle Barrage'],
    },
  },
  hockey: {
    id: 'hockey',
    name: 'Hockey',
    typeLabel: 'Ice / Aggro',
    icon: '🏒',
    color: '#38bdf8',
    strongAgainst: 'basketball',
    weakAgainst: 'football',
    benchPassive: { name: 'Power Play Line', desc: '+10% Bonus Crit Damage', stat: 'aggro', bonus: 0.10 },
    statFields: [
      { key: 'goals', label: 'G', full: 'Goals', min: 2, max: 60, placeholder: '44' },
      { key: 'assists', label: 'A', full: 'Assists', min: 5, max: 85, placeholder: '58' },
      { key: 'hits', label: 'HIT+BLK', full: 'Hits + Blocks', min: 15, max: 260, placeholder: '120' },
      { key: 'toi', label: 'TOI', full: 'Avg Ice Time (min)', min: 10, max: 26, placeholder: '21.5' },
    ],
    moves: {
      basic: ['Wrist Shot', 'Open-Ice Check', 'Breakaway Deke', 'One-Timer'],
      signature: ['Hat Trick Fury', 'Slap Shot Cannon', 'Overtime Snipe', 'Enforcer Rush'],
    },
  },
};

export const COACH_CARDS = [
  {
    id: 'timeout',
    name: 'Timeout',
    icon: '⏱️',
    cost: 1,
    desc: 'Heal your Active Athlete for 35 HP.',
    effect: 'heal',
    value: 35,
  },
  {
    id: 'clutch_call',
    name: 'Clutch Play',
    icon: '🔥',
    cost: 1,
    desc: 'Your next attack deals +30% damage.',
    effect: 'boost_atk',
    value: 0.30,
  },
  {
    id: 'double_team',
    name: 'Double Team',
    icon: '🛡️',
    cost: 1,
    desc: 'Reduce incoming damage by 35% next turn.',
    effect: 'shield',
    value: 0.35,
  },
  {
    id: 'fresh_legs',
    name: 'Fresh Legs',
    icon: '⚡',
    cost: 0,
    desc: 'Gain +2 Energy immediately (once per match).',
    effect: 'energy',
    value: 2,
    oncePerMatch: true,
  },
];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function toPercentile(value, min, max) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 50;
  return clamp(((num - min) / (max - min)) * 100, 5, 100);
}

function pickBySeed(arr, seedStr) {
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) {
    hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  return arr[hash % arr.length];
}

/**
 * Translates raw sport-specific trading card stats into universal battle stats.
 */
export function translateStatsToCard({
  id,
  name,
  sport,
  team = 'Independent',
  position = 'Star',
  year = '2024',
  rawStats = {},
  imageUrl = null,
  level = 1,
  xp = 0,
}) {
  const sportDef = SPORTS[sport] || SPORTS.basketball;
  const fields = sportDef.statFields;

  // Normalize each raw stat to 0-100 percentile
  const p = {};
  for (const f of fields) {
    let val = rawStats[f.key];
    // Handle baseball batting avg entered as 312 instead of 0.312
    if (sport === 'baseball' && f.key === 'avg' && Number(val) > 1) {
      val = Number(val) / 1000;
    }
    p[f.key] = toPercentile(val ?? (f.min + f.max) / 2, f.min, f.max);
  }

  let atkP = 50, defP = 50, spdP = 50, hpP = 50;

  if (sport === 'basketball') {
    atkP = p.ppg * 0.75 + p.apg * 0.25;
    defP = p.def * 0.65 + p.rpg * 0.35;
    spdP = p.apg * 0.6 + p.def * 0.4;
    hpP = p.rpg * 0.5 + p.ppg * 0.5;
  } else if (sport === 'football') {
    atkP = p.td * 0.55 + p.yds * 0.45;
    defP = p.tkl * 0.65 + p.ypc * 0.35;
    spdP = p.ypc * 0.6 + p.yds * 0.4;
    hpP = p.tkl * 0.45 + p.yds * 0.55;
  } else if (sport === 'baseball') {
    atkP = p.hr * 0.5 + p.rbi * 0.3 + p.avg * 0.2;
    defP = p.avg * 0.6 + p.rbi * 0.4;
    spdP = p.sb * 0.7 + p.avg * 0.3;
    hpP = p.rbi * 0.55 + p.hr * 0.45;
  } else if (sport === 'hockey') {
    atkP = p.goals * 0.65 + p.assists * 0.35;
    defP = p.hits * 0.6 + p.toi * 0.4;
    spdP = p.assists * 0.55 + p.goals * 0.45;
    hpP = p.toi * 0.55 + p.hits * 0.45;
  }

  // Level scaling (+3% per level above 1)
  const lvlMult = 1 + (Math.max(1, level) - 1) * 0.03;

  const maxHp = Math.round((85 + hpP * 0.75) * lvlMult);
  const atk = Math.round((16 + atkP * 0.34) * lvlMult);
  const def = Math.round((10 + defP * 0.28) * lvlMult);
  const spd = Math.round((12 + spdP * 0.38) * lvlMult);
  const ovr = Math.round((atkP * 0.3 + defP * 0.25 + spdP * 0.2 + hpP * 0.25));

  let rarity = 'Rookie';
  if (ovr >= 84) rarity = 'Hall of Fame';
  else if (ovr >= 70) rarity = 'All-Star';
  else if (ovr >= 52) rarity = 'Starter';

  const seed = `${name}-${sport}-${year}`;
  const posUpper = String(position || '').toUpperCase();
  let basicName = pickBySeed(sportDef.moves.basic, seed + '1');
  let sigName = pickBySeed(sportDef.moves.signature, seed + '2');

  // Position-authentic signature moves so QBs don't roll Pick-Six Counter and Pitchers/Goalies feel real
  if (sport === 'football') {
    if (posUpper.includes('QB')) {
      basicName = 'Pocket Laser';
      sigName = '2-Minute Drill Bomb';
    } else if (posUpper.includes('WR') || posUpper.includes('TE')) {
      basicName = 'Slant Route Cut';
      sigName = 'Toe-Tap Moss Catch';
    } else if (posUpper.includes('RB') || posUpper.includes('FB')) {
      basicName = 'Stiff-Arm Burst';
      sigName = 'Goal-Line Truck Stick';
    } else if (/(LB|DE|DT|CB|S|DB)/.test(posUpper)) {
      basicName = 'Open-Field Tackle';
      sigName = 'Blindside Blitz Sack';
    }
  } else if (sport === 'baseball' && /(^P$|SP|RP|CP)/.test(posUpper)) {
    basicName = '99 MPH High Heater';
    sigName = 'No-Hitter Slider Lock';
  } else if (sport === 'hockey' && /^G$/.test(posUpper)) {
    basicName = 'Pad Stack Deny';
    sigName = 'Glove Save Robbery';
  }

  const moves = [
    {
      name: basicName,
      cost: 1,
      power: Math.round(atk * 0.95),
      desc: 'Reliable attack using core athleticism.',
      type: 'basic',
    },
    {
      name: sigName,
      cost: 2,
      power: Math.round(atk * 1.55),
      desc: 'Signature move with high burst & +15% crit chance.',
      critBonus: 0.15,
      type: 'signature',
    },
  ];

  return {
    id: id || `card_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: name || 'Unnamed Athlete',
    sport,
    team,
    position,
    year,
    rarity,
    ovr,
    level,
    xp,
    rawStats,
    stats: { maxHp, atk, def, spd },
    moves,
    benchPassive: sportDef.benchPassive,
    imageUrl,
  };
}

/**
 * Returns type advantage multiplier between attacker sport and defender sport.
 */
export function getTypeMatchup(attackerSport, defenderSport) {
  const atkDef = SPORTS[attackerSport];
  if (!atkDef) return { mult: 1, label: 'Neutral' };
  if (atkDef.strongAgainst === defenderSport) {
    return { mult: 1.25, label: 'Super Effective!' };
  }
  if (atkDef.weakAgainst === defenderSport) {
    return { mult: 0.8, label: 'Resisted' };
  }
  return { mult: 1, label: 'Neutral' };
}

/**
 * Computes active bench bonuses from a team's bench cards (including Basketball +5 SPD
 * and Team Chemistry Stack +10% ATK when a bench teammate shares the active card's team).
 */
export function getBenchBonuses(benchCards, activeCard = null) {
  const bonuses = { atk: 0, def: 0, crit: 0, aggro: 0, spd: 0, teamStackBonus: 0, teamStackTeam: null };
  const activeTeamNorm = String(activeCard?.team || '').trim().toLowerCase();
  const isGenericTeam = !activeTeamNorm || activeTeamNorm === 'custom deck' || activeTeamNorm === 'starter';
  let teamMatched = false;

  for (const card of benchCards) {
    if (!card || card.currentHp <= 0 || card.cardType === 'coach') continue;
    const p = card.benchPassive;
    if (p && bonuses[p.stat] !== undefined) {
      bonuses[p.stat] += p.bonus;
    }
    if (p && p.spdBonus) {
      bonuses.spd += p.spdBonus;
    }
    if (!isGenericTeam && !teamMatched) {
      const benchTeamNorm = String(card.team || '').trim().toLowerCase();
      if (benchTeamNorm && benchTeamNorm === activeTeamNorm) {
        teamMatched = true;
        bonuses.teamStackBonus = 0.10;
        bonuses.teamStackTeam = activeCard.team;
        bonuses.atk += 0.10;
      }
    }
  }
  return bonuses;
}

export const D6_MULTIPLIERS = {
  1: 1.0,
  2: 1.15,
  3: 1.3,
  4: 1.45,
  5: 1.65,
  6: 2.0,
};

export function rollAttackDie() {
  const face = 1 + Math.floor(Math.random() * 6);
  return { face, mult: D6_MULTIPLIERS[face] };
}

/**
 * Estimates the non-crit min (Die 1 = 1.0x) and max (Die 6 = 2.0x) damage range for a move,
 * so players can read exact tactical damage expectations directly on Move buttons.
 */
export function estimateDamageRange({
  attacker,
  defender,
  move,
  attackerBench = [],
  defenderBench = [],
  atkBoost = 0,
  defShield = 0,
  hotHand = false,
}) {
  if (!attacker || !defender || !move) return { min: 0, max: 0 };
  const matchup = getTypeMatchup(attacker.sport, defender.sport);
  const atkBench = getBenchBonuses(attackerBench, attacker);
  const defBench = getBenchBonuses(defenderBench, defender);

  const atkSpd = (attacker.stats.spd || 20) + atkBench.spd;
  const defSpd = (defender.stats.spd || 20) + defBench.spd;
  const speedBonus = atkSpd > defSpd ? 0.10 : 0;
  const hotHandBonus = hotHand ? 0.10 : 0;

  const effectiveDef = defender.stats.def * (1 + defBench.def);
  const mitigation = 100 / (100 + effectiveDef * 1.35);
  const shieldMult = 1 - defShield;
  const baseMult =
    (1 + atkBench.atk + atkBoost + speedBonus + hotHandBonus) * matchup.mult * mitigation * shieldMult;

  const min = Math.max(6, Math.round(move.power * D6_MULTIPLIERS[1] * baseMult));
  const max = Math.max(6, Math.round(move.power * D6_MULTIPLIERS[6] * baseMult));
  return {
    min,
    max,
    speedAdvantage: atkSpd > defSpd,
    teamStackTeam: atkBench.teamStackTeam,
  };
}

/**
 * Resolves a single attack from attacker to defender, factoring in
 * d6 dice multiplier, SPD Fast-Break bonus, Team Stack Chemistry, Hot Hand,
 * Sudden Death OT Crit, sport type matchup, bench passives, coach buffs, and crits.
 */
export function resolveAttack({
  attacker,
  defender,
  move,
  attackerBench = [],
  defenderBench = [],
  atkBoost = 0,
  defShield = 0,
  diceRoll = null,
  overtime = false,
  hotHand = false,
}) {
  const roll = diceRoll || rollAttackDie();
  const matchup = getTypeMatchup(attacker.sport, defender.sport);
  const atkBench = getBenchBonuses(attackerBench, attacker);
  const defBench = getBenchBonuses(defenderBench, defender);

  const atkSpd = (attacker.stats.spd || 20) + atkBench.spd;
  const defSpd = (defender.stats.spd || 20) + defBench.spd;
  const spdLead = Math.max(0, atkSpd - defSpd);
  const speedBonus = spdLead > 0 ? 0.10 : 0;
  const speedCritBonus = Math.min(0.12, Math.floor(spdLead / 3) * 0.01);
  const overtimeCritBonus = overtime ? 0.15 : 0;
  const hotHandBonus = hotHand ? 0.10 : 0;

  const critChance = 0.10 + (move.critBonus || 0) + atkBench.crit + speedCritBonus + overtimeCritBonus;
  const isCrit = Math.random() < critChance;
  const critMult = isCrit ? (1.45 + atkBench.aggro) : 1.0;

  const totalOffenseMult =
    roll.mult * (1 + atkBench.atk + atkBoost + speedBonus + hotHandBonus) * matchup.mult * critMult;
  const rawPower = move.power * totalOffenseMult;
  const effectiveDef = defender.stats.def * (1 + defBench.def);
  const mitigation = 100 / (100 + effectiveDef * 1.35);
  const shieldMult = 1 - defShield;

  const variance = 0.95 + Math.random() * 0.1;
  const damage = Math.max(6, Math.round(rawPower * mitigation * shieldMult * variance));

  const breakdown = {
    basePower: move.power,
    diceBonusPct: Math.round((roll.mult - 1) * 100),
    typeBonusPct: Math.round((matchup.mult - 1) * 100),
    speedBonusPct: Math.round(speedBonus * 100),
    benchBonusPct: Math.round(atkBench.atk * 100),
    teamStackTeam: atkBench.teamStackTeam,
    hotHandPct: Math.round(hotHandBonus * 100),
    coachBonusPct: Math.round(atkBoost * 100),
    critBonusPct: isCrit ? Math.round((critMult - 1) * 100) : 0,
    totalBoostPct: Math.round((totalOffenseMult - 1) * 100),
    defenseMitigationPct: Math.round((1 - mitigation * shieldMult) * 100),
    finalDamage: damage,
  };

  return {
    damage,
    isCrit,
    matchup,
    diceRoll: roll,
    breakdown,
  };
}
