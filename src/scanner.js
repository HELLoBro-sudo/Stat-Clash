/**
 * STAT CLASH — Front & Back Card Scanner, High-Contrast OCR & Table Stat Parser
 *
 * Step 1: Capture/upload Front of Card (compressed artwork).
 * Step 2: Capture/upload Back of Card -> preprocess contrast -> run Tesseract.js OCR
 *         -> extract sport, name, year, and stats automatically -> compute SHA-256
 *         scan fingerprint for Verified Scan anti-cheat badge.
 */

/**
 * Resizes an image (File or Video frame) to a compact JPEG data URL.
 */
export function compressImageSource(source, maxWidth = 420, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const draw = (w, h) => {
      const scale = Math.min(1, maxWidth / Math.max(1, w));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };

    if (source instanceof HTMLVideoElement) {
      draw(source.videoWidth || 420, source.videoHeight || 560);
      return;
    }

    if (source instanceof File || source instanceof Blob) {
      const img = new Image();
      const url = URL.createObjectURL(source);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const scale = Math.min(1, maxWidth / Math.max(1, img.width));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
      return;
    }

    reject(new Error('Unsupported image source'));
  });
}

/**
 * Produces a higher-resolution, grayscale + high-contrast image specifically
 * tuned for reading small printed stat tables on the back of sports cards.
 */
export function preprocessBackForOCR(source) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const process = (w, h, drawFn) => {
      const scale = Math.min(1.5, 1100 / Math.max(1, w));
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.filter = 'grayscale(100%) contrast(155%) brightness(105%)';
      drawFn(canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/png'));
    };

    if (source instanceof HTMLVideoElement) {
      process(source.videoWidth || 720, source.videoHeight || 960, (cw, ch) => {
        ctx.drawImage(source, 0, 0, cw, ch);
      });
      return;
    }

    if (source instanceof File || source instanceof Blob) {
      const img = new Image();
      const url = URL.createObjectURL(source);
      img.onload = () => {
        URL.revokeObjectURL(url);
        process(img.width, img.height, (cw, ch) => {
          ctx.drawImage(img, 0, 0, cw, ch);
        });
      };
      img.onerror = (err) => {
        URL.revokeObjectURL(url);
        reject(err);
      };
      img.src = url;
      return;
    }

    if (typeof source === 'string') {
      const img = new Image();
      img.onload = () => {
        process(img.width, img.height, (cw, ch) => {
          ctx.drawImage(img, 0, 0, cw, ch);
        });
      };
      img.onerror = reject;
      img.src = source;
      return;
    }

    reject(new Error('Unsupported OCR image source'));
  });
}

/**
 * Computes a short SHA-256 fingerprint of the back-of-card photo + extracted stats
 * to tag genuinely scanned cards as Verified.
 */
export async function computeScanFingerprint(backImageDataUrl, rawStats) {
  try {
    const payload = `${(backImageDataUrl || '').slice(0, 4096)}|${JSON.stringify(rawStats)}`;
    const buf = new TextEncoder().encode(payload);
    const hashBuf = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex.slice(0, 12).toUpperCase();
  } catch {
    return `VER${Date.now().toString(36).toUpperCase().slice(-6)}`;
  }
}

/**
 * Starts the device camera (preferring rear camera on phones).
 */
export async function startCamera(videoEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API not available in this browser. Use "Upload Photo" instead.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1080 }, height: { ideal: 1440 } },
    audio: false,
  });
  videoEl.srcObject = stream;
  await videoEl.play();
  return stream;
}

