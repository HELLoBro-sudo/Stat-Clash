/**
 * STAT CLASH — Main App Controller
 * Coordinates Battle Arena, Card Scanner, Binder/Lineup, and PWA registration.
 */
import {
  SPORTS,
  COACH_CARDS,
  D6_MULTIPLIERS,
  rollAttackDie,
  translateStatsToCard,
  getTypeMatchup,
  getBenchBonuses,
  estimateDamageRange,
  resolveAttack,
} from './engine.js';
import {
  DEFAULT_STARTER_DECK,
  DEFAULT_COACH_CARDS,
  DEFAULT_STARTER_IDS,
  DEFAULT_LINEUP_PRESETS,
  OPPONENT_DECK,
  createCoachTradingCard,
  loadRoster,
  addCardToRoster,
  deleteCardFromRoster,
  resetRosterToStarter,
  ensureStarterDeckInRoster,
  awardXpToCards,
  exportBinderFile,
  mergeImportedCards,
  loadCustomDecks,
  upsertCustomDeck,
  deleteCustomDeck,
  getActiveDeckId,
  setActiveDeckId,
  exportCustomDeckFile,
} from './cards.js';
import {
  compressImageSource,
  preprocessBackForOCR,
  getCameraGuideCropRect,
  computeScanFingerprint,
  startCamera,
  stopCamera,
  createLiveCardScanner,
  parseStatLine,
  runCardOCR,
  extractFrontNameQuery,
} from './scanner.js';
import { CAREER_PLAYERS, searchCareerPlayers, formatCareerStatLine } from './playerDb.js';
import {
  VAULT_PROVIDERS,
  DEMO_VAULT_SLABS,
  normalizeVaultRecord,
  parseVaultFileContent,
  fetchPartnerVaultEndpoint,
} from './vaultSync.js';
import { FriendRoomClient, sanitizeRemoteCard } from './multiplayer.js';
import {
  loadProfile,
  getRankInfo,
  loadDailyBounties,
  recordBountyProgress,
  recordMatchOutcome,
  PLAYMAT_THEMES,
  getSelectedPlaymat,
  setSelectedPlaymat,
} from './progression.js';

const DICE_GLYPHS = { 1: '⚀', 2: '⚁', 3: '⚂', 4: '⚃', 5: '⚄', 6: '⚅' };
const DICE_FACE_ROTATIONS = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: -90, y: 0 },
  4: { x: 90, y: 0 },
  5: { x: 0, y: 90 },
  6: { x: 0, y: 180 },
};

let diceAudioCtx = null;
let sfxMuted = localStorage.getItem('stat_clash_muted_v3') === '1';

function triggerHaptic(pattern) {
  if (sfxMuted) return;
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {}
}

function spawnFloatingText(slotId, text, isHeal = false) {
  const slot = $(slotId);
  if (!slot) return;
  const el = document.createElement('div');
  el.className = `floating-dmg${isHeal ? ' is-heal' : ''}`;
  el.textContent = text;
  slot.appendChild(el);
  setTimeout(() => el.remove(), 1100);
}

function triggerBoardCritShake() {
  const board = document.querySelector('.playmat-board');
  if (!board) return;
  board.classList.remove('is-crit-shake');
  void board.offsetWidth;
  board.classList.add('is-crit-shake');
}

function playDiceSfx(type, face = 1) {
  if (sfxMuted) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!diceAudioCtx) diceAudioCtx = new AudioCtx();
    if (diceAudioCtx.state === 'suspended') diceAudioCtx.resume();
    const now = diceAudioCtx.currentTime;

    if (type === 'toss') {
      [0, 0.14, 0.28, 0.44].forEach((offset, i) => {
        const osc = diceAudioCtx.createOscillator();
        const gain = diceAudioCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(240 + i * 55, now + offset);
        gain.gain.setValueAtTime(0.06, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.05);
        osc.connect(gain);
        gain.connect(diceAudioCtx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.055);
      });
    } else if (type === 'land') {
      const osc = diceAudioCtx.createOscillator();
      const gain = diceAudioCtx.createGain();
      osc.type = face >= 5 ? 'sine' : 'triangle';
      const baseFreq = face === 6 ? 660 : face >= 4 ? 480 : 220;
      osc.frequency.setValueAtTime(baseFreq, now);
      if (face === 6) osc.frequency.exponentialRampToValueAtTime(990, now + 0.18);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(diceAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    } else if (type === 'coin') {
      const osc = diceAudioCtx.createOscillator();
      const gain = diceAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.exponentialRampToValueAtTime(1760, now + 0.16);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(diceAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'shutter') {
      const osc = diceAudioCtx.createOscillator();
      const gain = diceAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(diceAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.085);
    } else if (type === 'smack') {
      const osc = diceAudioCtx.createOscillator();
      const gain = diceAudioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(diceAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    }
  } catch {
    // Ignore audio errors when blocked
  }
}

// --- App State ---
let roster = loadRoster();
let customDecks = loadCustomDecks();
let activeDeckId = getActiveDeckId();
let selectedLineupIds = [];
let binderFilter = 'all';

// Deck Editor State
let editingDeckId = null;
let editingDeckCardIds = [];
let deckEditorFilter = 'all';

// Scanner State
let scanSport = 'basketball';
let scanCardType = 'athlete'; // 'athlete' | 'coach'
let scanFrontImageUrl = null;
let scanBackImageUrl = null;
let scanBackOcrDataUrl = null;
let scanVerified = false;
let scanFingerprint = null;
let manualOverrideUnlocked = false;
let cameraTarget = 'front'; // 'front' | 'back'
let activeStream = null;
let activeLiveScanner = null;
let autoCaptureEnabled = true;

// Battle State
let battle = null;

// Private Friend Multiplayer State
let friendMode = false;
let friendClient = null;
let myLocalDeckPending = null;
let remoteDeckPending = null;
let pendingCoinCallerRole = null;
let rematchRequestedByMe = false;
let rematchRequestedByFriend = false;
let chatLog = [];

// Turn Timer State (45s per turn)
const TURN_SECONDS = 45;
let turnSecondsLeft = TURN_SECONDS;
let turnTimerInterval = null;

function resetTurnTimer() {
  turnSecondsLeft = TURN_SECONDS;
  const timerEl = $('turn-timer');
  if (timerEl) timerEl.hidden = !friendMode;
  updateTurnTimerDisplay();
  if (turnTimerInterval) clearInterval(turnTimerInterval);
  if (!friendMode) return; // Enforce 45s shot clock in Friend Multiplayer only
  turnTimerInterval = setInterval(() => {
    if (!battle || battle.over || coinFlipActive || battle.rollingDice || activeClashDismiss) {
      return; // Pause timer during animations & coin flip
    }
    if (turnSecondsLeft > 0) {
      turnSecondsLeft -= 1;
      updateTurnTimerDisplay();
    }
    if (turnSecondsLeft <= 0 && battle.turn === 'player' && !battle.busy) {
      const atkDlg = $('attack-command-dialog');
      if (atkDlg?.open) atkDlg.close();
      // If active card was KO'd and player timed out before tagging in, auto-promote a bench/deck athlete
      if (!battle.playerActive || battle.playerActive.currentHp <= 0) {
        if (battle.playerBench.length > 0) {
          handleSwitch(0);
        } else if (battle.playerDeck.length > 0) {
          handleDrawToBench();
        }
      }
      if (battle.over) return;
      commitStagedCoachCardsToFriend();
      battle.pendingDiceRoll = null;
      battle.log = '⏱️ Time expired! Turn auto-ended.';
      if (friendMode && friendClient?.isConnected) {
        friendClient.send({ type: 'ACTION_END_TURN' });
      }
      endPlayerTurn();
    }
  }, 1000);
}

function stopTurnTimer() {
  if (turnTimerInterval) {
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
  }
}

function updateTurnTimerDisplay() {
  const el = $('turn-timer');
  if (!el) return;
  el.textContent = `⏱️ ${turnSecondsLeft}s`;
  el.classList.toggle('is-warn', turnSecondsLeft <= 15 && turnSecondsLeft > 8);
  el.classList.toggle('is-urgent', turnSecondsLeft <= 8);
}

function appendChatMessage(sender, text) {
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) return;
  chatLog.push({ sender, text: clean });
  if (chatLog.length > 50) chatLog.shift();

  const box = $('chat-messages');
  if (box) {
    box.innerHTML = chatLog
      .map(
        (m) => `
        <div class="chat-bubble ${m.sender === 'me' ? 'is-me' : 'is-friend'}">
          <span class="chat-sender">${m.sender === 'me' ? 'You' : 'Friend'}</span>
          ${escapeHtml(m.text)}
        </div>
      `
      )
      .join('');
    box.scrollTop = box.scrollHeight;
  }
  if (sender === 'friend' && !$('chat-dialog')?.open) {
    $('chat-unread-dot').hidden = false;
  }
}

// --- Helpers ---
function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cloneForBattle(card) {
  return {
    ...card,
    stats: { ...card.stats },
    moves: card.moves.map((m) => ({ ...m })),
    currentHp: card.stats.maxHp,
  };
}

function renderCardMarkup(card, { showHp = true, currentHp = null, badgeText = null, clickableInspect = false } = {}) {
  if (card.cardType === 'coach') {
    const artHtml = card.imageUrl
      ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />`
      : `<span class="card-art-fallback" aria-hidden="true">📋</span>`;
    return `
      <article class="athlete-card" data-rarity="Coach Assist" style="--sport-color: #facc15;">
        <div class="card-art-frame">
          ${artHtml}
          <div class="card-art-overlay-top">
            <span class="sport-tag">📋 Coach Card</span>
            <span class="ovr-badge">2× ASSIST</span>
          </div>
          <div class="card-art-overlay-bottom">
            <h4>${escapeHtml(card.name)}</h4>
            <div class="card-sub">${escapeHtml(card.team)} • Instant +50% ATK &amp; +2 ⚡</div>
          </div>
        </div>
        <div class="stat-pills" style="grid-template-columns:1fr;">
          <div class="stat-pill"><span>ON DRAW FROM DECK</span><strong>🔥 Instant 2× Coaching Assist</strong></div>
        </div>
      </article>
    `;
  }

  const sportDef = SPORTS[card.sport] || SPORTS.basketball;
  const maxHp = card.stats.maxHp;
  const hp = currentHp !== null ? currentHp : maxHp;
  const pct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
  const hpClass = pct <= 25 ? 'is-low' : pct <= 55 ? 'is-mid' : '';

  const artHtml = card.imageUrl
    ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />`
    : `<span class="card-art-fallback" aria-hidden="true">${sportDef.icon}</span>`;

  return `
    <article
      class="athlete-card"
      data-rarity="${escapeHtml(card.rarity)}"
      style="--sport-color: ${sportDef.color}; ${clickableInspect ? 'cursor:pointer;' : ''}"
      ${clickableInspect ? `data-inspect-id="${escapeHtml(card.id)}"` : ''}
    >
      <div class="card-art-frame">
        ${artHtml}
        <div class="card-art-overlay-top">
          <span class="sport-tag">${sportDef.icon} ${sportDef.name}</span>
          <span class="ovr-badge">${escapeHtml(badgeText || `OVR ${card.ovr}`)}</span>
        </div>
        <div class="card-art-overlay-bottom">
          <h4>${escapeHtml(card.name)}</h4>
          <div class="card-sub">${escapeHtml(card.position)} • ${escapeHtml(card.team)} • ${escapeHtml(card.rarity)} Lv.${card.level || 1}</div>
        </div>
      </div>
      ${
        showHp
          ? `<div class="hp-wrap">
              <div class="compact-card-title">${sportDef.icon} ${escapeHtml(card.name)} • OVR ${card.ovr}</div>
              <div class="hp-labels"><span>HP</span><span>${hp} / ${maxHp}</span></div>
              <div class="hp-track"><div class="hp-fill ${hpClass}" style="width:${pct}%"></div></div>
            </div>`
          : ''
      }
      <div class="stat-pills">
        <div class="stat-pill"><span>ATK</span><strong>${card.stats.atk}</strong></div>
        <div class="stat-pill"><span>DEF</span><strong>${card.stats.def}</strong></div>
        <div class="stat-pill"><span>SPD</span><strong>${card.stats.spd}</strong></div>
        <div class="stat-pill"><span>HP</span><strong>${maxHp}</strong></div>
      </div>
    </article>
  `;
}

let inspectedCardId = null;
let binderSearchQuery = '';
let binderSortMode = 'ovr';
let binderScansOnly = false;
let binderNinePocket = false;
let binderPage = 0;
let binderPageCount = 1;
let friendSeriesScore = { me: 0, friend: 0 };

function getParallelLabel(rarity) {
  if (rarity === 'Hall of Fame') return 'GOLD VINYL';
  if (rarity === 'All-Star') return 'CRACKED ICE';
  if (rarity === 'Starter') return 'SILVER PRIZM';
  return 'MATTE BASE';
}

function applySelectedPlaymat() {
  const mat = getSelectedPlaymat();
  document.querySelectorAll('.playmat-table').forEach((el) => {
    el.dataset.playmat = mat;
  });
}

function isSuddenDeathOT() {
  return Boolean(battle && battle.playerTrophies.length >= 5 && battle.cpuTrophies.length >= 5);
}

function isCardHotHand(cardId) {
  return Boolean(cardId && (battle?.matchStats?.kosByCard?.[cardId] || 0) >= 2);
}

function openCardInspector(card) {
  if (!card) return;
  inspectedCardId = card.id;
  const sportDef = SPORTS[card.sport] || SPORTS.basketball;

  // Reset flip state to front
  const flipInner = $('inspect-flip-inner');
  if (flipInner) flipInner.classList.remove('is-flipped');

  // Pin-to-Lineup button (only for Binder athletes outside active battle)
  const pinBtn = $('btn-pin-inspect-card');
  if (pinBtn) {
    const inBinder =
      card.cardType !== 'coach' &&
      roster.some((c) => c.id === card.id) &&
      !document.body.classList.contains('is-battle-fullscreen');
    pinBtn.hidden = !inBinder;
    if (inBinder) {
      const isPinned = selectedLineupIds.includes(card.id);
      pinBtn.textContent = isPinned ? '📌 Unpin from Opening 4' : '📌 Pin to Opening 4';
    }
  }

  // Graded Acrylic Slab Header (shows real Vault Grade like PSA 10 / BGS 9.5 when synced!)
  const slabEl = $('inspect-slab-header');
  if (slabEl) {
    const parallel = card.cardType === 'coach' ? 'COACH EDITION' : getParallelLabel(card.rarity);
    const gradeTag = card.vaultGrade ? `${escapeHtml(card.vaultGrade)} · ` : '';
    slabEl.innerHTML = `
      <span>${escapeHtml(card.year || '2024')} · ${gradeTag}${escapeHtml(parallel)} · LV.${card.level || 1}</span>
      <span class="slab-grade-pill">${card.cardType === 'coach' ? '2× ASSIST' : `OVR ${card.ovr}`}</span>
    `;
  }

  $('inspect-card-container').innerHTML = renderCardMarkup(card, {
    showHp: card.cardType !== 'coach' && typeof card.currentHp === 'number',
    currentHp: typeof card.currentHp === 'number' ? card.currentHp : null,
  });

  // Visual Back Image (if card has a real scanned/imported back photo) OR Classic Cardboard Stat-Back Table
  const backEl = $('inspect-card-back');
  if (backEl) {
    if (card.backImageUrl) {
      backEl.style.padding = '0';
      backEl.style.overflow = 'hidden';
      backEl.innerHTML = `<img src="${card.backImageUrl}" alt="${escapeHtml(card.name)} card back" style="width:100%;height:100%;object-fit:cover;border-radius:12px;display:block;" />`;
    } else {
      backEl.style.padding = '12px';
      backEl.style.overflow = 'visible';
      const rawEntries = card.rawStats ? Object.entries(card.rawStats) : [];
      const statRows = rawEntries.length
        ? rawEntries
            .map(([k, v]) => {
              const fieldDef = sportDef.statFields?.find((f) => f.key === k);
              const label = fieldDef ? `${fieldDef.label} (${fieldDef.full})` : k.toUpperCase();
              return `<tr><td>${escapeHtml(label)}</td><td style="text-align:right;color:#10b981;">${escapeHtml(String(v))}</td></tr>`;
            })
            .join('')
        : `<tr><td colspan="2" style="color:#94a3b8;">${card.cardType === 'coach' ? 'Instant 2× Coaching Assist Card' : 'Custom / Starter Profile'}</td></tr>`;

      const verifySeal = card.vaultProvider
        ? `🔗 ${escapeHtml(card.vaultProvider)}${card.vaultCert ? ` #${escapeHtml(card.vaultCert)}` : ''}`
        : card.verified
        ? card.verificationSource === 'career_db'
          ? '✅ Verified Career Averages'
          : '✅ Verified Card Scan'
        : '🃏 Collector Edition Card';

      backEl.innerHTML = `
        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(197,162,111,0.35);padding-bottom:6px;margin-bottom:6px;">
            <strong style="font-size:0.86rem;color:#f8fafc;">${sportDef.icon} ${escapeHtml(card.name)}</strong>
            <span style="color:#c5a26f;font-weight:800;">${escapeHtml(card.position || 'STAR')}</span>
          </div>
          <div style="color:#94a3b8;font-size:0.72rem;margin-bottom:8px;">${escapeHtml(card.team || 'Custom')} · Era ${escapeHtml(card.year || '2024')}</div>
          <table class="stat-back-table">
            <thead><tr><th>Official Stat</th><th style="text-align:right;">Value</th></tr></thead>
            <tbody>${statRows}</tbody>
          </table>
        </div>
        <div style="border-top:1px solid rgba(148,163,184,0.2);padding-top:6px;font-size:0.7rem;display:flex;justify-content:space-between;align-items:center;">
          <span style="color:#86efac;font-weight:700;">${verifySeal}</span>
          <span style="color:#94a3b8;">XP ${card.xp || 0}</span>
        </div>
      `;
    }
  }

  // Show Delete button only for user-scanned cards (never Starter Deck) when not mid-battle
  const delBtn = $('btn-delete-inspect-card');
  if (delBtn) {
    const canDelete =
      !DEFAULT_STARTER_IDS.has(card.id) &&
      roster.some((c) => c.id === card.id) &&
      !document.body.classList.contains('is-battle-fullscreen');
    delBtn.hidden = !canDelete;
  }

  if (card.cardType === 'coach') {
    $('inspect-card-details').innerHTML = `
      <div><strong>Card Type:</strong> 📋 Coach Trading Card</div>
      <div><strong>Instant Effect:</strong> Pulling this card from your 20-card deck grants an immediate <strong>2× Coaching Assist (+50% next attack &amp; +2 ⚡)</strong>!</div>
    `;
  } else {
    const movesHtml = (card.moves || [])
      .map((m) => `<div><strong>${escapeHtml(m.name)}</strong> (${m.cost}⚡) — Power ${m.power}</div>`)
      .join('');
    $('inspect-card-details').innerHTML = `
      <div><strong>Type:</strong> ${sportDef.icon} ${sportDef.name} (${sportDef.typeLabel})</div>
      <div><strong>Bench Passive:</strong> ${escapeHtml(card.benchPassive?.name || '')} — ${escapeHtml(card.benchPassive?.desc || '')}</div>
      <div><strong>Moves:</strong>${movesHtml}</div>
    `;
  }
  $('card-inspect-dialog').showModal();
}

// --- Navigation ---
let battleHeaderPeekTimer = null;

function setBattleHeaderPeek(show) {
  document.body.classList.toggle('is-battle-header-peek', Boolean(show));
  if (battleHeaderPeekTimer) {
    clearTimeout(battleHeaderPeekTimer);
    battleHeaderPeekTimer = null;
  }
  if (show) {
    battleHeaderPeekTimer = setTimeout(() => {
      document.body.classList.remove('is-battle-header-peek');
    }, 4500);
  }
}

function updateBattleFullscreenHeader(inBattleArena) {
  document.body.classList.toggle('is-battle-fullscreen', Boolean(inBattleArena));
  if (!inBattleArena) setBattleHeaderPeek(false);
  const floatBtn = $('btn-floating-menu');
  if (floatBtn) floatBtn.hidden = !inBattleArena;
}

function switchTab(tabName) {
  document.querySelectorAll('.tab-panel').forEach((p) => {
    p.classList.toggle('is-active', p.id === `tab-${tabName}`);
  });
  document.querySelectorAll('.nav-btn').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.tab === tabName);
  });
  const arenaVisible = tabName === 'battle' && !$('battle-arena-wrapper')?.hidden;
  updateBattleFullscreenHeader(arenaVisible);
  if (tabName !== 'scan' && activeStream) {
    stopScannerCamera();
  }
  if (tabName === 'binder') renderBinder();
  if (tabName === 'decks') renderDecksTab();
}

