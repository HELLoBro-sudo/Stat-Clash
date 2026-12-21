/**
 * STAT CLASH — Secure Private Friend-Code Multiplayer
 *
 * Security model:
 * - Browser-sandboxed WebRTC DataChannels (mandatory DTLS end-to-end encryption).
 * - CSPRNG room codes via crypto.getRandomValues() (unguessable, single-guest locked).
 * - Strict message allowlist + payload sanitization (zero eval, zero raw HTML,
 *   clamped stats, and safe image URL checks).
 * - Automatic BroadcastChannel fallback for instant offline/local two-tab testing.
 */
import { SPORTS } from './engine.js';

const ALLOWED_TYPES = new Set([
  'SYNC_INIT',
  'COIN_PROMPT',
  'COIN_FLIP_EXEC',
  'COIN_DECISION',
  'ACTION_ATTACK',
  'ACTION_COACH',
  'ACTION_TAG',
  'ACTION_DRAW',
  'ACTION_MILL',
  'ACTION_END_TURN',
  'REMATCH_REQUEST',
  'REMATCH_ACCEPT',
  'CHAT_MSG',
]);

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates a cryptographically strong, human-readable room code (e.g. SC-7K4M-9P2X).
 */
export function generateRoomCode() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let chars = '';
  for (let i = 0; i < bytes.length; i++) {
    chars += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `SC-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

function normalizeCode(code) {
  return String(code || '')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .trim();
}

function isSafeImageUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (/^https:\/\/[^\s"'<>]{8,500}$/i.test(url.trim())) return true;
  if (url.length > 160000) return false; // Cap embedded base64 payload size (~160KB)
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(url)) return true;
  if (url.startsWith('data:image/svg+xml;utf8,')) {
    try {
      const decoded = decodeURIComponent(url.slice('data:image/svg+xml;utf8,'.length));
      if (/<script|on\w+\s*=|javascript:/i.test(decoded)) return false;
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Sanitizes an untrusted remote athlete card before rendering or using in battle.
 */
export function sanitizeRemoteCard(card) {
  if (!card || typeof card !== 'object') return null;
  const sport = SPORTS[card.sport] ? card.sport : 'basketball';
  const clampNum = (v, min, max, fallback) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : fallback;
  };
  const cleanText = (v, maxLen, fallback) =>
    String(v ?? fallback)
      .replace(/[<>]/g, '')
      .trim()
      .slice(0, maxLen) || fallback;

  if (card.cardType === 'coach') {
    return {
      id: cleanText(card.id, 48, `coach_${Math.random().toString(36).slice(2, 8)}`),
      cardType: 'coach',
      name: cleanText(card.name, 36, 'Head Coach'),
      sport,
      team: cleanText(card.team, 28, 'Coaching Staff'),
      position: 'COACH',
      year: cleanText(card.year, 8, '2024'),
      rarity: 'Coach Assist',
      ovr: 99,
      level: 1,
      xp: 0,
      stats: { maxHp: 0, atk: 0, def: 0, spd: 0 },
      moves: [],
      benchPassive: { name: '2× Coaching Assist', desc: 'Instant +50% Attack & +2 Energy when drawn!' },
      imageUrl: isSafeImageUrl(card.imageUrl) ? card.imageUrl : null,
      backImageUrl: isSafeImageUrl(card.backImageUrl) ? card.backImageUrl : null,
    };
  }

  const maxHp = clampNum(card.stats?.maxHp, 60, 260, 120);
  const currentHp = clampNum(card.currentHp ?? maxHp, 0, maxHp, maxHp);

  return {
    id: cleanText(card.id, 48, `remote_${Math.random().toString(36).slice(2, 8)}`),
    cardType: 'athlete',
    name: cleanText(card.name, 36, 'Friend Athlete'),
    sport,
    team: cleanText(card.team, 28, 'Rival'),
    position: cleanText(card.position, 10, 'STAR'),
    year: cleanText(card.year, 8, '2024'),
    rarity: cleanText(card.rarity, 18, 'Starter'),
    ovr: clampNum(card.ovr, 1, 99, 75),
    level: clampNum(card.level, 1, 50, 1),
    xp: clampNum(card.xp, 0, 100000, 0),
    rawStats: card.rawStats && typeof card.rawStats === 'object' ? { ...card.rawStats } : undefined,
    stats: {
      maxHp,
      atk: clampNum(card.stats?.atk, 10, 90, 32),
      def: clampNum(card.stats?.def, 5, 80, 22),
      spd: clampNum(card.stats?.spd, 5, 90, 28),
    },
    currentHp,
    moves: Array.isArray(card.moves) && card.moves.length >= 2
      ? card.moves.slice(0, 2).map((m, i) => ({
          name: cleanText(m.name, 28, i === 0 ? 'Quick Strike' : 'Power Surge'),
          cost: i === 0 ? 1 : 2,
          power: clampNum(m.power, 10, 140, i === 0 ? 30 : 48),
          critBonus: i === 1 ? 0.15 : 0,
          type: i === 0 ? 'basic' : 'signature',
        }))
      : [
          { name: 'Quick Strike', cost: 1, power: 30, type: 'basic' },
          { name: 'Power Surge', cost: 2, power: 48, critBonus: 0.15, type: 'signature' },
        ],
    benchPassive: SPORTS[sport].benchPassive,
    imageUrl: isSafeImageUrl(card.imageUrl) ? card.imageUrl : null,
    backImageUrl: isSafeImageUrl(card.backImageUrl) ? card.backImageUrl : null,
  };
}

function validateIncomingPacket(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!ALLOWED_TYPES.has(raw.type)) return null;
  return raw;
}

async function loadPeerJs() {
  if (window.Peer) return window.Peer;
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    script.crossOrigin = 'anonymous';
    script.onload = resolve;
    script.onerror = () => reject(new Error('P2P signaling unavailable offline'));
    document.head.appendChild(script);
  });
  return window.Peer;
}

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

export class FriendRoomClient {
  constructor({ onStatus, onConnected, onMessage, onDisconnected }) {
    this.onStatus = onStatus || (() => {});
    this.onConnected = onConnected || (() => {});
    this.onMessage = onMessage || (() => {});
    this.onDisconnected = onDisconnected || (() => {});

    this.role = null; // 'host' | 'guest'
    this.roomCode = null;
    this.transport = null; // 'webrtc' | 'local'
    this.peer = null;
    this.conn = null;
    this.bc = null;
    this.locked = false;
    this._connectTimer = null;

    // Reconnect signaling socket automatically when returning from texting a friend code on mobile
    this._onVisibility = () => {
      if (document.visibilityState === 'visible' && this.peer && this.peer.disconnected && !this.peer.destroyed) {
        try {
          this.peer.reconnect();
          if (!this.locked) {
            this.onStatus(`🔄 Reconnected room ${this.roomCode} — waiting for friend...`);
          }
        } catch {}
      }
    };
    document.addEventListener('visibilitychange', this._onVisibility);
  }

  get isConnected() {
    return Boolean(this.conn?.open || (this.bc && this.locked));
  }

  async createRoom() {
    this.disconnect();
    this.role = 'host';
    this.roomCode = generateRoomCode();
    this.locked = false;

    // Always open local BroadcastChannel for instant same-browser testing
    this._setupLocalChannel(this.roomCode);

    try {
      this.onStatus(`Setting up encrypted room ${this.roomCode}...`);
      const Peer = await loadPeerJs();
      const peerId = `statclash-${this.roomCode.toLowerCase()}`;
      this.peer = new Peer(peerId, {
        debug: 0,
        secure: true,
        config: ICE_CONFIG,
      });

      this.peer.on('open', () => {
        this.onStatus(`🔒 Encrypted room ${this.roomCode} active — share code with your friend.`);
      });

      this.peer.on('disconnected', () => {
        if (!this.peer?.destroyed) {
          setTimeout(() => {
            try {
              if (this.peer?.disconnected && !this.peer.destroyed) this.peer.reconnect();
            } catch {}
          }, 1000);
        }
      });

      this.peer.on('connection', (conn) => {
        // Single-guest security lock: reject any 3rd party attempting to join
        if (this.locked) {
          conn.close();
          return;
        }
        this.locked = true;
        this.transport = 'webrtc';
        this.conn = conn;
        this._wireWebRtcConn(conn);
      });

      this.peer.on('error', (err) => {
        const type = err?.type || 'network';
        this.onStatus(`P2P signaling warning (${type}) — tap Create Friend Code again if friend can't join.`);
      });
    } catch {
      this.onStatus(`Room ${this.roomCode} active (Local tab mode — P2P relay offline).`);
    }

    return this.roomCode;
  }

  async joinRoom(rawCode) {
    const code = normalizeCode(rawCode);
    if (!code || code.length < 6) {
      throw new Error('Enter a valid friend code (e.g. SC-7K4M-9P2X).');
    }
    this.disconnect();
    this.role = 'guest';
    this.roomCode = code;
    this.locked = false;

    this._setupLocalChannel(code);
    // Ping local channel first (for instant two-tab testing)
    this.bc?.postMessage({ _ctrl: 'LOCAL_HELLO', from: 'guest' });

    try {
      this.onStatus(`Connecting securely to ${code}...`);
      const Peer = await loadPeerJs();
      this.peer = new Peer({
        debug: 0,
        secure: true,
        config: ICE_CONFIG,
      });

      this.peer.on('open', () => {
        if (this.locked) return; // Already connected via local channel
        const targetId = `statclash-${code.toLowerCase()}`;
        const conn = this.peer.connect(targetId, { reliable: true, serialization: 'json' });
        this.conn = conn;
        this.transport = 'webrtc';
        this._wireWebRtcConn(conn);

        this._connectTimer = setTimeout(() => {
          if (!this.isConnected) {
            this.onStatus(
              `Connection timed out for ${code}. Make sure Host stayed on the page, both devices aren't on VPN/Private Relay, and try Join again.`
            );
          }
        }, 12000);
      });

      this.peer.on('error', (err) => {
        if (!this.locked) {
          const type = err?.type || 'network';
          if (type === 'peer-unavailable') {
            this.onStatus(`Room ${code} not found. Ask your friend to generate a fresh code and keep the tab open.`);
          } else {
            this.onStatus(`P2P connection error (${type}). Check network/VPN and tap Join again.`);
          }
        }
      });
    } catch {
      this.onStatus(`Trying local tab connection for ${code}...`);
    }
  }

  _setupLocalChannel(code) {
    if (typeof BroadcastChannel === 'undefined') return;
    this.bc = new BroadcastChannel(`statclash_room_${code}`);
    this.bc.onmessage = (ev) => {
      const data = ev.data;
      if (!data || typeof data !== 'object') return;
      if (data._ctrl === 'LOCAL_HELLO' && this.role === 'host' && !this.locked) {
        this.locked = true;
        this.transport = 'local';
        this.bc.postMessage({ _ctrl: 'LOCAL_ACK', from: 'host' });
        this.onStatus(`🔒 Connected locally to friend in ${this.roomCode}`);
        this.onConnected({ role: this.role, roomCode: this.roomCode, transport: 'local' });
        return;
      }
      if (data._ctrl === 'LOCAL_ACK' && this.role === 'guest' && !this.locked) {
        this.locked = true;
        this.transport = 'local';
        this.onStatus(`🔒 Connected locally to host in ${this.roomCode}`);
        this.onConnected({ role: this.role, roomCode: this.roomCode, transport: 'local' });
        return;
      }
      if (data._ctrl === 'LOCAL_LEAVE') {
        this.disconnect();
        this.onDisconnected();
        return;
      }
      if (data._sender === this.role) return;
      const valid = validateIncomingPacket(data.payload);
      if (valid) this.onMessage(valid);
    };
  }

  _wireWebRtcConn(conn) {
    conn.on('open', () => {
      if (this._connectTimer) {
        clearTimeout(this._connectTimer);
        this._connectTimer = null;
      }
      this.locked = true;
      this.onStatus(`🔒 Encrypted P2P match connected (${this.roomCode})`);
      this.onConnected({ role: this.role, roomCode: this.roomCode, transport: 'webrtc' });
    });
    conn.on('data', (raw) => {
      const valid = validateIncomingPacket(raw);
      if (valid) this.onMessage(valid);
    });
    conn.on('error', () => {
      this.onStatus(`Connection interrupted (${this.roomCode}). Try reconnecting.`);
    });
    conn.on('close', () => {
      // Ignore stale close events from an intentionally disconnected previous session
      if (this.conn !== conn) return;
      this.disconnect();
      this.onDisconnected();
    });
  }

  send(payload) {
    if (!payload || !ALLOWED_TYPES.has(payload.type)) return;
    if (this.transport === 'webrtc' && this.conn?.open) {
      this.conn.send(payload);
    } else if (this.transport === 'local' && this.bc) {
      this.bc.postMessage({ _sender: this.role, payload });
    }
  }

  disconnect() {
    if (this._connectTimer) {
      clearTimeout(this._connectTimer);
      this._connectTimer = null;
    }
    const oldConn = this.conn;
    const oldPeer = this.peer;
    const oldBc = this.bc;
    this.conn = null;
    this.peer = null;
    this.bc = null;
    this.locked = false;
    this.transport = null;

    if (oldBc) {
      try {
        oldBc.postMessage({ _ctrl: 'LOCAL_LEAVE' });
      } catch {}
      try {
        oldBc.close();
      } catch {}
    }
    try {
      oldConn?.close();
    } catch {}
    try {
      oldPeer?.destroy();
    } catch {}
  }
}