export function stopCamera(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

/**
 * Parses raw OCR text from the back of a physical trading card.
 * Supports both labeled stats ("28.4 PPG, 7.5 RPG") and tabular card backs
 * (column headers like PTS REB AST STL BLK followed by season/career numeric rows).
 */
export function parseStatLine(text, sportHint = null) {
  const rawText = String(text || '');
  const clean = rawText.replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const upper = clean.toUpperCase();

  // Auto-detect sport from trading card column headers or keywords
  let detectedSport = sportHint;
  if (!detectedSport) {
    if (/\b(PPG|RPG|APG|BPG|SPG|NBA|WNBA|FG%|3P%|REB|AST)\b/.test(upper)) detectedSport = 'basketball';
    else if (/\b(AVG|HR|RBI|SB|OBP|SLG|MLB|ERA|BA|AB)\b/.test(upper)) detectedSport = 'baseball';
    else if (/\b(YDS|TD|TDS|TKL|SCK|QBR|YPC|NFL|REC|ATT|COMP|RUSH)\b/.test(upper)) detectedSport = 'football';
    else if (/\b(TOI|PIM|NHL|SOG|HIT|BLK|SHG|PPG)\b/.test(upper) && /\b(G|A|PTS)\b/.test(upper)) detectedSport = 'hockey';
    else detectedSport = 'basketball';
  }

  // Extract 4-digit card year if present
  const yearMatch = rawText.match(/\b(19[5-9]\d|20[0-2]\d)\b/);
  const detectedYear = yearMatch ? yearMatch[1] : null;

  // Best-effort athlete name from first clean alphabetic header line
  let detectedName = null;
  const lines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const line of lines.slice(0, 4)) {
    const lettersOnly = line.replace(/[^A-Za-z\s.'-]/g, '').trim();
    const words = lettersOnly.split(/\s+/).filter((w) => w.length >= 2);
    if (words.length >= 2 && words.length <= 4 && !/^(NBA|NFL|MLB|NHL|STATS|CAREER|TOTALS|SEASON|TEAM|YEAR)$/i.test(words[0])) {
      detectedName = words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ');
      break;
    }
  }

  const extract = (patterns) => {
    for (const pat of patterns) {
      const m = upper.match(pat);
      if (m && m[1] !== undefined) {
        const num = parseFloat(m[1]);
        if (Number.isFinite(num)) return num;
      }
    }
    return null;
  };

  const rawStats = {};

  if (detectedSport === 'basketball') {
    rawStats.ppg = extract([/(\d+(?:\.\d+)?)\s*(?:PPG|PTS)\b/, /\b(?:PPG|PTS)\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.rpg = extract([/(\d+(?:\.\d+)?)\s*(?:RPG|REB)\b/, /\b(?:RPG|REB)\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.apg = extract([/(\d+(?:\.\d+)?)\s*(?:APG|AST)\b/, /\b(?:APG|AST)\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.def = extract([
      /(\d+(?:\.\d+)?)\s*(?:STL\+BLK|SPG|BPG|STL|BLK|DEF)\b/,
      /\b(?:STL\+BLK|SPG|BPG|STL|BLK|DEF)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
  } else if (detectedSport === 'football') {
    rawStats.yds = extract([/(\d+(?:\.\d+)?)\s*YDS\b/, /\bYDS\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.td = extract([/(\d+(?:\.\d+)?)\s*TDS?\b/, /\bTDS?\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.tkl = extract([
      /(\d+(?:\.\d+)?)\s*(?:TKL\/SCK|TKL|SCK|TACKLES)\b/,
      /\b(?:TKL\/SCK|TKL|SCK|TACKLES)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
    rawStats.ypc = extract([
      /(\d+(?:\.\d+)?)\s*(?:EFF|QBR|YPC|RTG|AVG)\b/,
      /\b(?:EFF|QBR|YPC|RTG|AVG)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
  } else if (detectedSport === 'baseball') {
    rawStats.avg = extract([/(\.?\d+(?:\.\d+)?)\s*(?:AVG|BA)\b/, /\b(?:AVG|BA)\s*[:=]?\s*(\.?\d+(?:\.\d+)?)/]);
    rawStats.hr = extract([/(\d+)\s*HR\b/, /\bHR\s*[:=]?\s*(\d+)/]);
    rawStats.rbi = extract([/(\d+)\s*RBI\b/, /\bRBI\s*[:=]?\s*(\d+)/]);
    rawStats.sb = extract([/(\d+)\s*SB\b/, /\bSB\s*[:=]?\s*(\d+)/]);
  } else if (detectedSport === 'hockey') {
    rawStats.goals = extract([/(\d+)\s*G\b/, /\bG\s*[:=]?\s*(\d+)/]);
    rawStats.assists = extract([/(\d+)\s*A\b/, /\bA\s*[:=]?\s*(\d+)/]);
    rawStats.hits = extract([
      /(\d+)\s*(?:HIT\+BLK|HITS?|BLK)\b/,
      /\b(?:HIT\+BLK|HITS?|BLK)\s*[:=]?\s*(\d+)/,
    ]);
    rawStats.toi = extract([/(\d+(?:\.\d+)?)\s*TOI\b/, /\bTOI\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
  }

  // Fallback for tabular card backs: if fewer than 2 labeled stats matched,
  // inspect numeric rows (preferring the last/totals row) to populate plausible stats.
  const foundKeys = Object.keys(rawStats).filter((k) => rawStats[k] !== null);
  if (foundKeys.length < 2) {
    const numericRows = lines
      .map((l) => (l.match(/\b\.?\d+(?:\.\d+)?\b/g) || []).map(Number).filter((n) => Number.isFinite(n) && n < 1900))
      .filter((nums) => nums.length >= 4);

    if (numericRows.length > 0) {
      const row = numericRows[numericRows.length - 1];
      if (detectedSport === 'basketball') {
        const decimals = row.filter((n) => n > 0 && n <= 45);
        if (decimals.length >= 3) {
          rawStats.ppg = rawStats.ppg ?? Math.max(...decimals);
          rawStats.rpg = rawStats.rpg ?? decimals[1];
          rawStats.apg = rawStats.apg ?? decimals[2];
          rawStats.def = rawStats.def ?? Math.min(4.5, decimals[decimals.length - 1]);
        }
      } else if (detectedSport === 'baseball') {
        const avgCand = row.find((n) => (n > 0.12 && n < 0.48) || (n >= 150 && n <= 450));
        if (avgCand) rawStats.avg = rawStats.avg ?? (avgCand > 1 ? avgCand / 1000 : avgCand);
        const ints = row.filter((n) => Number.isInteger(n) && n >= 0 && n <= 160);
        if (ints.length >= 2) {
          rawStats.hr = rawStats.hr ?? Math.min(60, ints[0]);
          rawStats.rbi = rawStats.rbi ?? Math.min(140, ints[1]);
          rawStats.sb = rawStats.sb ?? Math.min(60, ints[2] ?? 10);
        }
      } else if (detectedSport === 'football') {
        const bigYds = row.find((n) => n >= 200 && n <= 5500);
        if (bigYds) rawStats.yds = rawStats.yds ?? bigYds;
        const smalls = row.filter((n) => n >= 1 && n <= 140);
        if (smalls.length >= 2) {
          rawStats.td = rawStats.td ?? Math.min(45, smalls[0]);
          rawStats.tkl = rawStats.tkl ?? smalls[1];
          rawStats.ypc = rawStats.ypc ?? (smalls[2] ?? 75);
        }
      } else if (detectedSport === 'hockey') {
        const vals = row.filter((n) => n >= 1 && n <= 260);
        if (vals.length >= 3) {
          rawStats.goals = rawStats.goals ?? Math.min(65, vals[0]);
          rawStats.assists = rawStats.assists ?? Math.min(95, vals[1]);
          rawStats.hits = rawStats.hits ?? vals[2];
          rawStats.toi = rawStats.toi ?? Math.min(26, Math.max(12, vals[3] ?? 19));
        }
      }
    }
  }

  // Clean out nulls
  for (const k of Object.keys(rawStats)) {
    if (rawStats[k] === null) delete rawStats[k];
  }

  return {
    sport: detectedSport,
    rawStats,
    detectedName,
    detectedYear,
    matchedCount: Object.keys(rawStats).length,
  };
}

/**
 * Runs client-side OCR via Tesseract.js (loaded lazily when online) on the
 * preprocessed back-of-card image.
 */
export async function runCardOCR(imageDataUrl, onProgress = () => {}) {
  if (!window.Tesseract) {
    onProgress('Loading OCR engine...');
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('OCR engine unavailable offline. Connect to internet to auto-read card backs.'));
      document.head.appendChild(script);
    });
  }
  onProgress('Reading stats from back of card...');
  const result = await window.Tesseract.recognize(imageDataUrl, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress(`Auto-reading back of card... ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  return result?.data?.text || '';
}