// --- Battle Engine Controller ---
let coinFlipActive = false;
let coinOverlayTimer = null;
let cpuTurnTimer = null;

function runOpeningCoinFlip() {
  coinFlipActive = true;
  const overlay = $('coin-overlay');
  const titleEl = $('coin-title');
  const subEl = $('coin-subtitle');
  const choicesEl = $('coin-choices');
  const bannerEl = $('coin-result-banner');
  const arcEl = $('coin-arc');
  const coinEl = $('coin-3d');
  const shadowEl = $('coin-shadow');

  const caller = Math.random() < 0.5 ? 'player' : 'cpu';

  overlay.hidden = false;
  bannerEl.hidden = true;
  bannerEl.classList.remove('is-cpu-win');
  arcEl.classList.remove('is-flipping');
  shadowEl.classList.remove('is-flipping');
  coinEl.style.transition = 'none';
  coinEl.style.transform = 'rotateX(0deg)';
  void coinEl.offsetWidth;

  const executeFlip = (calledSide) => {
    choicesEl.hidden = true;
    subEl.textContent = `${caller === 'player' ? 'You' : 'CPU'} called ${calledSide.toUpperCase()}! Flipping...`;

    const outcome = Math.random() < 0.5 ? 'heads' : 'tails';
    const spins = 6 * 360; // 6 full flips
    const targetRot = spins + (outcome === 'tails' ? 180 : 0);

    coinEl.style.transition = 'transform 1.25s cubic-bezier(0.16, 0.86, 0.28, 1)';
    arcEl.classList.add('is-flipping');
    shadowEl.classList.add('is-flipping');
    coinEl.style.transform = `rotateX(${targetRot}deg)`;
    playDiceSfx('coin');

    setTimeout(() => {
      const callerWon = calledSide === outcome;
      const firstTurn = callerWon ? caller : caller === 'player' ? 'cpu' : 'player';
      const outcomeLabel = outcome === 'heads' ? '👑 HEADS' : '⚡ TAILS';

      bannerEl.hidden = false;
      bannerEl.classList.toggle('is-cpu-win', firstTurn === 'cpu');
      bannerEl.textContent =
        firstTurn === 'player'
          ? `${outcomeLabel}! You won the flip — You go first!`
          : `${outcomeLabel}! CPU won the flip — CPU goes first!`;
      playDiceSfx('land', firstTurn === 'player' ? 6 : 2);

      setTimeout(() => {
        overlay.hidden = true;
        coinFlipActive = false;
        battle.turn = firstTurn;
        battle.busy = firstTurn === 'cpu';
        battle.log =
          firstTurn === 'player'
            ? `🪙 ${outcomeLabel}! You go first — roll the die or pick a move!`
            : `🪙 ${outcomeLabel}! CPU goes first!`;
        renderBattle();
        resetTurnTimer();
        if (firstTurn === 'cpu') {
          setTimeout(() => runCpuTurn(), 650);
        }
      }, 1500);
    }, 1280);
  };

  if (caller === 'player') {
    titleEl.textContent = '🪙 Opening Coin Flip';
    subEl.textContent = 'You were randomly chosen to call it! Pick Heads or Tails:';
    choicesEl.hidden = false;
    $('btn-call-heads').onclick = () => executeFlip('heads');
    $('btn-call-tails').onclick = () => executeFlip('tails');
  } else {
    titleEl.textContent = '🪙 Opening Coin Flip';
    subEl.textContent = 'CPU was randomly chosen to call the flip...';
    choicesEl.hidden = true;
    const cpuCall = Math.random() < 0.5 ? 'heads' : 'tails';
    setTimeout(() => {
      executeFlip(cpuCall);
    }, 850);
  }
}

const TROPHIES_TO_WIN = 6;
const DECK_SIZE = 20;

