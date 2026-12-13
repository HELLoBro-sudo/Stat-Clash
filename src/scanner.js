/**
 * STAT CLASH — Card Scanner, Image Compression & Stat-Line Parser
 * Supports live rear camera capture, photo upload, smart regex stat extraction,
 * and optional on-device OCR (via lazy-loaded Tesseract.js when online).
 */

/**
 * Resizes an image (File or Video frame) to a compact card-sized JPEG data URL
 * so scanned cards persist cleanly in localStorage.
 */
export function compressImageSource(source, maxWidth = 360, quality = 0.78) {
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
      draw(source.videoWidth || 360, source.videoHeight || 480);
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
 * Starts the device camera (preferring rear camera on phones).
 */
export async function startCamera(videoEl) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera API not available in this browser. Use "Upload Photo" instead.');
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 960 } },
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
 * Parses a raw stat line from the back of a trading card into structured sport stats.
 * Handles both "28.4 PPG" and "PPG 28.4" patterns.
 */
export function parseStatLine(text, sportHint = null) {
  const clean = (text || '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  const upper = clean.toUpperCase();

  // Auto-detect sport if not explicitly provided
  let detectedSport = sportHint;
  if (!detectedSport) {
    if (/\b(PPG|RPG|APG|BPG|SPG)\b/.test(upper)) detectedSport = 'basketball';
    else if (/\b(AVG|HR|RBI|SB|OBP|SLG)\b/.test(upper)) detectedSport = 'baseball';
    else if (/\b(YDS|TD|TKL|SCK|QBR|YPC)\b/.test(upper)) detectedSport = 'football';
    else if (/\b(TOI|PIM|HIT|BLK|G\b.*\bA\b)\b/.test(upper)) detectedSport = 'hockey';
    else detectedSport = 'basketball';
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
    rawStats.ppg = extract([/(\d+(?:\.\d+)?)\s*PPG\b/, /\bPPG\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.rpg = extract([/(\d+(?:\.\d+)?)\s*RPG\b/, /\bRPG\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.apg = extract([/(\d+(?:\.\d+)?)\s*APG\b/, /\bAPG\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.def = extract([
      /(\d+(?:\.\d+)?)\s*(?:STL\+BLK|SPG|BPG|DEF)\b/,
      /\b(?:STL\+BLK|SPG|BPG|DEF)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
  } else if (detectedSport === 'football') {
    rawStats.yds = extract([/(\d+(?:\.\d+)?)\s*YDS\b/, /\bYDS\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.td = extract([/(\d+(?:\.\d+)?)\s*TDS?\b/, /\bTDS?\s*[:=]?\s*(\d+(?:\.\d+)?)/]);
    rawStats.tkl = extract([
      /(\d+(?:\.\d+)?)\s*(?:TKL\/SCK|TKL|SCK)\b/,
      /\b(?:TKL\/SCK|TKL|SCK)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
    rawStats.ypc = extract([
      /(\d+(?:\.\d+)?)\s*(?:EFF|QBR|YPC|RTG)\b/,
      /\b(?:EFF|QBR|YPC|RTG)\s*[:=]?\s*(\d+(?:\.\d+)?)/,
    ]);
  } else if (detectedSport === 'baseball') {
    rawStats.avg = extract([/(\.?\d+(?:\.\d+)?)\s*AVG\b/, /\bAVG\s*[:=]?\s*(\.?\d+(?:\.\d+)?)/]);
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

  // Remove nulls
  for (const k of Object.keys(rawStats)) {
    if (rawStats[k] === null) delete rawStats[k];
  }

  return { sport: detectedSport, rawStats };
}

/**
 * Optional client-side OCR via Tesseract.js (loaded on demand if online).
 */
export async function runCardOCR(imageDataUrl, onProgress = () => {}) {
  if (!window.Tesseract) {
    onProgress('Loading OCR engine...');
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Offline or OCR CDN blocked. Enter stats manually below.'));
      document.head.appendChild(script);
    });
  }
  onProgress('Reading stats from card...');
  const result = await window.Tesseract.recognize(imageDataUrl, 'eng', {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress(`Scanning card... ${Math.round(m.progress * 100)}%`);
      }
    },
  });
  return result?.data?.text || '';
}