function shuffleCards(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildTwentyCardDeck(preferredIds, pool) {
  const fullPool = [...pool];
  // Pad with starter deck cards if roster has fewer than 20
  const idsInPool = new Set(fullPool.map((c) => c.id));
  for (const s of [...DEFAULT_STARTER_DECK, ...DEFAULT_COACH_CARDS]) {
    if (!idsInPool.has(s.id)) fullPool.push(s);
  }

  // If the user selected a saved Custom 20-Card Deck, build strictly from that deck!
  const activeDeck = activeDeckId && activeDeckId !== 'random'
    ? customDecks.find((d) => d.id === activeDeckId)
    : null;

  let sourcePool = fullPool;
  if (activeDeck && Array.isArray(activeDeck.cardIds) && activeDeck.cardIds.length >= 4) {
    const picked = activeDeck.cardIds
      .map((id) => fullPool.find((c) => c.id === id))
      .filter(Boolean);
    if (picked.filter((c) => c.cardType !== 'coach').length >= 4) {
      // Pad to 20 only if the custom deck has fewer than 20 cards
      const pickedSet = new Set(picked.map((c) => c.id));
      const pad = shuffleCards(fullPool.filter((c) => !pickedSet.has(c.id)));
      sourcePool = [...picked, ...pad].slice(0, DECK_SIZE);
    }
  }

  const athletes = sourcePool.filter((c) => c.cardType !== 'coach');
  const coaches = sourcePool.filter((c) => c.cardType === 'coach');

  // Ensure opening 4 cards on the field (1 Active + 3 Bench) are always playable Athletes,
  // while Coach Trading Cards are shuffled into the remaining 16-card Draw Deck!
  let opening4;
  if (!activeDeck && preferredIds && preferredIds.length > 0) {
    const prefAthletes = preferredIds
      .map((id) => athletes.find((c) => c.id === id))
      .filter(Boolean);
    const prefSet = new Set(prefAthletes.map((c) => c.id));
    const filler = shuffleCards(athletes.filter((c) => !prefSet.has(c.id)));
    opening4 = [...shuffleCards(prefAthletes), ...filler].slice(0, 4);
  } else {
    opening4 = shuffleCards(athletes).slice(0, 4);
  }

  const openingSet = new Set(opening4.map((c) => c.id));
  const remainingPool = shuffleCards([
    ...athletes.filter((c) => !openingSet.has(c.id)),
    ...coaches,
  ]).slice(0, DECK_SIZE - 4);

  return [...opening4, ...remainingPool].map(cloneForBattle);
}

function renderStartMenuProgression() {
  const strip = $('career-strip');
  if (strip) {
    const p = loadProfile();
    const { current, next } = getRankInfo(p.careerPts);
    const streakHtml =
      p.currentStreak >= 2
        ? `<span class="streak-chip">🔥 ${p.currentStreak} Streak</span>`
        : '';
    const curMat = getSelectedPlaymat();
    const matsHtml = PLAYMAT_THEMES.map((m) => {
      const unlocked = p.careerPts >= m.minPts;
      const active = curMat === m.id;
      return `<button type="button" class="chip-btn ${active ? 'is-active' : ''}" data-playmat-pick="${m.id}" ${unlocked ? '' : 'disabled'} title="${unlocked ? `Use ${m.name}` : `Unlock at ${m.rankName} (${m.minPts} pts)`}">${unlocked ? m.icon : '🔒'} ${m.name}</button>`;
    }).join('');

    strip.innerHTML = `
      <div style="width:100%;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;">
          <div class="career-rank-left">
            <span>${current.icon}</span>
            <div>
              <div class="career-rank-name">${current.name}</div>
              <div style="font-size:0.64rem;color:var(--muted);">${p.careerPts} pts${next ? ` • ${next.minPts - p.careerPts} to ${next.name}` : ' • MAX'}</div>
            </div>
          </div>
          <div class="career-stats-right">
            ${streakHtml}
            <span>${p.wins}W–${p.losses}L</span>
          </div>
        </div>
        <details class="playmat-disclosure">
          <summary>🏟️ Stadium Playmat: ${PLAYMAT_THEMES.find((m) => m.id === curMat)?.name || 'Obsidian Arena'} ▾</summary>
          <div class="playmat-picker-row">${matsHtml}</div>
        </details>
      </div>
    `;
  }

  const list = $('daily-bounties-list');
  if (list) {
    const bData = loadDailyBounties();
    const doneCount = bData.items.filter((b) => b.claimed).length;
    if ($('bounties-summary-count')) {
      $('bounties-summary-count').textContent = `${doneCount}/${bData.items.length} done ▾`;
    }
    list.innerHTML = bData.items
      .map(
        (b) => `
        <div class="bounty-row ${b.claimed ? 'is-done' : ''}">
          <span>${b.claimed ? '✅' : '○'} <strong>${escapeHtml(b.title)}:</strong> ${escapeHtml(b.desc)}</span>
          <span class="bounty-prog">${b.claimed ? `+${b.rewardPts} pts` : `${b.progress}/${b.target}`}</span>
        </div>
      `
      )
      .join('');
  }
}

function cancelPendingBattleTimers() {
  if (activeClashDismiss) activeClashDismiss();
  if (coinOverlayTimer) {
    clearTimeout(coinOverlayTimer);
    coinOverlayTimer = null;
  }
  if (cpuTurnTimer) {
    clearTimeout(cpuTurnTimer);
    cpuTurnTimer = null;
  }
  coinFlipActive = false;
  if ($('coin-overlay')) $('coin-overlay').hidden = true;
  if ($('dice-toss-overlay')) $('dice-toss-overlay').hidden = true;
}

function showStartMenu() {
  cancelPendingBattleTimers();
  stopTurnTimer();
  renderActiveDeckSelect();
  renderStartMenuProgression();
  $('start-menu-screen').hidden = false;
  $('battle-arena-wrapper').hidden = true;
  updateBattleFullscreenHeader(false);
  switchTab('battle');
}

function showBattleArena() {
  $('start-menu-screen').hidden = true;
  $('battle-arena-wrapper').hidden = false;
  switchTab('battle');
  updateBattleFullscreenHeader(true);
}

function startNewMatch() {
  cancelPendingBattleTimers();
  showBattleArena();
  const fullPlayerDeck = buildTwentyCardDeck(selectedLineupIds, roster);
  const fullCpuDeck = shuffleCards(OPPONENT_DECK).slice(0, DECK_SIZE).map(cloneForBattle);

  battle = {
    playerActive: fullPlayerDeck[0],
    playerBench: fullPlayerDeck.slice(1, 4),
    playerDeck: fullPlayerDeck.slice(4),
    playerGrave: [],
    playerTrophies: [],

    cpuActive: fullCpuDeck[0],
    cpuBench: fullCpuDeck.slice(1, 4),
    cpuDeck: fullCpuDeck.slice(4),
    cpuGrave: [],
    cpuTrophies: [],

    usedCardIds: new Set(fullPlayerDeck.slice(0, 4).map((c) => c.id)),
    matchStats: { dmgByCard: {}, kosByCard: {}, maxHit: 0 },
    turn: 'player',
    playerEnergy: 2,
    cpuEnergy: 2,
    playerAtkBoost: 0,
    playerShield: 0,
    cpuAtkBoost: 0,
    cpuShield: 0,
    usedFreshLegs: false,
    stagedCoachIds: [],
    pendingDiceRoll: null,
    lastDiceRoll: null,
    selectedMoveIdx: 0,
    rollingDice: false,
    busy: true,
    over: false,
    log: `Opening coin flip to decide who goes first...`,
  };

  renderBattle();
  runOpeningCoinFlip();
}

function getActive(side) {
  return side === 'player' ? battle.playerActive : battle.cpuActive;
}

function getBench(side) {
  const arr = side === 'player' ? battle.playerBench : battle.cpuBench;
  return arr.map((card, idx) => ({ card, idx }));
}

function renderBattle() {
  if (!battle) return;
  const pActive = getActive('player');
  const cActive = getActive('cpu');
  const pBench = getBench('player');
  const cBench = getBench('cpu');

  $('player-kos').textContent = `🏆 ${battle.playerTrophies.length}/${TROPHIES_TO_WIN}`;
  $('cpu-kos').textContent = `🏆 ${battle.cpuTrophies.length}/${TROPHIES_TO_WIN}`;

  const renderTrophyThumbs = (list) => {
    const slots = [];
    for (let i = 0; i < TROPHIES_TO_WIN; i++) {
      const card = list[i];
      if (card) {
        const s = SPORTS[card.sport];
        slots.push(
          `<div class="trophy-thumb" title="Captured ${escapeHtml(card.name)}">${
            card.imageUrl ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />` : s.icon
          }</div>`
        );
      } else {
        slots.push(`<div class="trophy-slot-empty" aria-hidden="true"></div>`);
      }
    }
    return slots.join('');
  };
  $('player-trophies').innerHTML = renderTrophyThumbs(battle.playerTrophies);
  $('cpu-trophies').innerHTML = renderTrophyThumbs(battle.cpuTrophies);

  $('cpu-deck-pill').textContent = battle.cpuDeck.length;
  $('cpu-grave-pill').textContent = battle.cpuGrave.length;
  $('player-deck-count').textContent = battle.playerDeck.length;
  $('player-grave-count').textContent = battle.playerGrave.length;

  const turnEl = $('turn-indicator');
  const isPlayerTurn = battle.turn === 'player';
  const oppName = friendMode ? 'Friend' : 'CPU';
  turnEl.textContent = isPlayerTurn ? 'Your Turn' : `${oppName}'s Turn...`;
  turnEl.classList.toggle('is-cpu', !isPlayerTurn);

  // Dynamic Turn Focus: attacking side gets full view, defending side miniaturizes
  const oppMat = document.querySelector('.opponent-mat');
  const plyMat = document.querySelector('.player-mat');
  if (oppMat && plyMat) {
    oppMat.classList.toggle('is-defending', isPlayerTurn);
    plyMat.classList.toggle('is-defending', !isPlayerTurn);
  }

  // Render 5-pip glowing Energy Orbs
  const pipsHtml = Array.from({ length: 5 }, (_, i) =>
    `<span class="energy-pip ${i < battle.playerEnergy ? 'is-filled' : ''}"></span>`
  ).join('');
  $('player-energy').innerHTML = `<div class="energy-pips" title="Energy ${battle.playerEnergy}/5">${pipsHtml}</div>`;
  $('battle-log').textContent = battle.log;

  // Render active cards (tap to inspect full card)
  $('cpu-active-slot').innerHTML = cActive
    ? renderCardMarkup(cActive, { currentHp: cActive.currentHp, clickableInspect: true })
    : `<div class="panel-card muted">No Active Card</div>`;
  $('player-active-slot').innerHTML = pActive
    ? renderCardMarkup(pActive, { currentHp: pActive.currentHp, clickableInspect: true })
    : `<div class="panel-card muted">Tap a Bench Card or Draw from Deck!</div>`;

  // Deck & Graveyard Action Buttons
  const mustReplaceActive = !pActive || pActive.currentHp <= 0;
  const canDrawToBench =
    !battle.over &&
    !battle.busy &&
    !battle.rollingDice &&
    battle.turn === 'player' &&
    battle.playerDeck.length > 0 &&
    (battle.playerBench.length < 3 || mustReplaceActive);
  const drawBtn = $('btn-draw-bench');
  drawBtn.disabled = !canDrawToBench;
  drawBtn.classList.toggle('is-ready', canDrawToBench);

  const canMill =
    !battle.over &&
    !battle.busy &&
    !battle.rollingDice &&
    battle.turn === 'player' &&
    !mustReplaceActive &&
    battle.playerDeck.length >= 2;
  $('btn-mill-boost').disabled = !canMill;

  // Render CPU bench with full card images
  $('cpu-bench-slot').innerHTML = cBench
    .map(({ card }) => {
      const s = SPORTS[card.sport];
      const ko = card.currentHp <= 0;
      const hpPct = Math.max(0, Math.round((card.currentHp / card.stats.maxHp) * 100));
      const art = card.imageUrl
        ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />`
        : `<span aria-hidden="true">${s.icon}</span>`;
      return `
        <button
          class="bench-card ${ko ? 'is-ko' : ''}"
          style="--sport-color:${s.color}"
          data-inspect-cpu="${escapeHtml(card.id)}"
          type="button"
        >
          <div class="bench-art">
            ${art}
            <span class="bench-sport-dot">${s.icon}</span>
            ${ko ? `<span class="bench-tag-pill">KO</span>` : ''}
          </div>
          <div class="bench-meta">
            <span class="bench-name">${escapeHtml(card.name)}</span>
            <div class="bench-hp-mini"><div class="bench-hp-mini-fill" style="width:${hpPct}%"></div></div>
            <span class="bench-hp">${ko ? 'KO' : `${card.currentHp}/${card.stats.maxHp}`}</span>
          </div>
        </button>
      `;
    })
    .join('');

  // Render Player bench with full card images (clickable to Tag In)
  const mustSwitch = !pActive || pActive.currentHp <= 0;
  $('player-bench-slot').innerHTML =
    pBench
      .map(({ card, idx }) => {
        const s = SPORTS[card.sport];
        const hpPct = Math.max(0, Math.round((card.currentHp / card.stats.maxHp) * 100));
        const canSwitch =
          !battle.over &&
          !battle.busy &&
          !battle.rollingDice &&
          battle.turn === 'player' &&
          (mustSwitch || battle.playerEnergy >= 1);
        const art = card.imageUrl
          ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />`
          : `<span aria-hidden="true">${s.icon}</span>`;
        const benchMatchup = cActive ? getTypeMatchup(card.sport, cActive.sport) : { mult: 1 };
        const matchupBadge =
          benchMatchup.mult > 1
            ? `<span class="bench-matchup-tag is-adv">▲ +25%</span>`
            : benchMatchup.mult < 1
            ? `<span class="bench-matchup-tag is-dis">▼ -20%</span>`
            : '';
        return `
          <button
            class="bench-card"
            style="--sport-color:${s.color}"
            data-switch-idx="${idx}"
            ${canSwitch ? '' : 'disabled'}
            type="button"
            title="${escapeHtml(card.benchPassive.name)}: ${escapeHtml(card.benchPassive.desc)}"
          >
            <div class="bench-art">
              ${art}
              <span class="bench-sport-dot">${s.icon}</span>
              ${matchupBadge}
              <span class="bench-tag-pill">${mustSwitch ? 'TAG IN' : 'TAG • END'}</span>
            </div>
            <div class="bench-meta">
              <span class="bench-name">${escapeHtml(card.name)}</span>
              <div class="bench-hp-mini"><div class="bench-hp-mini-fill" style="width:${hpPct}%"></div></div>
              <span class="bench-hp">${card.currentHp}/${card.stats.maxHp}</span>
            </div>
          </button>
        `;
      })
      .join('') +
    (pBench.length < 3
      ? `<div class="bench-card" style="opacity:0.45;border-style:dashed;justify-content:center;align-items:center;text-align:center;min-height:105px;cursor:default;"><span style="font-size:0.65rem;color:var(--muted);">Open Slot<br/>Draw from Deck</span></div>`
      : '');

  // Render Active Buffs (Bench Passives + Coach Buffs)
  const benchBonuses = getBenchBonuses(pBench.map((b) => b.card));
  const buffs = [];
  if (benchBonuses.atk > 0) buffs.push(`🏀 Bench +${Math.round(benchBonuses.atk * 100)}% ATK`);
  if (benchBonuses.def > 0) buffs.push(`🏈 Bench +${Math.round(benchBonuses.def * 100)}% DEF`);
  if (benchBonuses.crit > 0) buffs.push(`⚾ Bench +${Math.round(benchBonuses.crit * 100)}% Crit`);
  if (benchBonuses.aggro > 0) buffs.push(`🏒 Bench +${Math.round(benchBonuses.aggro * 100)}% Crit DMG`);
  if (battle.playerAtkBoost > 0) buffs.push(`🔥 Clutch +${Math.round(battle.playerAtkBoost * 100)}% ATK`);
  if (battle.playerShield > 0) buffs.push(`🛡️ Shield -${Math.round(battle.playerShield * 100)}% DMG`);

  const buffsHtml = buffs
    .map((b) => `<span class="buff-badge">${b}</span>`)
    .join('');
  $('active-buffs').innerHTML = buffsHtml;
  const modalBuffsEl = $('modal-buffs');
  if (modalBuffsEl) modalBuffsEl.innerHTML = buffsHtml;

  const modalEnergyEl = $('modal-energy-pill');
  if (modalEnergyEl) modalEnergyEl.textContent = `⚡ ${battle.playerEnergy} / 5`;

  const openAttackBtn = $('btn-open-attack');
  if (openAttackBtn) {
    const canOpen = !battle.over && !battle.busy && !battle.rollingDice && battle.turn === 'player' && !mustSwitch;
    openAttackBtn.disabled = !canOpen;
    openAttackBtn.textContent = mustSwitch
      ? '👆 Tag In a Bench Card or Draw'
      : battle.turn === 'player'
      ? `⚔️ Tap ${pActive ? pActive.name : 'Active Card'} to Attack / Coach`
      : '⏳ Opponent Turn...';
  }

  if (pActive) {
    $('attack-modal-title').textContent = `${SPORTS[pActive.sport].icon} ${pActive.name}`;
    $('attack-modal-sub').textContent = cActive
      ? `vs ${SPORTS[cActive.sport].icon} ${cActive.name} (${cActive.currentHp}/${cActive.stats.maxHp} HP)`
      : 'Choose your options and strike!';
  }

  // Guard optional dice-strip elements (merged into Attack & Roll button)
  const diceFaceEl = $('dice-face');
  if (diceFaceEl) {
    diceFaceEl.classList.toggle('is-rolling', battle.rollingDice);
  }

  // Ensure selectedMoveIdx points to an affordable move if possible
  if (pActive) {
    const selMove = pActive.moves[battle.selectedMoveIdx];
    if (!selMove || battle.playerEnergy < selMove.cost) {
      const firstAffordable = pActive.moves.findIndex((m) => m.cost <= battle.playerEnergy);
      battle.selectedMoveIdx = firstAffordable !== -1 ? firstAffordable : 0;
    }
  }

  // Render Moves (selectable inside Attack Command modal)
  const matchup = pActive && cActive ? getTypeMatchup(pActive.sport, cActive.sport) : { mult: 1 };
  const sColor = pActive ? SPORTS[pActive.sport].color : '#38bdf8';
  const activeMult = battle.pendingDiceRoll ? battle.pendingDiceRoll.mult : 1;
  $('move-buttons').innerHTML = pActive
    ? pActive.moves
        .map((move, idx) => {
          const disabled =
            battle.over ||
            battle.busy ||
            battle.rollingDice ||
            battle.turn !== 'player' ||
            mustSwitch ||
            battle.playerEnergy < move.cost;
          const isSelected = idx === battle.selectedMoveIdx && !disabled;
          const est = cActive
            ? estimateDamageRange({
                attacker: pActive,
                defender: cActive,
                move,
                attackerBench: pBench.map((b) => b.card),
                defenderBench: cBench.map((b) => b.card),
                atkBoost: battle.playerAtkBoost,
                defShield: battle.cpuShield,
              })
            : { min: move.power, max: move.power * 2, speedAdvantage: false };
          const powerText = battle.pendingDiceRoll
            ? `Est. ~${Math.round(est.min * activeMult)} DMG (${activeMult.toFixed(2)}x)`
            : `Est. ${est.min}–${est.max} DMG${est.speedAdvantage ? ' • ⚡+10% SPD' : ''}`;
          const matchupHtml =
            matchup.mult > 1
              ? `<span class="matchup-pill">▲ 1.25x Super Effective</span>`
              : matchup.mult < 1
              ? `<span class="matchup-pill is-resisted">▼ 0.8x Resisted</span>`
              : `<span class="move-meta">Neutral Matchup</span>`;

          return `
            <button
              class="move-btn ${isSelected ? 'is-selected' : ''}"
              style="--sport-color:${sColor}"
              data-move-idx="${idx}"
              ${disabled ? 'disabled' : ''}
              type="button"
            >
              <div class="move-head">
                <span class="move-name">${escapeHtml(move.name)}</span>
                <span class="move-cost">${move.cost} ⚡</span>
              </div>
              <span class="move-meta">${powerText}</span>
              ${matchupHtml}
            </button>
          `;
        })
        .join('')
    : '';

  const confirmBtn = $('btn-confirm-attack');
  if (confirmBtn) {
    const chosenMove = pActive?.moves[battle.selectedMoveIdx];
    const canLaunch =
      Boolean(chosenMove) &&
      !battle.over &&
      !battle.busy &&
      !battle.rollingDice &&
      battle.turn === 'player' &&
      !mustSwitch &&
      battle.playerEnergy >= chosenMove.cost;
    confirmBtn.disabled = !canLaunch;
    confirmBtn.textContent = '🎲 ATTACK & ROLL!';
  }

  // Render Coach Cards with Undo/Toggle support + Smart 1-Energy Attack Reserve Guard
  const coachShortTag = {
    timeout: '+35 HP',
    clutch_call: '+30% ATK',
    double_team: '-35% DMG',
    fresh_legs: '+2 ⚡',
  };
  const staged = battle.stagedCoachIds || [];
  const minMoveCost = pActive?.moves?.length ? Math.min(...pActive.moves.map((m) => m.cost)) : 1;

  $('coach-buttons').innerHTML = COACH_CARDS.map((card) => {
    const isStaged = staged.some((s) => s.id === card.id);
    const used = card.oncePerMatch && battle.usedFreshLegs && !isStaged;
    // Prevent spending your last Energy on a Coach Card if it would leave you unable to attack
    const wouldBlockAttack = card.cost > 0 && battle.playerEnergy - card.cost < minMoveCost;
    const disabled =
      battle.over ||
      battle.busy ||
      battle.turn !== 'player' ||
      mustSwitch ||
      (!isStaged && (used || battle.playerEnergy < card.cost || wouldBlockAttack));

    return `
      <button
        class="coach-btn ${isStaged ? 'is-staged' : ''}"
        data-coach-id="${card.id}"
        ${disabled ? 'disabled' : ''}
        type="button"
        title="${escapeHtml(isStaged ? `Tap to remove ${card.name} & refund ${card.cost}⚡` : wouldBlockAttack ? 'Need at least 2⚡ so you can still attack' : card.desc)}"
      >
        <span>${card.icon}</span>
        <strong>${escapeHtml(card.name)}</strong>
        <span class="coach-effect-tag">${isStaged ? '✕ Remove' : coachShortTag[card.id] || ''}</span>
        <span class="move-cost">${isStaged ? 'ACTIVE' : `${card.cost}⚡`}</span>
      </button>
    `;
  }).join('');

  $('btn-end-turn').disabled = battle.over || battle.busy || battle.turn !== 'player' || mustSwitch;
}

function triggerHitAnim(slotId) {
  const cardEl = $(slotId)?.querySelector('.athlete-card');
  if (!cardEl) return;
  cardEl.classList.remove('is-hit');
  void cardEl.offsetWidth;
  cardEl.classList.add('is-hit');
}

function animateDiceRoll(onComplete) {
  battle.rollingDice = true;
  renderBattle();

  const roll = rollAttackDie();
  const overlay = $('dice-toss-overlay');
  const arcEl = $('dice-arc');
  const cubeEl = $('dice-3d-cube');
  const shadowEl = $('dice-shadow');
  const bannerEl = $('dice-result-banner');

  // Reset classes & starting spin angle without transition
  overlay.hidden = false;
  arcEl.classList.remove('is-tossing');
  shadowEl.classList.remove('is-tossing');
  bannerEl.classList.remove('is-shown', 'is-max');
  bannerEl.textContent = '';

  cubeEl.style.transition = 'none';
  cubeEl.style.transform = 'rotateX(25deg) rotateY(35deg) rotateZ(0deg)';
  void cubeEl.offsetWidth;

  // Target rotation: 2 full spins + exact target face orientation
  const target = DICE_FACE_ROTATIONS[roll.face];
  const spinX = 720 + target.x;
  const spinY = 720 + target.y;

  cubeEl.style.transition = 'transform 0.92s cubic-bezier(0.14, 0.84, 0.28, 1)';
  arcEl.classList.add('is-tossing');
  shadowEl.classList.add('is-tossing');
  cubeEl.style.transform = `rotateX(${spinX}deg) rotateY(${spinY}deg)`;
  playDiceSfx('toss');

  // Show result banner as soon as die lands
  setTimeout(() => {
    playDiceSfx('land', roll.face);
    bannerEl.textContent =
      roll.face === 6
        ? `⚅ ROLLED 6 — 2.00x MAX HIT! 🔥`
        : `${DICE_GLYPHS[roll.face]} ROLLED ${roll.face} — ${roll.mult.toFixed(2)}x ATTACK`;
    bannerEl.classList.toggle('is-max', roll.face === 6);
    bannerEl.classList.add('is-shown');
  }, 880);

  // Dismiss overlay & pass result to game loop
  setTimeout(() => {
    overlay.hidden = true;
    battle.rollingDice = false;
    battle.lastDiceRoll = roll;
    onComplete(roll);
  }, 1550);
}

function openAttackModal() {
  if (!battle || battle.over || battle.busy || battle.turn !== 'player') return;
  const pActive = getActive('player');
  const cActive = getActive('cpu');
  if (!pActive || pActive.currentHp <= 0 || !cActive || cActive.currentHp <= 0) return;
  renderBattle();
  const dlg = $('attack-command-dialog');
  if (!dlg.open) dlg.showModal();
}

function handleManualDiceRoll() {
  if (!battle || battle.over || battle.busy || battle.rollingDice || battle.pendingDiceRoll) return;
  const dlg = $('attack-command-dialog');
  const wasOpen = dlg.open;
  if (wasOpen) dlg.close();
  animateDiceRoll((roll) => {
    battle.pendingDiceRoll = roll;
    battle.log = `🎲 You rolled a ${roll.face} (${roll.mult.toFixed(2)}x attack multiplier)! Choose your move.`;
    renderBattle();
    if (wasOpen && !battle.over) dlg.showModal();
  });
}

let activeClashDismiss = null;

function playCardClashAnimation({ attacker, defender, move, result, onDone }) {
  // Never overlap two clash overlays — cleanly finish any prior clash first
  if (activeClashDismiss) {
    activeClashDismiss();
  }
  const overlay = $('clash-overlay');
  const headlineEl = $('clash-headline');
  const leftEl = $('clash-attacker');
  const rightEl = $('clash-defender');
  const burstEl = $('clash-impact-burst');
  const metricsEl = $('clash-metrics');
  const hintEl = $('clash-dismiss-hint');
  const b = result.breakdown;

  const boostWord =
    b.totalBoostPct > 0
      ? `+${b.totalBoostPct}% STRONGER HIT!`
      : b.totalBoostPct < 0
      ? `${b.totalBoostPct}% RESISTED HIT`
      : `BASE POWER HIT`;

  headlineEl.textContent = `${move.name.toUpperCase()} • ${boostWord}`;
  leftEl.innerHTML = renderCardMarkup(attacker, { currentHp: attacker.currentHp });
  rightEl.innerHTML = renderCardMarkup(defender, { currentHp: defender.currentHp });
  burstEl.textContent = `💥 -${result.damage} HP${result.isCrit ? ' CRIT!' : ''}`;

  const chips = [
    `<span class="metric-chip">Base ${b.basePower}</span>`,
    `<span class="metric-chip ${b.diceBonusPct > 0 ? 'is-gold' : ''}">🎲 Die (${result.diceRoll.face}): ${b.diceBonusPct >= 0 ? '+' : ''}${b.diceBonusPct}%</span>`,
  ];
  if (b.typeBonusPct !== 0) {
    chips.push(
      `<span class="metric-chip ${b.typeBonusPct > 0 ? 'is-pos' : 'is-neg'}">${SPORTS[attacker.sport].icon} vs ${SPORTS[defender.sport].icon}: ${b.typeBonusPct > 0 ? '+' : ''}${b.typeBonusPct}%</span>`
    );
  }
  if (b.speedBonusPct > 0) {
    chips.push(`<span class="metric-chip is-pos">⚡ Fast Break SPD: +${b.speedBonusPct}%</span>`);
  }
  if (b.benchBonusPct > 0) {
    chips.push(`<span class="metric-chip is-pos">🏟️ Bench: +${b.benchBonusPct}%</span>`);
  }
  if (b.coachBonusPct > 0) {
    chips.push(`<span class="metric-chip is-pos">🔥 Coach: +${b.coachBonusPct}%</span>`);
  }
  if (b.teamStackTeam) {
    chips.push(`<span class="metric-chip is-pos">🤝 ${escapeHtml(b.teamStackTeam)} Stack: +10%</span>`);
  }
  if (b.hotHandPct > 0) {
    chips.push(`<span class="metric-chip is-gold">🔥 Hot Hand: +${b.hotHandPct}%</span>`);
  }
  if (b.critBonusPct > 0) {
    chips.push(`<span class="metric-chip is-gold">💥 Crit: +${b.critBonusPct}%</span>`);
  }
  if (b.defenseMitigationPct > 0) {
    chips.push(`<span class="metric-chip is-neg">🛡️ DEF: -${b.defenseMitigationPct}%</span>`);
  }
  chips.push(`<span class="metric-chip is-gold">= ${result.damage} DMG</span>`);
  metricsEl.innerHTML = chips.join('');

  overlay.hidden = false;
  leftEl.classList.remove('is-smacking');
  rightEl.classList.remove('is-smacked');
  burstEl.classList.remove('is-pop');
  void leftEl.offsetWidth;

  leftEl.classList.add('is-smacking');
  rightEl.classList.add('is-smacked');
  burstEl.classList.add('is-pop');

  const startHp = defender.currentHp;
  const endHp = Math.max(0, startHp - result.damage);
  const maxHp = defender.stats.maxHp;

  let hpAnimFrame = null;
  const sfxTimer = setTimeout(() => {
    playDiceSfx('smack');

    // Animate defender HP bar & counter draining smoothly on impact
    const hpFill = rightEl.querySelector('.hp-fill');
    const hpValueEl = rightEl.querySelector('.hp-labels span:last-child');
    if (hpFill) {
      const endPct = Math.max(0, Math.min(100, Math.round((endHp / maxHp) * 100)));
      hpFill.style.width = `${endPct}%`;
      hpFill.classList.toggle('is-low', endPct <= 25);
      hpFill.classList.toggle('is-mid', endPct > 25 && endPct <= 55);
    }
    if (hpValueEl) {
      const duration = 550;
      const startTime = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - startTime) / duration);
        const currentVal = Math.round(startHp + (endHp - startHp) * t);
        hpValueEl.textContent = currentVal === 0 && t === 1 ? `0 / ${maxHp} • KO!` : `${currentVal} / ${maxHp}`;
        if (t < 1) {
          hpAnimFrame = requestAnimationFrame(step);
        }
      };
      hpAnimFrame = requestAnimationFrame(step);
    }
  }, 480);

  let remaining = 30;
  hintEl.textContent = `Tap anywhere to continue • Auto-closes in ${remaining}s`;

  let closed = false;
  const countdownInterval = setInterval(() => {
    remaining -= 1;
    if (remaining > 0) {
      hintEl.textContent = `Tap anywhere to continue • Auto-closes in ${remaining}s`;
    }
  }, 1000);

  const autoCloseTimer = setTimeout(() => {
    dismiss();
  }, 30000);

  function dismiss() {
    if (closed) return;
    closed = true;
    overlay.onclick = null;
    clearTimeout(sfxTimer);
    if (hpAnimFrame) cancelAnimationFrame(hpAnimFrame);
    clearTimeout(autoCloseTimer);
    clearInterval(countdownInterval);
    activeClashDismiss = null;
    overlay.hidden = true;
    onDone();
  }

  overlay.onclick = () => dismiss();
  activeClashDismiss = dismiss;
}

function executePlayerMove(moveIdx, diceRoll) {
  const pActive = getActive('player');
  const cActive = getActive('cpu');
  const move = pActive.moves[moveIdx];
  if (!move || battle.playerEnergy < move.cost) return;

  battle.busy = true;
  battle.playerEnergy -= move.cost;
  battle.pendingDiceRoll = null;
  const result = resolveAttack({
    attacker: pActive,
    defender: cActive,
    move,
    attackerBench: getBench('player').map((b) => b.card),
    defenderBench: getBench('cpu').map((b) => b.card),
    atkBoost: battle.playerAtkBoost,
    defShield: battle.cpuShield,
    diceRoll,
    overtime: isSuddenDeathOT(),
    hotHand: isCardHotHand(pActive.id),
  });

  battle.playerAtkBoost = 0;
  battle.cpuShield = 0;

  // Commit any staged Coach Cards to Friend right before executing the attack
  if (friendMode && friendClient?.isConnected && battle.stagedCoachIds?.length) {
    for (const s of battle.stagedCoachIds) {
      friendClient.send({ type: 'ACTION_COACH', coachId: s.id });
    }
  }
  battle.stagedCoachIds = [];

  if (friendMode && friendClient?.isConnected) {
    friendClient.send({ type: 'ACTION_ATTACK', moveIdx, diceRoll, result });
  }

  playCardClashAnimation({
    attacker: pActive,
    defender: cActive,
    move,
    result,
    onDone: () => {
      cActive.currentHp = Math.max(0, cActive.currentHp - result.damage);
      triggerHaptic(result.isCrit || result.diceRoll.face === 6 ? [30, 20, 70] : 40);
      if (result.isCrit || result.diceRoll.face === 6) triggerBoardCritShake();

      // Track match MVP & Daily Bounty progress
      if (battle.matchStats) {
        battle.matchStats.dmgByCard[pActive.id] = (battle.matchStats.dmgByCard[pActive.id] || 0) + result.damage;
        if (result.damage > battle.matchStats.maxHit) battle.matchStats.maxHit = result.damage;
      }
      if (result.matchup.mult > 1) recordBountyProgress('superEffective', 1);
      if (result.isCrit || result.diceRoll.face === 6) recordBountyProgress('bigRolls', 1);

      const tags = [];
      if (result.matchup.mult > 1) tags.push('Super Effective!');
      if (result.matchup.mult < 1) tags.push('Resisted');
      if (result.isCrit) tags.push('CRITICAL HIT!');

      battle.log = `🎲(${result.diceRoll.face} → +${result.breakdown.diceBonusPct}%) ${pActive.name} hit with ${move.name} for ${result.damage} DMG (${result.breakdown.totalBoostPct >= 0 ? '+' : ''}${result.breakdown.totalBoostPct}% power)! ${tags.join(' ')}`.trim();
      renderBattle();
      triggerHitAnim('cpu-active-slot');
      spawnFloatingText('cpu-active-slot', `-${result.damage}${result.isCrit ? ' CRIT!' : ''}`);

      if (cActive.currentHp <= 0) {
        battle.playerTrophies.push(cActive);
        battle.cpuGrave.push(cActive);
        if (battle.matchStats) {
          battle.matchStats.kosByCard[pActive.id] = (battle.matchStats.kosByCard[pActive.id] || 0) + 1;
        }
        recordBountyProgress('trophies', 1);
        battle.log += ` 🏆 Captured ${cActive.name} as Trophy #${battle.playerTrophies.length}!`;

        if (battle.playerTrophies.length >= TROPHIES_TO_WIN) {
          battle.cpuActive = null;
          finishMatch(true);
          return;
        }
        if (friendMode) {
          // Friend chooses their own replacement on their turn
          battle.cpuActive = null;
          battle.log += ` Waiting for Friend to tag in a replacement...`;
        } else if (battle.cpuBench.length > 0) {
          // Smarter CPU: pick the bench athlete with the best type matchup & OVR against the player's active card
          let bestIdx = 0;
          let bestVal = -Infinity;
          battle.cpuBench.forEach((cand, i) => {
            const mult = getTypeMatchup(cand.sport, pActive.sport).mult;
            const score = mult * 100 + (cand.ovr || 60);
            if (score > bestVal) {
              bestVal = score;
              bestIdx = i;
            }
          });
          battle.cpuActive = battle.cpuBench.splice(bestIdx, 1)[0];
          if (battle.cpuDeck.length > 0) {
            battle.cpuBench.push(battle.cpuDeck.shift());
            if (battle.cpuDeck.length === 0) {
              battle.log += ` CPU ran out of cards in its deck!`;
              finishMatch(true, 'deckout');
              return;
            }
          }
          battle.log += ` CPU counters with ${battle.cpuActive.name} & draws to bench!`;
        } else if (battle.cpuDeck.length > 0) {
          battle.cpuActive = battle.cpuDeck.shift();
          if (battle.cpuDeck.length === 0) {
            battle.log += ` CPU ran out of cards in its deck!`;
            finishMatch(true, 'deckout');
            return;
          }
          battle.log += ` CPU draws ${battle.cpuActive.name} into Active!`;
        } else {
          battle.cpuActive = null;
          finishMatch(true, 'deckout');
          return;
        }
        renderBattle();
      }

      endPlayerTurn();
    },
  });
}

function handlePlayerMove(moveIdx) {
  const pActive = getActive('player');
  const move = pActive.moves[moveIdx];
  if (!move || battle.playerEnergy < move.cost) return;

  if (battle.pendingDiceRoll) {
    executePlayerMove(moveIdx, battle.pendingDiceRoll);
  } else {
    animateDiceRoll((roll) => {
      executePlayerMove(moveIdx, roll);
    });
  }
}

function commitStagedCoachCardsToFriend() {
  if (friendMode && friendClient?.isConnected && battle?.stagedCoachIds?.length) {
    for (const s of battle.stagedCoachIds) {
      friendClient.send({ type: 'ACTION_COACH', coachId: s.id });
    }
  }
  if (battle) battle.stagedCoachIds = [];
}

function handleCoachCard(coachId) {
  const card = COACH_CARDS.find((c) => c.id === coachId);
  const pActive = getActive('player');
  if (!card || !pActive) return;

  if (!battle.stagedCoachIds) battle.stagedCoachIds = [];
  const existingIdx = battle.stagedCoachIds.findIndex((s) => s.id === coachId);
  const minMoveCost = pActive.moves?.length ? Math.min(...pActive.moves.map((m) => m.cost)) : 1;

  // Toggle OFF (Remove / Undo) if already staged this turn!
  if (existingIdx !== -1) {
    const entry = battle.stagedCoachIds[existingIdx];
    // Prevent undoing Fresh Legs if it would leave you with less than minMoveCost Energy
    if (card.effect === 'energy' && battle.playerEnergy - entry.energyDelta < minMoveCost) {
      battle.log = `Remove other Coach Cards first before undoing Fresh Legs.`;
      renderBattle();
      return;
    }
    battle.stagedCoachIds.splice(existingIdx, 1);
    battle.playerEnergy = Math.min(5, battle.playerEnergy + card.cost);
    if (card.effect === 'heal') {
      pActive.currentHp = Math.max(1, pActive.currentHp - entry.healed);
    } else if (card.effect === 'boost_atk') {
      battle.playerAtkBoost = Math.max(0, +(battle.playerAtkBoost - card.value).toFixed(4));
    } else if (card.effect === 'shield') {
      battle.playerShield = Math.max(0, +(battle.playerShield - entry.shieldDelta).toFixed(4));
    } else if (card.effect === 'energy') {
      battle.usedFreshLegs = false;
      battle.playerEnergy = Math.max(0, battle.playerEnergy - entry.energyDelta);
    }
    triggerHaptic(10);
    battle.log = `↩️ Removed ${card.name} & refunded ${card.cost}⚡.`;
    renderBattle();
    return;
  }

  // Sudden Death Overtime (5–5 Trophies): Timeout healing is disabled!
  if (card.effect === 'heal' && isSuddenDeathOT()) {
    battle.log = '🚨 Sudden Death Overtime (5–5): Timeout healing is disabled!';
    renderBattle();
    return;
  }

  // Guard: never spend Energy on a Coach Card if it leaves < 1 Energy to attack
  if (card.cost > 0 && battle.playerEnergy - card.cost < minMoveCost) return;
  if (battle.playerEnergy < card.cost) return;

  battle.playerEnergy -= card.cost;
  triggerHaptic(15);

  const stagedEntry = { id: card.id, healed: 0, shieldDelta: 0, energyDelta: 0 };
  if (card.effect === 'heal') {
    const before = pActive.currentHp;
    pActive.currentHp = Math.min(pActive.stats.maxHp, pActive.currentHp + card.value);
    stagedEntry.healed = pActive.currentHp - before;
    battle.log = `⏱️ Timeout staged! +${stagedEntry.healed} HP (tap again to remove).`;
    spawnFloatingText('player-active-slot', `+${stagedEntry.healed} HP`, true);
  } else if (card.effect === 'boost_atk') {
    battle.playerAtkBoost = +(battle.playerAtkBoost + card.value).toFixed(4);
    battle.log = `🔥 Clutch Play staged! +${Math.round(battle.playerAtkBoost * 100)}% total ATK (tap again to remove).`;
  } else if (card.effect === 'shield') {
    const before = battle.playerShield;
    battle.playerShield = Math.min(0.6, +(battle.playerShield + card.value).toFixed(4));
    stagedEntry.shieldDelta = +(battle.playerShield - before).toFixed(4);
    battle.log = `🛡️ Double Team staged! -${Math.round(battle.playerShield * 100)}% incoming DMG (tap again to remove).`;
  } else if (card.effect === 'energy') {
    const before = battle.playerEnergy;
    battle.usedFreshLegs = true;
    battle.playerEnergy = Math.min(5, battle.playerEnergy + card.value);
    stagedEntry.energyDelta = battle.playerEnergy - before;
    battle.log = `⚡ Fresh Legs staged! +${stagedEntry.energyDelta} ⚡ (tap again to remove).`;
    spawnFloatingText('player-active-slot', `+${stagedEntry.energyDelta} ⚡`, true);
  }

  battle.stagedCoachIds.push(stagedEntry);
  renderBattle();
}

function handleSwitch(benchIdx) {
  const pActive = getActive('player');
  const nextCard = battle.playerBench[benchIdx];
  if (!nextCard) return;

  const freeSwitch = !pActive || pActive.currentHp <= 0;
  if (!freeSwitch && battle.playerEnergy < 1) return;
  if (!freeSwitch) battle.playerEnergy -= 1;

  battle.playerBench.splice(benchIdx, 1);
  if (pActive && pActive.currentHp > 0) {
    battle.playerBench.push(pActive);
  }
  battle.playerActive = nextCard;
  battle.usedCardIds.add(nextCard.id);
  battle.pendingDiceRoll = null;

  if (!freeSwitch) {
    commitStagedCoachCardsToFriend();
  }
  if (friendMode && friendClient?.isConnected) {
    friendClient.send({ type: 'ACTION_TAG', benchIdx, freeSwitch });
  }

  if (freeSwitch) {
    battle.log = `Tagged in ${nextCard.name}!${battle.playerBench.length < 3 && battle.playerDeck.length > 0 ? ' Tap your Deck to draw to bench!' : ''}`;
    renderBattle();
  } else {
    // Tactical Tag-In grants an automatic Coaching Assist (+25% next attack & +1 Energy)
    battle.playerAtkBoost = +(battle.playerAtkBoost + 0.25).toFixed(4);
    battle.playerEnergy = Math.min(5, battle.playerEnergy + 1);
    recordBountyProgress('coachBoosts', 1);
    spawnFloatingText('player-active-slot', '+25% COACH ASSIST!', true);
    battle.log = `🔄 Tagged in ${nextCard.name} → +25% Coaching Assist & +1⚡! Turn ended.`;
    renderBattle();
    endPlayerTurn();
  }
}

function handleDrawToBench() {
  if (!battle || battle.over || battle.busy || battle.turn !== 'player') return;
  if (battle.playerDeck.length === 0) {
    finishMatch(false, 'deckout');
    return;
  }

  const drawn = battle.playerDeck.shift();

  // Coach Trading Card pulled from deck -> Instant 2x Coaching Assist!
  if (drawn.cardType === 'coach') {
    battle.playerGrave.unshift(drawn);
    battle.playerAtkBoost += 0.50;
    battle.playerEnergy = Math.min(5, battle.playerEnergy + 2);
    recordBountyProgress('coachBoosts', 1);
    battle.log = `📋 Pulled ${drawn.name} (Coach Card)! Instant 2× Coaching Assist (+50% next attack & +2 ⚡)! Tap Deck again to draw a player.`;
    if (friendMode && friendClient?.isConnected) {
      friendClient.send({ type: 'ACTION_DRAW' });
    }
    playDiceSfx('land', 6);
    if (battle.playerDeck.length === 0) {
      finishMatch(false, 'deckout');
      return;
    }
    renderBattle();
    return;
  }

  battle.usedCardIds.add(drawn.id);

  if (!battle.playerActive || battle.playerActive.currentHp <= 0) {
    battle.playerActive = drawn;
    battle.log = `🂠 Drew ${drawn.name} from your deck straight into Active!`;
  } else if (battle.playerBench.length < 3) {
    battle.playerBench.push(drawn);
    battle.log = `🂠 Pulled ${drawn.name} from your deck onto the Bench! (${battle.playerDeck.length} left in deck)`;
  }
  if (friendMode && friendClient?.isConnected) {
    friendClient.send({ type: 'ACTION_DRAW' });
  }
  playDiceSfx('coin');
  if (battle.playerDeck.length === 0) {
    finishMatch(false, 'deckout');
    return;
  }
  renderBattle();
}

function handleMillForCoachBoost() {
  if (!battle || battle.over || battle.busy || battle.turn !== 'player') return;
  if (battle.playerDeck.length < 2) return;

  const discarded1 = battle.playerDeck.shift();
  const discarded2 = battle.playerDeck.shift();
  battle.playerGrave.unshift(discarded2, discarded1);

  battle.playerAtkBoost += 0.25;
  battle.playerEnergy = Math.min(5, battle.playerEnergy + 1);
  recordBountyProgress('coachBoosts', 1);
  battle.log = `🚪 Sent ${discarded1.name} & ${discarded2.name} to the Locker Room → Coaching Boost! (+25% next attack & +1 ⚡)`;
  if (friendMode && friendClient?.isConnected) {
    friendClient.send({ type: 'ACTION_MILL' });
  }
  playDiceSfx('land', 5);
  if (battle.playerDeck.length === 0) {
    finishMatch(false, 'deckout');
    return;
  }
  renderBattle();
}

function openGraveyardModal() {
  if (!battle) return;
  const listEl = $('grave-list');
  if (battle.playerGrave.length === 0) {
    listEl.innerHTML = `<p class="muted">No athletes in the Locker Room yet.</p>`;
  } else {
    listEl.innerHTML = battle.playerGrave
      .map((card) => {
        const s = SPORTS[card.sport];
        return `
          <div class="grave-item">
            ${card.imageUrl ? `<img src="${card.imageUrl}" alt="${escapeHtml(card.name)}" />` : `<span>${s.icon}</span>`}
            <div>
              <strong>${escapeHtml(card.name)}</strong>
              <div class="card-sub">${s.icon} ${s.name} • OVR ${card.ovr}</div>
            </div>
          </div>
        `;
      })
      .join('');
  }
  $('grave-dialog').showModal();
}

function endPlayerTurn() {
  if (battle.over) return;
  commitStagedCoachCardsToFriend();
  battle.turn = 'cpu';
  battle.busy = true;
  resetTurnTimer();
  renderBattle();

  if (friendMode && friendClient?.isConnected) {
    battle.log = `Waiting for Friend's move...`;
    renderBattle();
    return;
  }

  cpuTurnTimer = setTimeout(() => {
    cpuTurnTimer = null;
    runCpuTurn();
  }, 750);
}

function runCpuTurn() {
  if (!battle || battle.over) return;
  const ot = isSuddenDeathOT();
  battle.cpuEnergy = Math.min(5, battle.cpuEnergy + (ot ? 2 : 1));
  const cActive = getActive('cpu');
  const pActive = getActive('player');

  // Smarter CPU: tactically tag out of a resisted 0.8x matchup if a 1.25x Super Effective counter sits on the bench
  if (cActive && pActive && battle.cpuBench.length > 0) {
    const curMult = getTypeMatchup(cActive.sport, pActive.sport).mult;
    const counterIdx = battle.cpuBench.findIndex((b) => getTypeMatchup(b.sport, pActive.sport).mult > 1);
    if (curMult < 1 && counterIdx !== -1 && Math.random() < 0.55) {
      const incoming = battle.cpuBench.splice(counterIdx, 1)[0];
      battle.cpuBench.push(cActive);
      battle.cpuActive = incoming;
      battle.cpuAtkBoost += 0.25;
      battle.cpuEnergy = Math.min(5, battle.cpuEnergy + 1);
      battle.log = `🔄 CPU tactically tagged in ${incoming.name} (Type Counter +25% Assist & +1⚡)!`;
      battle.turn = 'player';
      battle.busy = false;
      battle.playerEnergy = Math.min(5, battle.playerEnergy + (ot ? 2 : 1));
      resetTurnTimer();
      renderBattle();
      return;
    }
  }

  // Smarter CPU AI: heal when below 40% HP (disabled in Sudden Death OT), or boost before signature move
  if (!ot && cActive && cActive.currentHp / cActive.stats.maxHp < 0.4 && battle.cpuEnergy >= 2) {
    battle.cpuEnergy -= 1;
    cActive.currentHp = Math.min(cActive.stats.maxHp, cActive.currentHp + 35);
    spawnFloatingText('cpu-active-slot', '+35 HP', true);
  } else if (battle.cpuEnergy >= 3 && battle.cpuAtkBoost === 0) {
    battle.cpuEnergy -= 1;
    battle.cpuAtkBoost += 0.30;
  }

  // Pick strongest affordable move
  const affordable = cActive.moves.filter((m) => m.cost <= battle.cpuEnergy);
  const move = affordable.length > 0 ? affordable[affordable.length - 1] : null;

  if (!move) {
    battle.log = `CPU passes to save Energy.`;
    battle.turn = 'player';
    battle.busy = false;
    battle.playerEnergy = Math.min(5, battle.playerEnergy + (ot ? 2 : 1));
    renderBattle();
  } else {
    battle.cpuEnergy -= move.cost;
    const cpuRoll = rollAttackDie();
    battle.lastDiceRoll = cpuRoll;
    const result = resolveAttack({
      attacker: cActive,
      defender: pActive,
      move,
      attackerBench: getBench('cpu').map((b) => b.card),
      defenderBench: getBench('player').map((b) => b.card),
      atkBoost: battle.cpuAtkBoost,
      defShield: battle.playerShield,
      diceRoll: cpuRoll,
      overtime: ot,
      hotHand: isCardHotHand(cActive.id),
    });
    battle.cpuAtkBoost = 0;
    battle.playerShield = 0;

    playCardClashAnimation({
      attacker: cActive,
      defender: pActive,
      move,
      result,
      onDone: () => {
        pActive.currentHp = Math.max(0, pActive.currentHp - result.damage);

        const critTxt = result.isCrit ? ' CRITICAL!' : '';
        const effTxt = result.matchup.mult > 1 ? ' Super Effective!' : '';
        battle.log = `🎲(${cpuRoll.face} → +${result.breakdown.diceBonusPct}%) CPU's ${cActive.name} hit with ${move.name} for ${result.damage} DMG!${effTxt}${critTxt}`;
        renderBattle();
        triggerHitAnim('player-active-slot');

        if (pActive.currentHp <= 0) {
          battle.cpuTrophies.push(pActive);
          battle.playerGrave.unshift(pActive);
          battle.playerActive = null;

          if (
            battle.cpuTrophies.length >= TROPHIES_TO_WIN ||
            (battle.playerBench.length === 0 && battle.playerDeck.length === 0)
          ) {
            finishMatch(false);
            return;
          }
          battle.log += ` ${pActive.name} headed to the Locker Room (CPU Trophy #${battle.cpuTrophies.length})! Tag in a Bench player or Draw from Deck.`;
        }

        battle.turn = 'player';
        battle.busy = false;
        battle.playerEnergy = Math.min(5, battle.playerEnergy + (isSuddenDeathOT() ? 2 : 1));
        if (isSuddenDeathOT()) {
          battle.log = `🚨 SUDDEN DEATH OVERTIME (5–5)! +2⚡/turn · +15% Crit · No Healing!`;
        }
        resetTurnTimer();
        renderBattle();
      },
    });
  }
}

function finishMatch(playerWon, reason = 'trophies') {
  battle.over = true;
  battle.busy = false;
  stopTurnTimer();
  rematchRequestedByMe = false;
  rematchRequestedByFriend = false;

  const outcome = recordMatchOutcome({
    playerWon,
    trophiesCaptured: battle.playerTrophies.length,
  });
  if (friendMode) {
    if (playerWon) friendSeriesScore.me += 1;
    else friendSeriesScore.friend += 1;
  }
  const xpGain = (playerWon ? 50 : 20) + outcome.streakBonusXp;
  const xpResult = awardXpToCards([...battle.usedCardIds], xpGain);
  roster = xpResult.roster;
  renderBattle();

  // Compute Match MVP & Level-Up Box Score
  const mvpBox = $('result-mvp-box');
  if (mvpBox) {
    const dmgMap = battle.matchStats?.dmgByCard || {};
    const koMap = battle.matchStats?.kosByCard || {};
    let mvpCard = null;
    let bestScore = -1;
    for (const s of xpResult.summary) {
      const score = (dmgMap[s.id] || 0) + (koMap[s.id] || 0) * 60;
      if (score > bestScore) {
        bestScore = score;
        mvpCard = s;
      }
    }

    const parts = [];
    if (mvpCard) {
      const mvpDmg = dmgMap[mvpCard.id] || 0;
      const mvpKos = koMap[mvpCard.id] || 0;
      parts.push(`
        <div class="mvp-banner">
          ${mvpCard.imageUrl ? `<img src="${mvpCard.imageUrl}" alt="${escapeHtml(mvpCard.name)}" />` : `<span>🏆</span>`}
          <div>
            <strong>⭐ Match MVP: ${escapeHtml(mvpCard.name)}</strong>
            <div class="card-sub">${mvpDmg} Total DMG • ${mvpKos} KOs • Biggest Hit: ${battle.matchStats?.maxHit || 0} • +${outcome.ptsEarned} Pts</div>
            ${friendMode ? `<div class="card-sub" style="color:#38bdf8;font-weight:700;">🤝 Friend Series: You ${friendSeriesScore.me} – ${friendSeriesScore.friend} Friend</div>` : ''}
          </div>
        </div>
      `);
    }

    if (xpResult.summary.some((s) => s.leveledUp)) {
      playDiceSfx('land', 6);
      triggerHaptic([25, 30, 60]);
    }

    for (const s of xpResult.summary.slice(0, 4)) {
      const pct = s.newXp % 100 === 0 && s.newXp > 0 ? 100 : s.newXp % 100;
      parts.push(`
        <div class="xp-row">
          <div class="xp-row-top">
            <span><strong>${escapeHtml(s.name)}</strong> (Lv.${s.newLevel})</span>
            <span>${s.leveledUp ? `<span class="lvl-up-pill">⬆️ LEVEL UP!</span>` : `+${xpGain} XP (${pct}/100)`}</span>
          </div>
          <div class="xp-bar-track"><div class="xp-bar-fill" style="width:${pct}%"></div></div>
        </div>
      `);
    }
    mvpBox.innerHTML = parts.join('');
  }

  $('btn-dialog-rematch').disabled = false;
  $('btn-dialog-rematch').textContent = friendMode ? 'Request Rematch' : 'Play Again';
  $('result-icon').textContent = playerWon ? '🏆' : reason === 'deckout' ? '🂠' : '💪';
  const oppWord = friendMode ? 'Friend' : 'CPU';
  if (reason === 'deckout') {
    $('result-title').textContent = playerWon ? `${oppWord} Deck-Out Victory!` : 'Deck-Out Loss!';
    $('result-desc').textContent = playerWon
      ? `${oppWord} ran through all 20 cards in their deck! (+${xpGain} XP${outcome.streakBonusXp ? ' incl. Hot Streak!' : ''})`
      : `You ran through all 20 cards in your deck — automatic loss! Your fielded athletes still earned +${xpGain} XP.`;
  } else {
    $('result-title').textContent = playerWon ? '6-Trophy Victory!' : `${oppWord} Wins!`;
    $('result-desc').textContent = playerWon
      ? `You collected ${battle.playerTrophies.length} Trophies! Streak: ${outcome.profile.currentStreak}W (+${xpGain} XP)`
      : `${oppWord} reached ${battle.cpuTrophies.length} Trophies first. Your fielded athletes still earned +${xpGain} XP.`;
  }
  $('result-dialog').showModal();
}

// --- Scanner Controller ---
function renderScanSportSelector() {
  $('scan-sport-selector').innerHTML = Object.values(SPORTS)
    .map(
      (s) => `
      <button
        type="button"
        class="sport-choice ${s.id === scanSport ? 'is-selected' : ''}"
        style="--sport-color:${s.color}"
        data-scan-sport="${s.id}"
      >
        <span>${s.icon}</span>
        <span>${s.name}</span>
      </button>
    `
    )
    .join('');

  const fields = SPORTS[scanSport].statFields;
  $('dynamic-stat-fields').innerHTML = fields
    .map(
      (f) => `
      <label class="field">
        <span>${f.label} (${f.full})</span>
        <input
          type="number"
          step="any"
          data-stat-key="${f.key}"
          placeholder="${f.placeholder}"
          value="${f.placeholder}"
          ${manualOverrideUnlocked ? '' : 'readonly'}
        />
      </label>
    `
    )
    .join('');

  updateLiveCardPreview();
}

let scanVerificationSource = null; // 'career_db' | 'back_ocr' | null
let careerSportFilter = 'all';
let frontOcrToken = 0;

function updateScanVerificationBadge() {
  const badge = $('scan-verified-badge');
  if (!badge) return;
  if (scanVerified && !manualOverrideUnlocked) {
    badge.hidden = false;
    badge.textContent =
      scanVerificationSource === 'career_db' ? '✅ Verified Career Stats' : '✅ Verified Back Scan';
    badge.style.color = '#86efac';
  } else if (manualOverrideUnlocked) {
    badge.hidden = false;
    badge.textContent = '⚠️ Manual (Unverified)';
    badge.style.color = '#fde047';
  } else {
    badge.hidden = true;
  }
}

function collectScanCard() {
  if (scanCardType === 'coach') {
    return createCoachTradingCard({
      name: $('input-name').value.trim() || 'Head Coach',
      sport: scanSport,
      team: $('input-team').value.trim() || 'Coaching Staff',
      year: $('input-year').value.trim() || '2024',
      imageUrl: scanFrontImageUrl,
    });
  }

  const rawStats = {};
  document.querySelectorAll('#dynamic-stat-fields input[data-stat-key]').forEach((inp) => {
    const val = parseFloat(inp.value);
    if (Number.isFinite(val)) rawStats[inp.dataset.statKey] = val;
  });

  const card = translateStatsToCard({
    name: $('input-name').value.trim() || 'Scanned Athlete',
    sport: scanSport,
    team: $('input-team').value.trim() || 'Custom Deck',
    position: $('input-pos').value.trim() || 'STAR',
    year: $('input-year').value.trim() || '2024',
    rawStats,
    imageUrl: scanFrontImageUrl,
  });
  card.verified = Boolean(scanVerified && !manualOverrideUnlocked);
  card.verificationSource = card.verified ? scanVerificationSource || 'back_ocr' : 'manual';
  card.scanHash = card.verified ? scanFingerprint : null;
  if (scanBackImageUrl) card.backImageUrl = scanBackImageUrl;
  return card;
}

function updateLiveCardPreview() {
  const card = collectScanCard();
  const badgeText = card.verified
    ? `${card.verificationSource === 'career_db' ? '✅ Career' : '✅ Verified'} • OVR ${card.ovr}`
    : manualOverrideUnlocked
    ? `⚠️ Manual • OVR ${card.ovr}`
    : `OVR ${card.ovr}`;
  $('live-card-preview').innerHTML = renderCardMarkup(card, { showHp: false, badgeText });
}

function applyParsedStats(text, forceSport = null) {
  const parsed = parseStatLine(text, forceSport);
  if (parsed.sport && parsed.sport !== scanSport) {
    scanSport = parsed.sport;
    renderScanSportSelector();
  }
  if (parsed.detectedName && !$('input-name').value.trim()) {
    $('input-name').value = parsed.detectedName;
  }
  if (parsed.detectedYear) {
    $('input-year').value = parsed.detectedYear;
  }
  for (const [key, val] of Object.entries(parsed.rawStats)) {
    const inp = document.querySelector(`#dynamic-stat-fields input[data-stat-key="${key}"]`);
    if (inp) inp.value = val;
  }
  updateLiveCardPreview();
  return parsed;
}

let wizardStep = 1;

function stopScannerCamera() {
  if (activeLiveScanner) {
    activeLiveScanner.stop();
    activeLiveScanner = null;
  }
  if (activeStream) {
    stopCamera(activeStream);
    activeStream = null;
  }
  const v1 = $('wiz-video-1');
  const v2 = $('wiz-video-2');
  if (v1) v1.hidden = true;
  if (v2) v2.hidden = true;
  if ($('wiz-overlay-1')) $('wiz-overlay-1').hidden = true;
  if ($('wiz-overlay-2')) $('wiz-overlay-2').hidden = true;
  if ($('wiz-hud-1')) $('wiz-hud-1').hidden = true;
  if ($('wiz-hud-2')) $('wiz-hud-2').hidden = true;
  if ($('btn-wiz-auto-1')) $('btn-wiz-auto-1').hidden = true;
  if ($('btn-wiz-auto-2')) $('btn-wiz-auto-2').hidden = true;
  if ($('wiz-guide-1')) $('wiz-guide-1').hidden = true;
  if ($('wiz-guide-2')) $('wiz-guide-2').hidden = true;
  if ($('btn-wiz-front-snap')) $('btn-wiz-front-snap').hidden = true;
  if ($('btn-wiz-back-snap')) $('btn-wiz-back-snap').hidden = true;
  if ($('btn-wiz-front-cam')) $('btn-wiz-front-cam').hidden = false;
  if ($('btn-wiz-back-cam')) $('btn-wiz-back-cam').hidden = false;
}

function setWizardStep(stepNum) {
  stopScannerCamera();
  wizardStep = stepNum;
  $('wiz-step-1').hidden = stepNum !== 1;
  $('wiz-step-2').hidden = stepNum !== 2;
  $('scan-form').hidden = stepNum !== 3;

  document.querySelectorAll('.wiz-step').forEach((el) => {
    const n = Number(el.dataset.wizStep);
    el.classList.toggle('is-active', n === stepNum);
    el.classList.toggle('is-done', n < stepNum);
  });

  if (stepNum === 2) {
    if ($('career-front-thumb') && scanFrontImageUrl) {
      $('career-front-thumb').src = scanFrontImageUrl;
      $('career-front-thumb').hidden = false;
    }
    if ($('wiz-career-panel')) $('wiz-career-panel').hidden = false;
    if ($('wiz-back-ocr-panel')) $('wiz-back-ocr-panel').hidden = true;
    renderCareerSearchResults();
  }

  if (stepNum === 3) {
    updateScanVerificationBadge();
    updateLiveCardPreview();
  }
}

function renderCareerSearchResults() {
  const listEl = $('player-search-results');
  if (!listEl) return;
  const query = $('input-player-search')?.value || '';
  const matches = searchCareerPlayers(query, careerSportFilter, 12);
  if (matches.length === 0) {
    listEl.innerHTML = `<div class="career-empty-state">No exact match in local database.<br>Tap <strong>📷 Not listed? Scan Back</strong> below to read stats from your card back!</div>`;
    return;
  }
  listEl.innerHTML = matches
    .map(
      (p) => `
      <button type="button" class="career-player-row" data-career-id="${p.id}" role="option">
        <div class="career-player-main">
          <span class="career-player-name">${SPORTS[p.sport]?.icon || '🏅'} ${escapeHtml(p.name)}</span>
          <span class="career-player-meta">${escapeHtml(p.team)} · ${escapeHtml(p.position)} · ${escapeHtml(p.era)}</span>
        </div>
        <span class="career-player-stats">${escapeHtml(formatCareerStatLine(p))}</span>
      </button>
    `
    )
    .join('');
}

async function selectCareerPlayer(player) {
  if (!player) return;
  scanSport = player.sport;
  manualOverrideUnlocked = false;
  if ($('chk-manual-override')) $('chk-manual-override').checked = false;
  renderScanSportSelector();
  $('input-name').value = player.name;
  $('input-team').value = player.team;
  $('input-pos').value = player.position;
  $('input-year').value = player.era;
  for (const [key, val] of Object.entries(player.rawStats)) {
    const inp = document.querySelector(`#dynamic-stat-fields input[data-stat-key="${key}"]`);
    if (inp) inp.value = val;
  }
  scanVerified = true;
  scanVerificationSource = 'career_db';
  scanFingerprint = await computeScanFingerprint(
    `${scanFrontImageUrl || 'front'}|${player.id}`,
    player.rawStats
  );
  $('wiz-step3-msg').textContent = `✅ Official career averages loaded for ${player.name} (${player.era}) — ${formatCareerStatLine(player)}.`;
  triggerHaptic(12);
  setWizardStep(3);
}

async function runFrontNameAutoDetect(imageDataUrl) {
  if (!imageDataUrl || !navigator.onLine) return;
  const myToken = ++frontOcrToken;
  const hintEl = $('front-ocr-hint');
  if (hintEl) hintEl.textContent = 'Reading athlete name from front of card...';
  try {
    const text = await runCardOCR(imageDataUrl, () => {});
    if (myToken !== frontOcrToken) return;
    const guessed = extractFrontNameQuery(text);
    const searchEl = $('input-player-search');
    if (guessed && searchEl && !searchEl.value.trim()) {
      const matches = searchCareerPlayers(guessed, careerSportFilter, 12);
      if (matches.length > 0) {
        searchEl.value = guessed;
        renderCareerSearchResults();
        if (hintEl) hintEl.textContent = `✨ Detected "${guessed}" — tap your player below to lock career stats.`;
        return;
      }
    }
    if (hintEl) hintEl.textContent = 'Type your athlete’s name above to auto-fill verified career averages.';
  } catch {
    if (myToken === frontOcrToken && hintEl) {
      hintEl.textContent = 'Offline mode: search 160+ legends & stars locally above.';
    }
  }
}

function resetScanWizard() {
  stopScannerCamera();
  frontOcrToken += 1;
  scanCardType = 'athlete';
  $('btn-type-athlete')?.classList.add('is-active');
  $('btn-type-coach')?.classList.remove('is-active');
  if ($('btn-wiz-to-step2')) $('btn-wiz-to-step2').textContent = 'Next: Pick Player →';
  scanFrontImageUrl = null;
  scanBackImageUrl = null;
  scanBackOcrDataUrl = null;
  scanVerified = false;
  scanVerificationSource = null;
  scanFingerprint = null;
  manualOverrideUnlocked = false;
  careerSportFilter = 'all';
  if ($('input-player-search')) $('input-player-search').value = '';
  if ($('front-ocr-hint')) $('front-ocr-hint').textContent = '';
  if ($('career-front-thumb')) $('career-front-thumb').hidden = true;
  document.querySelectorAll('#career-sport-filters [data-career-sport]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.careerSport === 'all');
  });
  if ($('wiz-career-panel')) $('wiz-career-panel').hidden = false;
  if ($('wiz-back-ocr-panel')) $('wiz-back-ocr-panel').hidden = true;
  $('chk-manual-override').checked = false;
  $('input-name').value = '';
  $('input-team').value = '';
  $('input-pos').value = '';
  $('input-year').value = '2024';

  $('scan-front-img').hidden = true;
  $('front-placeholder').hidden = false;
  $('btn-wiz-to-step2').hidden = true;
  $('btn-wiz-front-retake').hidden = true;

  $('scan-back-img').hidden = true;
  $('back-placeholder').hidden = false;
  $('ocr-status').textContent = '';

  renderScanSportSelector();
  updateScanVerificationBadge();
  setWizardStep(1);
}

async function processBackOfCardForStats(source, guideRectNorm = null) {
  try {
    $('ocr-status').textContent = 'Auto-cropping to 2.5×3.5 card & reading stats...';
    scanBackImageUrl = await compressImageSource(source, 420, 0.84, guideRectNorm);
    scanBackOcrDataUrl = await preprocessBackForOCR(source, guideRectNorm);

    $('back-placeholder').hidden = true;
    $('scan-back-img').src = scanBackImageUrl;
    $('scan-back-img').hidden = false;

    const text = await runCardOCR(scanBackOcrDataUrl, (msg) => {
      $('ocr-status').textContent = msg;
    });
    const parsed = applyParsedStats(text, null);

    if (parsed.matchedCount >= 1) {
      scanVerified = true;
      scanVerificationSource = 'back_ocr';
      manualOverrideUnlocked = false;
      $('chk-manual-override').checked = false;
      scanFingerprint = await computeScanFingerprint(scanBackImageUrl, parsed.rawStats);
      renderScanSportSelector();
      applyParsedStats(text, parsed.sport);
      $('wiz-step3-msg').textContent = `✅ Auto-pulled ${parsed.matchedCount} verified stats (ID ${scanFingerprint}).`;
    } else {
      scanVerified = false;
      $('wiz-step3-msg').textContent =
        'Back scanned! If any stat was blurred by glare, tap Rescan Back or expand Edit below.';
    }
    if (!$('input-name').value.trim()) {
      $('input-name').value = parsed.detectedName || 'Scanned Athlete';
    }
    setWizardStep(3);
  } catch (err) {
    $('ocr-status').textContent = err.message;
  }
}

// --- Custom 20-Card Deck Builder Controller ---
function renderActiveDeckSelect() {
  const sel = $('select-active-deck');
  if (!sel) return;
  const opts = [
    `<option value="random" ${activeDeckId === 'random' ? 'selected' : ''}>🎲 Random 20 from Binder</option>`,
    ...customDecks.map(
      (d) =>
        `<option value="${escapeHtml(d.id)}" ${activeDeckId === d.id ? 'selected' : ''}>🗂️ ${escapeHtml(d.name)} (${d.cardIds.length}/20)</option>`
    ),
  ];
  sel.innerHTML = opts.join('');
}

function renderDecksTab() {
  renderActiveDeckSelect();
  const listEl = $('saved-decks-list');
  const rows = [
    `<div class="deck-row-card ${activeDeckId === 'random' ? 'is-active' : ''}">
      <div class="deck-row-info">
        <strong>🎲 Random 20 from Binder</strong>
        <span>Pure random shuffle from all ${roster.length} cards</span>
      </div>
      <div class="deck-row-actions">
        <button class="pill-btn" data-use-deck="random" type="button">${activeDeckId === 'random' ? '✅ Active' : 'Use'}</button>
      </div>
    </div>`,
    ...customDecks.map((deck) => {
      const isAct = activeDeckId === deck.id;
      const coachCount = deck.cardIds.filter((id) => roster.find((c) => c.id === id)?.cardType === 'coach').length;
      return `
        <div class="deck-row-card ${isAct ? 'is-active' : ''}">
          <div class="deck-row-info">
            <strong>🗂️ ${escapeHtml(deck.name)}</strong>
            <span>${deck.cardIds.length} / 20 cards${coachCount > 0 ? ` • ${coachCount} Coach` : ''}</span>
          </div>
          <div class="deck-row-actions">
            <button class="pill-btn" data-use-deck="${escapeHtml(deck.id)}" type="button">${isAct ? '✅ Active' : 'Use'}</button>
            <button class="pill-btn" data-export-deck="${escapeHtml(deck.id)}" type="button" title="Export deck with images">📤</button>
            <button class="pill-btn" data-edit-deck="${escapeHtml(deck.id)}" type="button">Edit</button>
            <button class="pill-btn" data-del-deck="${escapeHtml(deck.id)}" type="button" aria-label="Delete deck">🗑️</button>
          </div>
        </div>
      `;
    }),
  ];
  listEl.innerHTML = rows.join('');
}

function openDeckEditor(deck = null) {
  editingDeckId = deck ? deck.id : `deck_${Date.now()}`;
  editingDeckCardIds = deck ? [...deck.cardIds] : [];
  deckEditorFilter = 'all';
  $('deck-editor-title').textContent = deck ? `Edit "${deck.name}"` : 'Create 20-Card Deck';
  $('input-deck-name').value = deck ? deck.name : '';
  $('deck-editor-status').textContent = 'Tap up to 20 cards below to add them to this deck (minimum 4 Athletes).';
  $('deck-editor-panel').hidden = false;
  renderDeckEditorGrid();
}

function renderDeckEditorGrid() {
  const filters = ['all', ...Object.keys(SPORTS), 'coach'];
  $('deck-editor-filters').innerHTML = filters
    .map((f) => {
      const label =
        f === 'all' ? 'All' : f === 'coach' ? '📋 Coaches' : `${SPORTS[f].icon} ${SPORTS[f].name}`;
      return `<button type="button" class="chip-btn ${deckEditorFilter === f ? 'is-active' : ''}" data-deck-filter="${f}">${label}</button>`;
    })
    .join('');

  $('deck-editor-count').textContent = `${editingDeckCardIds.length} / 20 Cards`;

  const visible =
    deckEditorFilter === 'all'
      ? roster
      : deckEditorFilter === 'coach'
      ? roster.filter((c) => c.cardType === 'coach')
      : roster.filter((c) => c.cardType !== 'coach' && c.sport === deckEditorFilter);

  $('deck-editor-grid').innerHTML = visible
    .map((card) => {
      const inDeck = editingDeckCardIds.includes(card.id);
      return `
        <div class="binder-card-wrap ${inDeck ? 'is-selected' : ''}" data-deck-pick-id="${card.id}">
          ${inDeck ? `<span class="lineup-tag">IN DECK</span>` : ''}
          ${renderCardMarkup(card, { showHp: false })}
        </div>
      `;
    })
    .join('');
}

// --- Binder Controller (Collector's 9-Pocket, Search, Sort & Inspect) ---
const RARITY_ORDER = { 'Hall of Fame': 4, 'All-Star': 3, Starter: 2, Rookie: 1 };

function renderBinder() {
  $('starter-lineup-presets').innerHTML = DEFAULT_LINEUP_PRESETS.map(
    (p) => `<button type="button" class="chip-btn" data-lineup-preset="${p.id}">${p.label}</button>`
  ).join('');

  const filters = ['all', ...Object.keys(SPORTS), 'coach'];
  $('binder-filters').innerHTML = filters
    .map((f) => {
      const label =
        f === 'all' ? 'All Cards' : f === 'coach' ? '📋 Coaches' : `${SPORTS[f].icon} ${SPORTS[f].name}`;
      return `<button type="button" class="chip-btn ${binderFilter === f ? 'is-active' : ''}" data-filter="${f}">${label}</button>`;
    })
    .join('');

  $('btn-binder-scans-only')?.classList.toggle('is-active', binderScansOnly);
  $('btn-binder-9pocket')?.classList.toggle('is-active', binderNinePocket);
  $('binder-grid')?.classList.toggle('is-nine-pocket', binderNinePocket);
  $('binder-book-stage')?.classList.toggle('is-book', binderNinePocket);

  $('lineup-count').textContent =
    selectedLineupIds.length === 0
      ? 'Random 20-Card'
      : `${selectedLineupIds.length} / 4 Pinned`;

  let visible = roster.filter((c) => {
    if (binderFilter === 'coach') return c.cardType === 'coach';
    if (binderFilter !== 'all' && (c.cardType === 'coach' || c.sport !== binderFilter)) return false;
    if (binderScansOnly && DEFAULT_STARTER_IDS.has(c.id)) return false;
    if (binderSearchQuery) {
      const hay = `${c.name || ''} ${c.team || ''} ${c.year || ''} ${c.position || ''}`.toLowerCase();
      if (!hay.includes(binderSearchQuery)) return false;
    }
    return true;
  });

  visible = [...visible].sort((a, b) => {
    if (binderSortMode === 'level') return (b.level || 1) - (a.level || 1) || (b.ovr || 0) - (a.ovr || 0);
    if (binderSortMode === 'rarity') {
      return (RARITY_ORDER[b.rarity] || 0) - (RARITY_ORDER[a.rarity] || 0) || (b.ovr || 0) - (a.ovr || 0);
    }
    if (binderSortMode === 'newest') return 0; // preserve roster unshift order
    return (b.ovr || 0) - (a.ovr || 0);
  });

  const pagerEl = $('binder-pager');
  if (visible.length === 0) {
    if (pagerEl) pagerEl.hidden = true;
    $('binder-grid').innerHTML = `<div class="career-empty-state" style="grid-column:1/-1;">No cards match that filter. Scan a card or clear your search!</div>`;
    return;
  }

  let pageCards = visible;
  let emptySlotsHtml = '';
  if (binderNinePocket) {
    const PER_PAGE = 9;
    binderPageCount = Math.max(1, Math.ceil(visible.length / PER_PAGE));
    binderPage = Math.max(0, Math.min(binderPage, binderPageCount - 1));
    pageCards = visible.slice(binderPage * PER_PAGE, (binderPage + 1) * PER_PAGE);
    const padCount = PER_PAGE - pageCards.length;
    emptySlotsHtml = Array.from({ length: padCount }, () => `<div class="binder-pocket-empty">Empty Pocket</div>`).join('');
    if (pagerEl) pagerEl.hidden = false;
    if ($('binder-page-label')) $('binder-page-label').textContent = `Page ${binderPage + 1} of ${binderPageCount}`;
    if ($('btn-binder-prev')) $('btn-binder-prev').disabled = binderPage <= 0;
    if ($('btn-binder-next')) $('btn-binder-next').disabled = binderPage >= binderPageCount - 1;
  } else {
    if (pagerEl) pagerEl.hidden = true;
  }

  $('binder-grid').innerHTML =
    pageCards
      .map((card) => {
        const idx = selectedLineupIds.indexOf(card.id);
        const isSelected = idx !== -1;
        const tag = idx === 0 ? 'ACTIVE' : isSelected ? `BENCH ${idx}` : '';
        return `
          <div class="binder-card-wrap ${isSelected ? 'is-selected' : ''}" data-binder-id="${card.id}">
            ${isSelected ? `<span class="lineup-tag">${tag}</span>` : ''}
            ${renderCardMarkup(card, { showHp: false })}
          </div>
        `;
      })
      .join('') + emptySlotsHtml;
}

// --- Private Friend Multiplayer Sync Controller ---
function setupFriendClient() {
  friendClient = new FriendRoomClient({
    onStatus: (msg) => {
      $('friend-status').textContent = msg;
      const menuStatus = $('menu-friend-status');
      if (menuStatus) menuStatus.textContent = msg;
    },
    onConnected: ({ role, roomCode }) => {
      friendMode = true;
      chatLog = [];
      $('chat-messages').innerHTML = `<p class="muted" style="margin:auto;">Connected! Say hello to your friend.</p>`;
      $('btn-open-chat').hidden = false;
      $('chat-unread-dot').hidden = true;
      $('btn-friend-match').textContent = `🔒 Friend: ${roomCode}`;
      $('btn-friend-match').classList.add('is-live');
      const liveBadge = $('live-friend-badge');
      if (liveBadge) {
        liveBadge.textContent = `🔒 ${roomCode}`;
        liveBadge.hidden = false;
      }
      $('btn-leave-friend').hidden = false;
      if ($('friend-dialog')?.open) $('friend-dialog').close();
      showBattleArena();
      switchTab('battle');
      startFriendMatchHandshake(role);
    },
    onMessage: (msg) => {
      handleRemoteFriendMessage(msg);
    },
    onDisconnected: () => {
      friendMode = false;
      stopTurnTimer();
      $('btn-open-chat').hidden = true;
      $('chat-unread-dot').hidden = true;
      $('btn-friend-match').textContent = '👥 Friend Code / Multiplayer';
      $('btn-friend-match').classList.remove('is-live');
      const liveBadge = $('live-friend-badge');
      if (liveBadge) liveBadge.hidden = true;
      $('btn-leave-friend').hidden = true;
      $('friend-status').textContent = 'Friend disconnected. Returned to Solo CPU mode.';
      if (battle) {
        battle.log = 'Friend disconnected — tap New Match for Solo CPU or reconnect.';
        battle.busy = false;
        renderBattle();
      }
    },
  });
}

function startFriendMatchHandshake(role) {
  myLocalDeckPending = buildTwentyCardDeck(selectedLineupIds, roster);
  remoteDeckPending = null;
  pendingCoinCallerRole = null;
  friendClient.send({ type: 'SYNC_INIT', deck: myLocalDeckPending });
  if (battle) {
    battle.log = `🔒 Connected as ${role.toUpperCase()}! Syncing 20-card decks...`;
    battle.busy = true;
    renderBattle();
  }
}

function showFriendCoinPrompt(callerRole) {
  coinFlipActive = true;
  const overlay = $('coin-overlay');
  const titleEl = $('coin-title');
  const subEl = $('coin-subtitle');
  const choicesEl = $('coin-choices');
  const bannerEl = $('coin-result-banner');
  const arcEl = $('coin-arc');
  const coinEl = $('coin-3d');
  const shadowEl = $('coin-shadow');

  const iAmCaller = friendClient.role === callerRole;
  overlay.hidden = false;
  bannerEl.hidden = true;
  bannerEl.classList.remove('is-cpu-win');
  arcEl.classList.remove('is-flipping');
  shadowEl.classList.remove('is-flipping');
  coinEl.style.transition = 'none';
  coinEl.style.transform = 'rotateX(0deg)';
  void coinEl.offsetWidth;

  titleEl.textContent = '🪙 Friend Match Coin Flip';

  if (iAmCaller) {
    subEl.textContent = 'You were randomly chosen to call it! Pick Heads or Tails:';
    choicesEl.hidden = false;
    const triggerCall = (calledSide) => {
      choicesEl.hidden = true;
      const outcome = Math.random() < 0.5 ? 'heads' : 'tails';
      const callerWon = calledSide === outcome;
      const firstRole = callerWon ? callerRole : callerRole === 'host' ? 'guest' : 'host';
      friendClient.send({
        type: 'COIN_FLIP_EXEC',
        callerRole,
        calledSide,
        outcome,
        firstRole,
      });
      animateSyncedFriendCoinFlip({ callerRole, calledSide, outcome, firstRole });
    };
    $('btn-call-heads').onclick = () => triggerCall('heads');
    $('btn-call-tails').onclick = () => triggerCall('tails');
  } else {
    subEl.textContent = 'Your friend was randomly chosen to call Heads or Tails...';
    choicesEl.hidden = true;
    $('btn-call-heads').onclick = null;
    $('btn-call-tails').onclick = null;
  }
}

function animateSyncedFriendCoinFlip({ callerRole, calledSide, outcome, firstRole }) {
  const overlay = $('coin-overlay');
  const subEl = $('coin-subtitle');
  const choicesEl = $('coin-choices');
  const bannerEl = $('coin-result-banner');
  const arcEl = $('coin-arc');
  const coinEl = $('coin-3d');
  const shadowEl = $('coin-shadow');

  const iAmCaller = friendClient.role === callerRole;
  overlay.hidden = false;
  choicesEl.hidden = true;
  bannerEl.hidden = true;
  arcEl.classList.remove('is-flipping');
  shadowEl.classList.remove('is-flipping');
  coinEl.style.transition = 'none';
  coinEl.style.transform = 'rotateX(0deg)';
  void coinEl.offsetWidth;

  subEl.textContent = `${iAmCaller ? 'You' : 'Friend'} called ${calledSide.toUpperCase()}! Flipping...`;

  const spins = 6 * 360;
  const targetRot = spins + (outcome === 'tails' ? 180 : 0);
  coinEl.style.transition = 'transform 1.25s cubic-bezier(0.16, 0.86, 0.28, 1)';
  arcEl.classList.add('is-flipping');
  shadowEl.classList.add('is-flipping');
  coinEl.style.transform = `rotateX(${targetRot}deg)`;
  playDiceSfx('coin');

  setTimeout(() => {
    const iGoFirst = friendClient.role === firstRole;
    const outcomeLabel = outcome === 'heads' ? '👑 HEADS' : '⚡ TAILS';
    bannerEl.hidden = false;
    bannerEl.classList.toggle('is-cpu-win', !iGoFirst);
    bannerEl.textContent = iGoFirst
      ? `${outcomeLabel}! You won the flip — You go first!`
      : `${outcomeLabel}! Friend won the flip — Friend goes first!`;
    playDiceSfx('land', iGoFirst ? 6 : 2);

    setTimeout(() => {
      overlay.hidden = true;
      coinFlipActive = false;
      finalizeFriendBattleStart(firstRole, outcomeLabel);
    }, 1500);
  }, 1280);
}

function finalizeFriendBattleStart(firstPlayerRole, outcomeLabel = '🪙') {
  const playerDeck = myLocalDeckPending;
  const oppDeck = remoteDeckPending;
  const iGoFirst = friendClient.role === firstPlayerRole;

  battle = {
    playerActive: playerDeck[0],
    playerBench: playerDeck.slice(1, 4),
    playerDeck: playerDeck.slice(4),
    playerGrave: [],
    playerTrophies: [],

    cpuActive: oppDeck[0],
    cpuBench: oppDeck.slice(1, 4),
    cpuDeck: oppDeck.slice(4),
    cpuGrave: [],
    cpuTrophies: [],

    usedCardIds: new Set(playerDeck.slice(0, 4).map((c) => c.id)),
    matchStats: { dmgByCard: {}, kosByCard: {}, maxHit: 0 },
    turn: iGoFirst ? 'player' : 'cpu',
    playerEnergy: 2,
    cpuEnergy: 2,
    playerAtkBoost: 0,
    playerShield: 0,
    cpuAtkBoost: 0,
    cpuShield: 0,
    usedFreshLegs: false,
    stagedCoachIds: [],
    pendingDiceRoll: null,
    lastDiceRoll: null,
    selectedMoveIdx: 0,
    rollingDice: false,
    busy: !iGoFirst,
    over: false,
    log: iGoFirst
      ? `${outcomeLabel} Private Match live! YOU go first!`
      : `${outcomeLabel} Private Match live! Friend goes first!`,
  };
  rematchRequestedByMe = false;
  rematchRequestedByFriend = false;
  const resDlg = $('result-dialog');
  if (resDlg?.open) resDlg.close();
  renderBattle();
  resetTurnTimer();
}

function handleRemoteFriendMessage(msg) {
  if (msg.type === 'CHAT_MSG' && typeof msg.text === 'string') {
    appendChatMessage('friend', msg.text);
    return;
  }

  if (msg.type === 'REMATCH_REQUEST') {
    rematchRequestedByFriend = true;
    if (rematchRequestedByMe) {
      // Only host initiates handshake on simultaneous request to prevent double-handshake race
      if (friendClient.role === 'host') {
        friendClient.send({ type: 'REMATCH_ACCEPT' });
        startFriendMatchHandshake(friendClient.role);
      }
    } else {
      $('result-desc').textContent = '🔄 Your friend wants a rematch! Tap Accept Rematch to play again.';
      $('btn-dialog-rematch').textContent = 'Accept Rematch';
      $('btn-dialog-rematch').disabled = false;
      if (battle) {
        battle.log = '🔄 Friend requested a rematch!';
        renderBattle();
      }
    }
    return;
  }

  if (msg.type === 'REMATCH_ACCEPT') {
    startFriendMatchHandshake(friendClient.role);
    return;
  }

  if (msg.type === 'SYNC_INIT' && Array.isArray(msg.deck)) {
    remoteDeckPending = msg.deck.map(sanitizeRemoteCard).filter(Boolean).slice(0, DECK_SIZE);
    if (remoteDeckPending.length < 4) return;
    if (friendClient.role === 'host') {
      const callerRole = Math.random() < 0.5 ? 'host' : 'guest';
      friendClient.send({ type: 'COIN_PROMPT', callerRole });
      showFriendCoinPrompt(callerRole);
    } else if (pendingCoinCallerRole) {
      const roleToPrompt = pendingCoinCallerRole;
      pendingCoinCallerRole = null;
      showFriendCoinPrompt(roleToPrompt);
    }
    return;
  }

  if (msg.type === 'COIN_PROMPT' && (msg.callerRole === 'host' || msg.callerRole === 'guest')) {
    if (myLocalDeckPending && remoteDeckPending) {
      showFriendCoinPrompt(msg.callerRole);
    } else {
      pendingCoinCallerRole = msg.callerRole;
    }
    return;
  }

  if (
    msg.type === 'COIN_FLIP_EXEC' &&
    (msg.calledSide === 'heads' || msg.calledSide === 'tails') &&
    (msg.outcome === 'heads' || msg.outcome === 'tails') &&
    (msg.firstRole === 'host' || msg.firstRole === 'guest')
  ) {
    animateSyncedFriendCoinFlip({
      callerRole: msg.callerRole === 'guest' ? 'guest' : 'host',
      calledSide: msg.calledSide,
      outcome: msg.outcome,
      firstRole: msg.firstRole,
    });
    return;
  }

  if (msg.type === 'COIN_DECISION' && (msg.firstRole === 'host' || msg.firstRole === 'guest')) {
    if (myLocalDeckPending && remoteDeckPending) {
      finalizeFriendBattleStart(msg.firstRole);
    }
    return;
  }

  if (!battle || battle.over) return;

  if (msg.type === 'ACTION_COACH') {
    const card = COACH_CARDS.find((c) => c.id === msg.coachId);
    const cActive = getActive('cpu');
    if (!card || !cActive) return;
    if (card.effect === 'heal') {
      cActive.currentHp = Math.min(cActive.stats.maxHp, cActive.currentHp + card.value);
      battle.log = `Friend played Timeout (+${card.value} HP).`;
    } else if (card.effect === 'boost_atk') {
      battle.cpuAtkBoost = +(battle.cpuAtkBoost + card.value).toFixed(4);
      battle.log = `Friend played Clutch Play (+${Math.round(battle.cpuAtkBoost * 100)}% total ATK).`;
    } else if (card.effect === 'shield') {
      battle.cpuShield = Math.min(0.6, +(battle.cpuShield + card.value).toFixed(4));
      battle.log = `Friend played Double Team (-${Math.round(battle.cpuShield * 100)}% incoming damage).`;
    }
    renderBattle();
    return;
  }

  if (msg.type === 'ACTION_DRAW') {
    if (battle.cpuDeck.length === 0) {
      finishMatch(true, 'deckout');
      return;
    }
    const drawn = battle.cpuDeck.shift();
    if (drawn.cardType === 'coach') {
      battle.cpuGrave.unshift(drawn);
      battle.cpuAtkBoost += 0.50;
      battle.log = `📋 Friend pulled ${drawn.name} (Coach Card) → Instant 2× Coaching Assist (+50% next attack)!`;
    } else if (!battle.cpuActive || battle.cpuActive.currentHp <= 0) {
      battle.cpuActive = drawn;
      battle.log = `Friend drew ${drawn.name} from their deck.`;
    } else if (battle.cpuBench.length < 3) {
      battle.cpuBench.push(drawn);
      battle.log = `Friend drew ${drawn.name} from their deck.`;
    }
    if (battle.cpuDeck.length === 0) {
      finishMatch(true, 'deckout');
      return;
    }
    renderBattle();
    return;
  }

  if (msg.type === 'ACTION_MILL') {
    if (battle.cpuDeck.length < 2) return;
    const d1 = battle.cpuDeck.shift();
    const d2 = battle.cpuDeck.shift();
    battle.cpuGrave.unshift(d2, d1);
    battle.cpuAtkBoost += 0.25;
    battle.log = `🚪 Friend sent 2 cards to the Locker Room for a Coaching Boost!`;
    if (battle.cpuDeck.length === 0) {
      finishMatch(true, 'deckout');
      return;
    }
    renderBattle();
    return;
  }

  if (msg.type === 'ACTION_TAG') {
    const idx = Number(msg.benchIdx);
    const nextCard = battle.cpuBench[idx];
    if (!nextCard) return;
    const prev = battle.cpuActive;
    battle.cpuBench.splice(idx, 1);
    if (prev && prev.currentHp > 0) battle.cpuBench.push(prev);
    battle.cpuActive = nextCard;
    if (msg.freeSwitch) {
      battle.log = `Friend tagged in ${nextCard.name}!`;
    } else {
      battle.cpuAtkBoost = +(battle.cpuAtkBoost + 0.25).toFixed(4);
      battle.log = `🔄 Friend tagged in ${nextCard.name} (+25% Coaching Assist) — Your Turn!`;
      battle.turn = 'player';
      battle.busy = false;
      battle.playerEnergy = Math.min(5, battle.playerEnergy + 1);
      resetTurnTimer();
    }
    renderBattle();
    return;
  }

  if (msg.type === 'ACTION_END_TURN') {
    battle.turn = 'player';
    battle.busy = false;
    battle.playerEnergy = Math.min(5, battle.playerEnergy + 1);
    battle.log = `Friend ended their turn — Your Turn!`;
    resetTurnTimer();
    renderBattle();
    return;
  }

  if (msg.type === 'ACTION_ATTACK') {
    const cActive = getActive('cpu');
    const pActive = getActive('player');
    const move = cActive?.moves[Number(msg.moveIdx)] || cActive?.moves[0];
    if (!cActive || !pActive || !move) return;
    const face = Math.max(1, Math.min(6, Math.round(Number(msg.diceRoll?.face) || 1)));
    const remoteRoll = { face, mult: D6_MULTIPLIERS[face] };
    battle.lastDiceRoll = remoteRoll;

    // Use synced attacker result if provided to guarantee 0% multiplayer desync
    const result =
      msg.result && typeof msg.result.damage === 'number' && msg.result.breakdown
        ? { ...msg.result, diceRoll: remoteRoll }
        : resolveAttack({
            attacker: cActive,
            defender: pActive,
            move,
            attackerBench: getBench('cpu').map((b) => b.card),
            defenderBench: getBench('player').map((b) => b.card),
            atkBoost: battle.cpuAtkBoost,
            defShield: battle.playerShield,
            diceRoll: remoteRoll,
          });
    battle.cpuAtkBoost = 0;
    battle.playerShield = 0;

    playCardClashAnimation({
      attacker: cActive,
      defender: pActive,
      move,
      result,
      onDone: () => {
        pActive.currentHp = Math.max(0, pActive.currentHp - result.damage);
        battle.log = `🎲(${face}) Friend's ${cActive.name} hit with ${move.name} for ${result.damage} DMG!`;
        renderBattle();
        triggerHitAnim('player-active-slot');

        if (pActive.currentHp <= 0) {
          battle.cpuTrophies.push(pActive);
          battle.playerGrave.unshift(pActive);
          battle.playerActive = null;
          if (
            battle.cpuTrophies.length >= TROPHIES_TO_WIN ||
            (battle.playerBench.length === 0 && battle.playerDeck.length === 0)
          ) {
            finishMatch(false);
            return;
          }
          battle.log += ` ${pActive.name} was KO'd! Tag in a Bench player or Draw from Deck.`;
        }
        battle.turn = 'player';
        battle.busy = false;
        battle.playerEnergy = Math.min(5, battle.playerEnergy + (isSuddenDeathOT() ? 2 : 1));
        if (isSuddenDeathOT()) {
          battle.log = `🚨 SUDDEN DEATH OVERTIME (5–5)! +2⚡/turn · +15% Crit · No Healing!`;
        }
        resetTurnTimer();
        renderBattle();
      },
    });
  }
}

// --- Interactive Tutorial Mode ---
const TUTORIAL_STEPS = [
  {
    title: '1. Welcome to STAT CLASH ⚡',
    html: `
      <p style="margin:0;"><strong>STAT CLASH</strong> turns real physical sports trading cards into a head-to-head multi-sport trading card battler.</p>
      <div class="tut-visual-box">
        <div>📷 <strong>Scan Your Own Cards:</strong> Snap a photo of any Basketball, Football, Baseball, or Hockey card and enter its back-of-card stats.</div>
        <div>🃏 <strong>No Cards Yet?</strong> No problem! You already have a full <strong>20-Card Default Starter Deck</strong> ready to play immediately.</div>
      </div>
    `,
  },
  {
    title: '2. How Real Stats Become Battle Stats 📊',
    html: `
      <p style="margin:0;">Different sports use totally different numbers, so STAT CLASH scores each stat by <strong>percentile within its sport</strong> and converts them into 4 universal combat stats:</p>
      <div class="tut-visual-box">
        <div class="tut-stat-row"><span>🏀 28.4 PPG / 🏈 36 TD / ⚾ 41 HR</span><strong>→ ATK (Attack Power)</strong></div>
        <div class="tut-stat-row"><span>🏀 STL+BLK / 🏈 Tackles / 🏒 Hits</span><strong>→ DEF (Damage Reduction)</strong></div>
        <div class="tut-stat-row"><span>🏀 APG / ⚾ Stolen Bases / 🏒 Assists</span><strong>→ SPD (Speed)</strong></div>
        <div class="tut-stat-row"><span>Overall Workload &amp; Production</span><strong>→ HP (Stamina) &amp; OVR</strong></div>
      </div>
      <p class="muted" style="margin:0;">Every athlete also unlocks a <strong>1⚡ Basic Move</strong> and a high-burst <strong>2⚡ Signature Move</strong>.</p>
    `,
  },
  {
    title: '3. Sport Types & Bench Passives 🏟️',
    html: `
      <p style="margin:0;">Each sport has its own elemental type matchup with <strong>+25% Super Effective</strong> damage and <strong>-20% Resisted</strong> matchups:</p>
      <div class="tut-visual-box">
        <div class="tut-stat-row"><span>🏀 Basketball (Tempo)</span><strong>beats ⚾ Baseball (+25%)</strong></div>
        <div class="tut-stat-row"><span>⚾ Baseball (Precision)</span><strong>beats 🏈 Football (+25%)</strong></div>
        <div class="tut-stat-row"><span>🏈 Football (Power)</span><strong>beats 🏒 Hockey (+25%)</strong></div>
        <div class="tut-stat-row"><span>🏒 Hockey (Aggro)</span><strong>beats 🏀 Basketball (+25%)</strong></div>
      </div>
      <p class="muted" style="margin:0;">Your 3 <strong>Bench athletes</strong> also boost your Active athlete passively (+ATK, +DEF, +Crit, or +Crit DMG)!</p>
    `,
  },
  {
    title: '4. Attacking, 3D Die & Coach Cards 🎲',
    html: `
      <p style="margin:0;">On your turn, <strong>tap your Active Card</strong> to open the <strong>Attack Command</strong> pop-up:</p>
      <div class="tut-visual-box">
        <div>🎲 <strong>Roll the 3D Attack Die:</strong> Roll a 6-sided die for an attack multiplier — from <strong>1 (1.00x)</strong> all the way up to <strong>6 (2.00x MAX HIT!)</strong>.</div>
        <div>📋 <strong>Coach Action Cards:</strong> Play tactical boosts like <em>Timeout</em> (heal), <em>Clutch Play</em> (+30% ATK), <em>Double Team</em> (-35% DMG), or <em>Fresh Legs</em> (+2 ⚡).</div>
        <div>💥 <strong>Card Smack Clash:</strong> Hit Attack to watch both cards clash front-and-center with live HP drain and exact % upgrade metrics!</div>
      </div>
    `,
  },
  {
    title: '5. 20-Card Deck, Tagging & Locker Room 🚪',
    html: `
      <p style="margin:0;">Manage your 20-card roster like a real coach:</p>
      <div class="tut-visual-box">
        <div>🔄 <strong>Tagging In:</strong> Tap any Bench card to sub them in (costs 1 ⚡ and <strong>ends your turn</strong>; free after a KO without ending your turn).</div>
        <div>🂠 <strong>Draw to Bench:</strong> After a KO opens a bench slot, tap your <strong>Deck stack</strong> to pull a fresh athlete onto your bench.</div>
        <div>🚪 <strong>Locker Room Boost:</strong> Tap <strong>Bench 2 +Coach</strong> to send the top 2 cards of your deck to the Locker Room for an instant <strong>+25% next attack &amp; +1 ⚡</strong>!</div>
      </div>
    `,
  },
  {
    title: '6. Winning & Playing Friends 🏆',
    html: `
      <p style="margin:0;">There are two ways a match ends:</p>
      <div class="tut-visual-box">
        <div>🏆 <strong>6-Trophy Victory:</strong> Every opponent card you knock out is captured as a Trophy—first player to collect <strong>6 Trophies</strong> wins automatically!</div>
        <div>🂠 <strong>Deck-Out Loss:</strong> If you run through all 20 cards in your deck, it’s an automatic loss—so time your Locker Room boosts wisely!</div>
        <div>🔒 <strong>Private Friend Codes:</strong> Invite a friend from the Start Menu for an encrypted P2P match with a synced 3D coin flip, 45s turn timer, chat, and rematches.</div>
      </div>
    `,
  },
];

let tutorialStepIdx = 0;

function renderTutorialStep() {
  const step = TUTORIAL_STEPS[tutorialStepIdx];
  $('tut-title').textContent = step.title;
  $('tut-step-label').textContent = `Step ${tutorialStepIdx + 1} of ${TUTORIAL_STEPS.length}`;
  $('tut-body').innerHTML = step.html;

  $('tut-dots').innerHTML = TUTORIAL_STEPS.map(
    (_, idx) =>
      `<span class="tut-dot ${idx < tutorialStepIdx ? 'is-done' : idx === tutorialStepIdx ? 'is-current' : ''}"></span>`
  ).join('');

  $('btn-tut-prev').disabled = tutorialStepIdx === 0;
  const isLast = tutorialStepIdx === TUTORIAL_STEPS.length - 1;
  $('btn-tut-next').textContent = isLast ? '⚔️ Start Practice Match!' : 'Next →';
}

function openTutorialMode() {
  tutorialStepIdx = 0;
  renderTutorialStep();
  $('tutorial-dialog').showModal();
}

function closeNavMenu() {
  const dlg = $('nav-menu-dialog');
  if (dlg?.open) dlg.close();
}

// --- Event Wiring ---
function initEvents() {
  // Sound & Haptics Mute Toggle
  const muteBtn = $('btn-mute-sfx');
  if (muteBtn) {
    muteBtn.textContent = sfxMuted ? '🔇' : '🔊';
    muteBtn.addEventListener('click', () => {
      sfxMuted = !sfxMuted;
      localStorage.setItem('stat_clash_muted_v3', sfxMuted ? '1' : '0');
      muteBtn.textContent = sfxMuted ? '🔇' : '🔊';
    });
  }

  // Interactive 3D Holo Foil Tilt (desktop mouse/pen only, rAF-throttled to prevent layout thrash)
  let tiltRaf = 0;
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || tiltRaf) return;
    const card = e.target.closest?.('.athlete-card');
    if (!card) return;
    const cx = e.clientX;
    const cy = e.clientY;
    tiltRaf = requestAnimationFrame(() => {
      tiltRaf = 0;
      const rect = card.getBoundingClientRect();
      const x = (cx - rect.left) / Math.max(1, rect.width);
      const y = (cy - rect.top) / Math.max(1, rect.height);
      card.style.setProperty('--rx', `${((0.5 - y) * 14).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((x - 0.5) * 14).toFixed(2)}deg`);
      card.style.setProperty('--mx', `${Math.round(x * 100)}%`);
      card.style.setProperty('--my', `${Math.round(y * 100)}%`);
    });
  });

  // Delegated Playmat Theme Picker on Career Strip (single listener, never duplicated on re-render)
  $('career-strip')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-playmat-pick]');
    if (!btn || btn.disabled) return;
    setSelectedPlaymat(btn.dataset.playmatPick);
    applySelectedPlaymat();
    renderStartMenuProgression();
  });
  document.addEventListener('pointerout', (e) => {
    const card = e.target.closest?.('.athlete-card');
    if (!card) return;
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  });

  // Top-Right Hamburger Menu & Floating Battle Menu Pill
  $('btn-hamburger').addEventListener('click', () => {
    $('nav-menu-dialog').showModal();
  });
  $('btn-floating-menu')?.addEventListener('click', () => {
    $('nav-menu-dialog').showModal();
  });

  // Reveal auto-hidden Battle Header on downward pull/scroll gesture
  let pullStartY = null;
  const playmatEl = document.querySelector('.playmat-board');
  const mainEl = document.querySelector('.main-content');
  const handleBattleScroll = (el) => {
    if (!document.body.classList.contains('is-battle-fullscreen')) return;
    if (el.scrollTop >= 28) {
      setBattleHeaderPeek(true);
    }
  };
  playmatEl?.addEventListener('scroll', () => handleBattleScroll(playmatEl), { passive: true });
  mainEl?.addEventListener('scroll', () => handleBattleScroll(mainEl), { passive: true });

  document.addEventListener(
    'touchstart',
    (e) => {
      if (!document.body.classList.contains('is-battle-fullscreen')) return;
      pullStartY = e.touches?.[0]?.clientY ?? null;
    },
    { passive: true }
  );
  document.addEventListener(
    'touchmove',
    (e) => {
      if (pullStartY === null || !document.body.classList.contains('is-battle-fullscreen')) return;
      const dy = (e.touches?.[0]?.clientY ?? pullStartY) - pullStartY;
      if (dy > 42) {
        setBattleHeaderPeek(true);
        pullStartY = null;
      } else if (dy < -36) {
        setBattleHeaderPeek(false);
        pullStartY = null;
      }
    },
    { passive: true }
  );
  document.addEventListener('touchend', () => {
    pullStartY = null;
  });
  $('btn-close-nav-menu').addEventListener('click', closeNavMenu);
  $('nav-menu-dialog').addEventListener('click', (e) => {
    if (e.target === $('nav-menu-dialog')) closeNavMenu();
  });
  $('btn-drawer-tutorial').addEventListener('click', () => {
    closeNavMenu();
    openTutorialMode();
  });

  // Navigation items inside Hamburger Menu
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeNavMenu();
      switchTab(btn.dataset.tab);
    });
  });

  $('btn-home-menu').addEventListener('click', () => {
    closeNavMenu();
    showStartMenu();
  });

  // Start Menu Buttons
  $('btn-menu-local').addEventListener('click', () => {
    if (friendMode && friendClient) {
      friendClient.disconnect();
      friendMode = false;
      $('btn-friend-match').textContent = '👥 Friend Code / Multiplayer';
      $('btn-friend-match').classList.remove('is-live');
      const liveBadge = $('live-friend-badge');
      if (liveBadge) liveBadge.hidden = true;
      $('btn-open-chat').hidden = true;
    }
    startNewMatch();
  });

  $('btn-menu-tutorial')?.addEventListener('click', openTutorialMode);
  $('btn-close-tutorial').addEventListener('click', () => $('tutorial-dialog').close());
  $('btn-tut-prev').addEventListener('click', () => {
    if (tutorialStepIdx > 0) {
      tutorialStepIdx -= 1;
      renderTutorialStep();
    }
  });
  $('btn-tut-next').addEventListener('click', () => {
    if (tutorialStepIdx < TUTORIAL_STEPS.length - 1) {
      tutorialStepIdx += 1;
      renderTutorialStep();
    } else {
      $('tutorial-dialog').close();
      startNewMatch();
    }
  });

  $('btn-menu-scan').addEventListener('click', () => switchTab('scan'));
  $('btn-menu-decks').addEventListener('click', () => switchTab('decks'));
  $('btn-menu-binder').addEventListener('click', () => switchTab('binder'));

  $('select-active-deck').addEventListener('change', (e) => {
    activeDeckId = e.target.value;
    setActiveDeckId(activeDeckId);
  });

  // Custom Deck Builder Events
  $('btn-new-deck').addEventListener('click', () => openDeckEditor(null));
  $('btn-cancel-deck').addEventListener('click', () => {
    $('deck-editor-panel').hidden = true;
  });

  $('file-import-deck').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed?.cards) ? parsed.cards : null;
      if (!rawList || rawList.length < 4) {
        throw new Error('Invalid deck file. Choose a STAT CLASH deck .json export.');
      }
      const sanitized = rawList
        .map((c) => {
          const clean = sanitizeRemoteCard(c);
          if (!clean) return null;
          clean.verified = Boolean(c.verified);
          clean.scanHash = typeof c.scanHash === 'string' ? c.scanHash.slice(0, 24) : null;
          return clean;
        })
        .filter(Boolean);

      const { merged } = mergeImportedCards(sanitized);
      roster = merged;

      const deckName = String(parsed.deckName || file.name.replace(/\.json$/i, '')).slice(0, 32);
      const newDeckId = `deck_${Date.now()}`;
      customDecks = upsertCustomDeck({
        id: newDeckId,
        name: deckName,
        cardIds: sanitized.slice(0, DECK_SIZE).map((c) => c.id),
      });
      activeDeckId = newDeckId;
      setActiveDeckId(activeDeckId);
      renderDecksTab();
      $('decks-status').textContent = `✅ Imported deck "${deckName}" (${sanitized.length} cards with images) & set as Active!`;
    } catch (err) {
      $('decks-status').textContent = err.message || 'Could not import deck file.';
    } finally {
      e.target.value = '';
    }
  });

  $('saved-decks-list').addEventListener('click', (e) => {
    const useBtn = e.target.closest('[data-use-deck]');
    if (useBtn) {
      activeDeckId = useBtn.dataset.useDeck;
      setActiveDeckId(activeDeckId);
      renderDecksTab();
      return;
    }
    const expBtn = e.target.closest('[data-export-deck]');
    if (expBtn) {
      const deck = customDecks.find((d) => d.id === expBtn.dataset.exportDeck);
      if (deck) {
        exportCustomDeckFile(deck, roster);
        $('decks-status').textContent = `📤 Exported "${deck.name}" (${deck.cardIds.length} cards with embedded images)!`;
      }
      return;
    }
    const editBtn = e.target.closest('[data-edit-deck]');
    if (editBtn) {
      const deck = customDecks.find((d) => d.id === editBtn.dataset.editDeck);
      if (deck) openDeckEditor(deck);
      return;
    }
    const delBtn = e.target.closest('[data-del-deck]');
    if (delBtn) {
      customDecks = deleteCustomDeck(delBtn.dataset.delDeck);
      activeDeckId = getActiveDeckId();
      renderDecksTab();
    }
  });

  $('deck-editor-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-deck-filter]');
    if (!btn) return;
    deckEditorFilter = btn.dataset.deckFilter;
    renderDeckEditorGrid();
  });

  $('deck-editor-grid').addEventListener('click', (e) => {
    const wrap = e.target.closest('[data-deck-pick-id]');
    if (!wrap) return;
    const id = wrap.dataset.deckPickId;
    if (editingDeckCardIds.includes(id)) {
      editingDeckCardIds = editingDeckCardIds.filter((x) => x !== id);
    } else if (editingDeckCardIds.length < DECK_SIZE) {
      editingDeckCardIds = [...editingDeckCardIds, id];
    } else {
      $('deck-editor-status').textContent = 'Deck is full (20 / 20 cards). Tap a selected card to remove it first.';
    }
    renderDeckEditorGrid();
  });

  $('btn-autofill-deck').addEventListener('click', () => {
    const set = new Set(editingDeckCardIds);
    const remaining = shuffleCards(roster.filter((c) => !set.has(c.id)));
    const needed = Math.max(0, DECK_SIZE - editingDeckCardIds.length);
    editingDeckCardIds = [...editingDeckCardIds, ...remaining.slice(0, needed).map((c) => c.id)];
    $('deck-editor-status').textContent = `Auto-filled deck to ${editingDeckCardIds.length} / 20 cards!`;
    renderDeckEditorGrid();
  });

  $('btn-save-deck').addEventListener('click', () => {
    const name = $('input-deck-name').value.trim() || `Deck #${customDecks.length + 1}`;
    const athleteCount = editingDeckCardIds.filter(
      (id) => roster.find((c) => c.id === id)?.cardType !== 'coach'
    ).length;
    if (athleteCount < 4) {
      $('deck-editor-status').textContent = 'Include at least 4 Athlete cards so you have an Active + 3 Bench.';
      return;
    }
    customDecks = upsertCustomDeck({
      id: editingDeckId,
      name,
      cardIds: editingDeckCardIds.slice(0, DECK_SIZE),
    });
    activeDeckId = editingDeckId;
    setActiveDeckId(activeDeckId);
    $('deck-editor-panel').hidden = true;
    renderDecksTab();
  });

  $('btn-new-match').addEventListener('click', () => {
    closeNavMenu();
    switchTab('battle');
    if (friendMode && friendClient?.isConnected) {
      rematchRequestedByMe = true;
      friendClient.send({ type: 'REMATCH_REQUEST' });
      if (battle) {
        battle.log = '🔄 Sent rematch request to Friend...';
        renderBattle();
      }
    } else {
      startNewMatch();
    }
  });

  // Private Friend-Code Modal Events
  $('btn-friend-match').addEventListener('click', () => {
    closeNavMenu();
    $('friend-dialog').showModal();
  });
  $('btn-close-friend-modal').addEventListener('click', () => {
    $('friend-dialog').close();
  });
  $('btn-create-room').addEventListener('click', async () => {
    const code = await friendClient.createRoom();
    const box = $('room-code-display');
    box.textContent = code;
    box.hidden = false;
    $('btn-copy-code').hidden = false;
    $('btn-leave-friend').hidden = false;
  });
  $('btn-copy-code').addEventListener('click', async () => {
    const code = $('room-code-display').textContent;
    try {
      await navigator.clipboard.writeText(code);
      $('btn-copy-code').textContent = 'Copied ✓';
      setTimeout(() => ($('btn-copy-code').textContent = 'Copy Code'), 1500);
    } catch {
      $('friend-status').textContent = `Share this code with your friend: ${code}`;
    }
  });
  $('btn-join-room').addEventListener('click', async () => {
    try {
      await friendClient.joinRoom($('input-room-code').value);
      $('btn-leave-friend').hidden = false;
    } catch (err) {
      $('friend-status').textContent = err.message;
    }
  });
  $('btn-leave-friend').addEventListener('click', () => {
    friendClient.disconnect();
    friendMode = false;
    stopTurnTimer();
    $('btn-friend-match').textContent = '👥 Friend Code / Multiplayer';
    $('btn-friend-match').classList.remove('is-live');
    if ($('live-friend-badge')) $('live-friend-badge').hidden = true;
    $('btn-open-chat').hidden = true;
    $('chat-unread-dot').hidden = true;
    $('room-code-display').hidden = true;
    $('btn-copy-code').hidden = true;
    if ($('menu-room-code-display')) $('menu-room-code-display').hidden = true;
    if ($('btn-menu-copy-code')) $('btn-menu-copy-code').hidden = true;
    $('btn-leave-friend').hidden = true;
    $('friend-dialog').close();
    startNewMatch();
  });

  $('btn-roll-dice')?.addEventListener('click', handleManualDiceRoll);

  $('btn-end-turn').addEventListener('click', () => {
    commitStagedCoachCardsToFriend();
    battle.pendingDiceRoll = null;
    battle.log = 'You ended your turn.';
    if (friendMode && friendClient?.isConnected) {
      friendClient.send({ type: 'ACTION_END_TURN' });
    }
    endPlayerTurn();
  });

  // Delegated Battle Clicks (Inside Attack Command Modal)
  $('move-buttons').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-move-idx]');
    if (btn && !btn.disabled) {
      battle.selectedMoveIdx = Number(btn.dataset.moveIdx);
      renderBattle();
    }
  });

  $('btn-confirm-attack').addEventListener('click', () => {
    const dlg = $('attack-command-dialog');
    if (dlg.open) dlg.close();
    handlePlayerMove(battle.selectedMoveIdx);
  });

  $('btn-open-attack').addEventListener('click', openAttackModal);
  $('btn-close-attack-modal').addEventListener('click', () => $('attack-command-dialog').close());

  $('coach-buttons').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-coach-id]');
    if (btn && !btn.disabled) handleCoachCard(btn.dataset.coachId);
  });

  $('player-bench-slot').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-switch-idx]');
    if (btn && !btn.disabled) handleSwitch(Number(btn.dataset.switchIdx));
  });

  // Tap your Active Card to open Attack Command modal (or inspect if not your turn)
  $('cpu-active-slot').addEventListener('click', () => openCardInspector(getActive('cpu')));
  $('player-active-slot').addEventListener('click', () => {
    if (battle && battle.turn === 'player' && !battle.busy && !battle.over && getActive('player')?.currentHp > 0) {
      openAttackModal();
    } else {
      openCardInspector(getActive('player'));
    }
  });
  $('cpu-bench-slot').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-inspect-cpu]');
    if (!btn) return;
    const card = battle?.cpuBench.find((c) => c.id === btn.dataset.inspectCpu);
    openCardInspector(card);
  });
  $('btn-close-inspect').addEventListener('click', () => $('card-inspect-dialog').close());

  $('btn-draw-bench').addEventListener('click', handleDrawToBench);
  $('btn-mill-boost').addEventListener('click', handleMillForCoachBoost);
  $('btn-view-grave').addEventListener('click', openGraveyardModal);
  $('btn-close-grave').addEventListener('click', () => $('grave-dialog').close());

  // Close Clash Overlay immediately on ✕ or Escape
  $('btn-close-clash').addEventListener('click', () => {
    if (activeClashDismiss) activeClashDismiss();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeClashDismiss) activeClashDismiss();
  });

  // Result Dialog (Supports Synced Friend Rematch)
  $('btn-dialog-rematch').addEventListener('click', () => {
    if (friendMode && friendClient?.isConnected) {
      if (rematchRequestedByFriend) {
        friendClient.send({ type: 'REMATCH_ACCEPT' });
        $('result-dialog').close();
        startFriendMatchHandshake(friendClient.role);
      } else {
        rematchRequestedByMe = true;
        friendClient.send({ type: 'REMATCH_REQUEST' });
        $('btn-dialog-rematch').textContent = 'Waiting for Friend...';
        $('btn-dialog-rematch').disabled = true;
      }
      return;
    }
    $('result-dialog').close();
    startNewMatch();
  });

  // Match Chat Modal Events
  $('btn-open-chat').addEventListener('click', () => {
    $('chat-unread-dot').hidden = true;
    $('chat-dialog').showModal();
  });
  $('btn-close-chat').addEventListener('click', () => $('chat-dialog').close());
  $('chat-quick-emotes').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-emote]');
    if (!btn || !friendMode || !friendClient?.isConnected) return;
    const text = btn.dataset.emote;
    appendChatMessage('me', text);
    friendClient.send({ type: 'CHAT_MSG', text });
  });
  $('chat-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = $('chat-input');
    const text = inp.value.trim().slice(0, 160);
    if (!text || !friendMode || !friendClient?.isConnected) return;
    inp.value = '';
    appendChatMessage('me', text);
    friendClient.send({ type: 'CHAT_MSG', text });
  });
  $('btn-dialog-scan').addEventListener('click', () => {
    $('result-dialog').close();
    switchTab('scan');
  });

  // 3-Step Card Scanner Wizard Wiring (Adobe Scan Live Auto-Capture)
  const syncAutoToggleButtons = () => {
    [$('btn-wiz-auto-1'), $('btn-wiz-auto-2')].forEach((b) => {
      if (!b) return;
      b.textContent = autoCaptureEnabled ? '⚡ Auto: ON' : '⚡ Auto: OFF';
      b.classList.toggle('is-off', !autoCaptureEnabled);
    });
    if (activeLiveScanner) activeLiveScanner.setAutoCapture(autoCaptureEnabled);
  };

  const captureFrontFromVideo = async (videoEl, cropRectNorm) => {
    playDiceSfx('shutter');
    triggerHaptic([18, 30, 24]);
    scanFrontImageUrl = await compressImageSource(videoEl, 420, 0.84, cropRectNorm);
    stopScannerCamera();
    $('front-placeholder').hidden = true;
    $('scan-front-img').src = scanFrontImageUrl;
    $('scan-front-img').hidden = false;
    $('btn-wiz-front-cam').hidden = true;
    $('btn-wiz-front-retake').hidden = false;
    $('btn-wiz-to-step2').hidden = false;
  };

  const captureBackFromVideo = async (videoEl, cropRectNorm) => {
    playDiceSfx('shutter');
    triggerHaptic([18, 30, 24]);
    $('btn-wiz-back-snap').disabled = true;
    // Grab full-res frame immediately, then stop camera before OCR so iOS stays cool & fast
    const snapCanvas = document.createElement('canvas');
    snapCanvas.width = videoEl.videoWidth || 1080;
    snapCanvas.height = videoEl.videoHeight || 1440;
    snapCanvas.getContext('2d').drawImage(videoEl, 0, 0, snapCanvas.width, snapCanvas.height);
    const snapUrl = snapCanvas.toDataURL('image/jpeg', 0.92);
    stopScannerCamera();
    await processBackOfCardForStats(snapUrl, cropRectNorm);
    $('btn-wiz-back-snap').disabled = false;
  };

  const startWizardCamera = async (stepNum) => {
    stopScannerCamera();
    const videoEl = stepNum === 1 ? $('wiz-video-1') : $('wiz-video-2');
    const stageEl = stepNum === 1 ? $('wiz-stage-1') : $('wiz-stage-2');
    const overlayEl = stepNum === 1 ? $('wiz-overlay-1') : $('wiz-overlay-2');
    const hudEl = stepNum === 1 ? $('wiz-hud-1') : $('wiz-hud-2');
    const autoBtn = stepNum === 1 ? $('btn-wiz-auto-1') : $('btn-wiz-auto-2');
    const phEl = stepNum === 1 ? $('front-placeholder') : $('back-placeholder');
    const imgEl = stepNum === 1 ? $('scan-front-img') : $('scan-back-img');
    const camBtn = stepNum === 1 ? $('btn-wiz-front-cam') : $('btn-wiz-back-cam');
    const snapBtn = stepNum === 1 ? $('btn-wiz-front-snap') : $('btn-wiz-back-snap');

    try {
      phEl.hidden = true;
      imgEl.hidden = true;
      videoEl.hidden = false;
      hudEl.hidden = false;
      autoBtn.hidden = false;
      camBtn.hidden = true;
      snapBtn.hidden = false;
      syncAutoToggleButtons();

      activeStream = await startCamera(videoEl);
      activeLiveScanner = createLiveCardScanner({
        videoEl,
        overlayCanvas: overlayEl,
        stageEl,
        mode: stepNum === 1 ? 'front' : 'back',
        autoCapture: autoCaptureEnabled,
        onStateChange: ({ state, hint }) => {
          hudEl.textContent = hint;
          hudEl.dataset.state = state;
          if (state === 'HOLD_STEADY') triggerHaptic(10);
        },
        onAutoCapture: (cropRectNorm) => {
          if (stepNum === 1) captureFrontFromVideo(videoEl, cropRectNorm);
          else captureBackFromVideo(videoEl, cropRectNorm);
        },
      });
      activeLiveScanner.start();
    } catch (err) {
      stopScannerCamera();
      phEl.hidden = false;
      $('ocr-status').textContent = err.message;
    }
  };

  [$('btn-wiz-auto-1'), $('btn-wiz-auto-2')].forEach((b) => {
    b?.addEventListener('click', () => {
      autoCaptureEnabled = !autoCaptureEnabled;
      syncAutoToggleButtons();
    });
  });

  $('btn-wiz-front-cam').addEventListener('click', () => startWizardCamera(1));
  $('btn-wiz-front-retake').addEventListener('click', () => startWizardCamera(1));
  $('btn-wiz-front-snap').addEventListener('click', async () => {
    const videoEl = $('wiz-video-1');
    const cropNorm =
      activeLiveScanner?.getCurrentCropRectNorm() ||
      getCameraGuideCropRect(videoEl, $('wiz-guide-1'));
    await captureFrontFromVideo(videoEl, cropNorm);
  });

  $('file-front-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      stopScannerCamera();
      scanFrontImageUrl = await compressImageSource(file, 420, 0.84);
      $('front-placeholder').hidden = true;
      $('scan-front-img').src = scanFrontImageUrl;
      $('scan-front-img').hidden = false;
      $('btn-wiz-front-cam').hidden = true;
      $('btn-wiz-front-retake').hidden = false;
      $('btn-wiz-to-step2').hidden = false;
    } catch (err) {
      $('ocr-status').textContent = err.message || 'Could not load front photo.';
    } finally {
      e.target.value = '';
    }
  });

  $('btn-type-athlete').addEventListener('click', () => {
    scanCardType = 'athlete';
    $('btn-type-athlete').classList.add('is-active');
    $('btn-type-coach').classList.remove('is-active');
    $('btn-wiz-to-step2').textContent = 'Next: Pick Player →';
  });
  $('btn-type-coach').addEventListener('click', () => {
    scanCardType = 'coach';
    $('btn-type-coach').classList.add('is-active');
    $('btn-type-athlete').classList.remove('is-active');
    $('btn-wiz-to-step2').textContent = 'Next: Save Coach Card →';
  });

  $('btn-wiz-to-step2').addEventListener('click', () => {
    if (scanCardType === 'coach') {
      if (!$('input-name').value.trim()) $('input-name').value = 'Head Coach';
      $('wiz-step3-msg').textContent = '📋 Coach Card ready! Pulling it from your deck grants an instant 2× Coaching Assist (+50% ATK & +2 ⚡).';
      setWizardStep(3);
    } else {
      setWizardStep(2);
      runFrontNameAutoDetect(scanFrontImageUrl);
    }
  });
  $('btn-wiz-back-to-1').addEventListener('click', () => setWizardStep(1));

  // Step 2: Local Career-Averages Player Picker & Optional Back-Scan Fallback
  $('input-player-search')?.addEventListener('input', () => {
    renderCareerSearchResults();
  });

  $('career-sport-filters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-career-sport]');
    if (!btn) return;
    careerSportFilter = btn.dataset.careerSport || 'all';
    document.querySelectorAll('#career-sport-filters [data-career-sport]').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    renderCareerSearchResults();
  });

  $('player-search-results')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-career-id]');
    if (!row) return;
    const id = row.dataset.careerId;
    const match = CAREER_PLAYERS.find((p) => p.id === id);
    if (match) selectCareerPlayer(match);
  });

  $('btn-toggle-back-scan')?.addEventListener('click', () => {
    if ($('wiz-career-panel')) $('wiz-career-panel').hidden = true;
    if ($('wiz-back-ocr-panel')) $('wiz-back-ocr-panel').hidden = false;
  });

  $('btn-back-to-career')?.addEventListener('click', () => {
    stopScannerCamera();
    if ($('wiz-back-ocr-panel')) $('wiz-back-ocr-panel').hidden = true;
    if ($('wiz-career-panel')) $('wiz-career-panel').hidden = false;
  });

  $('btn-wiz-back-cam').addEventListener('click', () => startWizardCamera(2));
  $('btn-wiz-back-snap').addEventListener('click', async () => {
    const videoEl = $('wiz-video-2');
    const cropNorm =
      activeLiveScanner?.getCurrentCropRectNorm() ||
      getCameraGuideCropRect(videoEl, $('wiz-guide-2'));
    await captureBackFromVideo(videoEl, cropNorm);
  });

  $('file-back-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopScannerCamera();
    await processBackOfCardForStats(file);
    e.target.value = '';
  });

  $('btn-wiz-rescan').addEventListener('click', () => setWizardStep(2));
  $('btn-wiz-start-over').addEventListener('click', resetScanWizard);

  $('chk-manual-override').addEventListener('change', (e) => {
    manualOverrideUnlocked = e.target.checked;
    document.querySelectorAll('#dynamic-stat-fields input[data-stat-key]').forEach((inp) => {
      inp.readOnly = !manualOverrideUnlocked;
    });
    updateScanVerificationBadge();
    updateLiveCardPreview();
  });

  $('scan-sport-selector').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-scan-sport]');
    if (!btn) return;
    scanSport = btn.dataset.scanSport;
    renderScanSportSelector();
  });

  $('scan-form').addEventListener('input', () => {
    updateLiveCardPreview();
  });

  $('scan-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const newCard = collectScanCard();
    roster = addCardToRoster(newCard);
    recordBountyProgress('scans', 1);
    selectedLineupIds = [newCard.id, ...selectedLineupIds.filter((id) => id !== newCard.id)].slice(0, 4);
    resetScanWizard();
    if ($('scan-saved-card-preview')) {
      $('scan-saved-card-preview').innerHTML = renderCardMarkup(newCard, { showHp: false });
    }
    $('scan-saved-desc').textContent = `${newCard.name} (${SPORTS[newCard.sport].icon} ${getParallelLabel(newCard.rarity)} · OVR ${newCard.ovr}) is slabbed in your Binder!`;
    playDiceSfx('land', 6);
    $('scan-saved-dialog').showModal();
  });

  $('btn-saved-scan-more').addEventListener('click', () => {
    $('scan-saved-dialog').close();
    resetScanWizard();
    startWizardCamera(1);
  });

  // 3D Flip-to-Back via Double-Tap / Double-Click on the zoomed card
  const toggleInspectFlip = () => {
    const inner = $('inspect-flip-inner');
    if (!inner) return;
    inner.classList.toggle('is-flipped');
    triggerHaptic(8);
  };
  let lastInspectTapT = 0;
  $('inspect-flip-stage')?.addEventListener('dblclick', (e) => {
    e.preventDefault();
    toggleInspectFlip();
  });
  $('inspect-flip-stage')?.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastInspectTapT < 320) {
      e.preventDefault();
      lastInspectTapT = 0;
      toggleInspectFlip();
    } else {
      lastInspectTapT = now;
    }
  });

  $('btn-pin-inspect-card')?.addEventListener('click', () => {
    if (!inspectedCardId) return;
    if (selectedLineupIds.includes(inspectedCardId)) {
      selectedLineupIds = selectedLineupIds.filter((x) => x !== inspectedCardId);
    } else if (selectedLineupIds.length < 4) {
      selectedLineupIds = [...selectedLineupIds, inspectedCardId];
    } else {
      selectedLineupIds = [inspectedCardId, ...selectedLineupIds.slice(0, 3)];
    }
    const isPinned = selectedLineupIds.includes(inspectedCardId);
    $('btn-pin-inspect-card').textContent = isPinned ? '📌 Unpin from Opening 4' : '📌 Pin to Opening 4';
    renderBinder();
  });

  $('btn-delete-inspect-card')?.addEventListener('click', () => {
    if (!inspectedCardId || DEFAULT_STARTER_IDS.has(inspectedCardId)) return;
    roster = deleteCardFromRoster(inspectedCardId);
    selectedLineupIds = selectedLineupIds.filter((x) => x !== inspectedCardId);
    $('card-inspect-dialog').close();
    renderBinder();
    $('binder-status').textContent = '🗑 Card removed from your Binder.';
  });

  // Collector's Binder Search, Sort, My Scans Only & 3D 9-Pocket Page-Turning Book
  const turnBinderBookPage = (delta) => {
    if (!binderNinePocket) return;
    const next = binderPage + delta;
    if (next < 0 || next >= binderPageCount) return;
    const grid = $('binder-grid');
    const animClass = delta > 0 ? 'is-turning-next' : 'is-turning-prev';
    if (grid) {
      grid.classList.remove('is-turning-next', 'is-turning-prev');
      void grid.offsetWidth;
      grid.classList.add(animClass);
    }
    triggerHaptic(10);
    setTimeout(() => {
      binderPage = next;
      renderBinder();
    }, 185);
    setTimeout(() => {
      grid?.classList.remove('is-turning-next', 'is-turning-prev');
    }, 450);
  };

  $('btn-binder-prev')?.addEventListener('click', () => turnBinderBookPage(-1));
  $('btn-binder-next')?.addEventListener('click', () => turnBinderBookPage(1));

  $('btn-menu-open-friend')?.addEventListener('click', () => {
    $('friend-dialog')?.showModal();
  });

  $('binder-search')?.addEventListener('input', (e) => {
    binderSearchQuery = e.target.value.trim().toLowerCase();
    binderPage = 0;
    renderBinder();
  });
  $('binder-sort')?.addEventListener('change', (e) => {
    binderSortMode = e.target.value || 'ovr';
    binderPage = 0;
    renderBinder();
  });
  $('btn-binder-scans-only')?.addEventListener('click', () => {
    binderScansOnly = !binderScansOnly;
    binderPage = 0;
    renderBinder();
  });
  $('btn-binder-9pocket')?.addEventListener('click', () => {
    binderNinePocket = !binderNinePocket;
    binderPage = 0;
    renderBinder();
  });
  $('btn-reset-binder')?.addEventListener('click', () => {
    $('reset-binder-dialog')?.showModal();
  });
  $('btn-cancel-reset-binder')?.addEventListener('click', () => {
    $('reset-binder-dialog')?.close();
  });
  $('btn-confirm-reset-binder')?.addEventListener('click', () => {
    $('reset-binder-dialog')?.close();
    roster = resetRosterToStarter();
    selectedLineupIds = [];
    binderScansOnly = false;
    binderSearchQuery = '';
    if ($('binder-search')) $('binder-search').value = '';
    renderBinder();
    $('binder-status').textContent = '🧹 Binder reset cleanly to the 20-card Starter Deck (all original fake athletes).';
  });
  $('btn-saved-home').addEventListener('click', () => {
    $('scan-saved-dialog').close();
    showStartMenu();
  });
  $('btn-saved-binder').addEventListener('click', () => {
    $('scan-saved-dialog').close();
    switchTab('binder');
  });

  // Third-Party Digital Card Vault Sync Controller
  let selectedVaultProvider = VAULT_PROVIDERS[0];

  const renderVaultProviders = () => {
    const el = $('vault-provider-chips');
    if (!el) return;
    el.innerHTML = VAULT_PROVIDERS.map(
      (p) =>
        `<button type="button" class="chip-btn ${p.id === selectedVaultProvider.id ? 'is-active' : ''}" data-vault-provider="${p.id}">${p.icon} ${escapeHtml(p.name)}</button>`
    ).join('');
  };

  const commitVaultCards = (cards, label) => {
    if (!cards.length) {
      $('vault-sync-status').textContent = 'No valid cards found in that vault payload.';
      return;
    }
    const { merged, addedCount } = mergeImportedCards(cards);
    roster = merged;
    renderBinder();
    $('vault-sync-status').textContent = `✅ Synced ${addedCount} playable slab${addedCount === 1 ? '' : 's'} from ${label} into your Binder!`;
    $('binder-status').textContent = `🔗 Synced ${addedCount} slab${addedCount === 1 ? '' : 's'} from ${label}.`;
    playDiceSfx('land', 6);
  };

  $('btn-open-vault-sync')?.addEventListener('click', () => {
    renderVaultProviders();
    $('vault-sync-status').textContent = '';
    $('vault-sync-dialog')?.showModal();
  });

  $('btn-close-vault-sync')?.addEventListener('click', () => {
    $('vault-sync-dialog')?.close();
  });

  $('vault-provider-chips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-vault-provider]');
    if (!btn) return;
    const found = VAULT_PROVIDERS.find((p) => p.id === btn.dataset.vaultProvider);
    if (found) {
      selectedVaultProvider = found;
      renderVaultProviders();
      $('vault-sync-status').textContent = `${found.icon} ${found.name}: ${found.desc}`;
    }
  });

  $('file-vault-import')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const cards = parseVaultFileContent(text, selectedVaultProvider.name);
      commitVaultCards(cards, selectedVaultProvider.name);
    } catch (err) {
      $('vault-sync-status').textContent = err.message || 'Could not parse vault file.';
    } finally {
      e.target.value = '';
    }
  });

  $('btn-vault-fetch-api')?.addEventListener('click', async () => {
    const url = $('input-vault-url')?.value || '';
    const token = $('input-vault-token')?.value || '';
    $('vault-sync-status').textContent = `Connecting to ${selectedVaultProvider.name} endpoint...`;
    try {
      const cards = await fetchPartnerVaultEndpoint(url, token, selectedVaultProvider.name);
      commitVaultCards(cards, selectedVaultProvider.name);
    } catch (err) {
      $('vault-sync-status').textContent = err.message || 'Could not reach partner endpoint (check HTTPS & CORS).';
    }
  });

  $('btn-vault-demo')?.addEventListener('click', () => {
    const cards = DEMO_VAULT_SLABS.map((r) => normalizeVaultRecord(r, r.provider)).filter(Boolean);
    commitVaultCards(cards, 'Demo Graded Vault');
  });

  // Binder Export & Import (includes embedded scanned card images)
  $('btn-export-binder').addEventListener('click', () => {
    exportBinderFile(roster);
    $('binder-status').textContent = `✅ Exported ${roster.length} cards (with all scanned images) to a backup JSON file!`;
  });

  $('file-import-binder').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cards) ? parsed.cards : null;
      if (!rawList) {
        throw new Error('Invalid binder file. Please choose a STAT CLASH .json export.');
      }
      const sanitized = rawList
        .map((c) => {
          const clean = sanitizeRemoteCard(c);
          if (!clean) return null;
          clean.verified = Boolean(c.verified);
          clean.verificationSource = typeof c.verificationSource === 'string' ? c.verificationSource.slice(0, 24) : null;
          clean.vaultGrade = typeof c.vaultGrade === 'string' ? c.vaultGrade.slice(0, 18) : null;
          clean.vaultProvider = typeof c.vaultProvider === 'string' ? c.vaultProvider.slice(0, 28) : null;
          clean.scanHash = typeof c.scanHash === 'string' ? c.scanHash.slice(0, 24) : null;
          return clean;
        })
        .filter(Boolean);

      const { merged, addedCount, updatedCount } = mergeImportedCards(sanitized);
      roster = merged;
      renderBinder();
      const parts = [];
      if (addedCount > 0) parts.push(`${addedCount} new`);
      if (updatedCount > 0) parts.push(`${updatedCount} updated`);
      $('binder-status').textContent =
        parts.length > 0
          ? `✅ Imported ${parts.join(' & ')} card${addedCount + updatedCount === 1 ? '' : 's'} (with front & back art) into your Binder!`
          : 'No valid cards found in that file.';
    } catch (err) {
      $('binder-status').textContent = err.message || 'Could not import binder file.';
    } finally {
      e.target.value = '';
    }
  });

  // Binder Filter & Lineup Selection
  $('starter-lineup-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lineup-preset]');
    if (!btn) return;
    const preset = DEFAULT_LINEUP_PRESETS.find((p) => p.id === btn.dataset.lineupPreset);
    if (!preset) return;
    roster = ensureStarterDeckInRoster();
    selectedLineupIds = [...preset.cardIds];
    renderBinder();
    startNewMatch();
  });

  $('binder-filters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    binderFilter = btn.dataset.filter;
    renderBinder();
  });

  $('binder-grid').addEventListener('click', (e) => {
    const wrap = e.target.closest('[data-binder-id]');
    if (!wrap) return;
    const targetCard = roster.find((c) => c.id === wrap.dataset.binderId);
    if (targetCard) openCardInspector(targetCard);
  });
}

// --- Bootstrap ---
applySelectedPlaymat();
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

renderScanSportSelector();
setupFriendClient();
initEvents();
const previewMode = new URLSearchParams(location.search).get('preview');
if (previewMode === 'battle' || previewMode === 'attack') {
  startNewMatch();
  $('coin-overlay').hidden = true;
  coinFlipActive = false;
  battle.turn = 'player';
  battle.busy = false;
  renderBattle();
  if (previewMode === 'attack') openAttackModal();
} else {
  showStartMenu();
}
