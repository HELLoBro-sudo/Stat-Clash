/**
 * STAT CLASH — Front & Back Card Scanner, High-Contrast OCR & Table Stat Parser
 *
 * Step 1: Capture/upload Front of Card (compressed artwork).
 * Step 2: Capture/upload Back of Card -> preprocess contrast -> run Tesseract.js OCR
 *         -> extract sport, name, year, and stats automatically -> compute SHA-256
 *         scan fingerprint for Verified Scan anti-cheat badge.
 */

/**
 * Standard sports trading card aspect ratio: 2.5" x 3.5" (5:7).
 */
export const CARD_ASPECT_RATIO = 5 / 7;

/**
 * Loads an image/video source onto an offscreen canvas at full working resolution.
 */
function loadSourceToCanvas(source, maxDim = 1280) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const renderScaled = (w, h, drawFn) => {
      const scale = Math.min(1, maxDim / Math.max(1, w, h));
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
      drawFn(canvas.width, canvas.height);
      resolve(canvas);
    };

    if (source instanceof HTMLVideoElement) {
      const vw = source.videoWidth || 720;
      const vh = source.videoHeight || 960;
      renderScaled(vw, vh, (cw, ch) => ctx.drawImage(source, 0, 0, cw, ch));
      return;
    }

    if (source instanceof File || source instanceof Blob) {
      const img = new Image();
      const url = URL.createObjectURL(source);
      img.onload = () => {
        URL.revokeObjectURL(url);
        renderScaled(img.width, img.height, (cw, ch) => ctx.drawImage(img, 0, 0, cw, ch));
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
        renderScaled(img.width, img.height, (cw, ch) => ctx.drawImage(img, 0, 0, cw, ch));
      };
      img.onerror = reject;
      img.src = source;
      return;
    }

    reject(new Error('Unsupported image source'));
  });
}

/**
 * Detects the physical trading card's tight edges (combining desk-color contrast
 * AND Sobel edge-gradient profiles) inside either the full photo or the live camera
 * guide region, then removes any remaining desk background around the card.
 */
function isolateCardCanvas(srcCanvas, guideRectNorm = null) {
  // 1. If captured from live camera guide, first slice to the guide region (+5% margin for edge detection)
  let workCanvas = srcCanvas;
  if (guideRectNorm) {
    const padX = guideRectNorm.w * 0.05;
    const padY = guideRectNorm.h * 0.05;
    const sx = Math.max(0, Math.round((guideRectNorm.x - padX) * srcCanvas.width));
    const sy = Math.max(0, Math.round((guideRectNorm.y - padY) * srcCanvas.height));
    const sw = Math.min(srcCanvas.width - sx, Math.round((guideRectNorm.w + padX * 2) * srcCanvas.width));
    const sh = Math.min(srcCanvas.height - sy, Math.round((guideRectNorm.h + padY * 2) * srcCanvas.height));

    workCanvas = document.createElement('canvas');
    workCanvas.width = Math.max(1, sw);
    workCanvas.height = Math.max(1, sh);
    workCanvas.getContext('2d').drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
  }

  const cw = workCanvas.width;
  const ch = workCanvas.height;

  // 2. Analyze on a fast 180px-wide grid to find the desk color & card border
  const sampleW = Math.min(180, cw);
  const sampleH = Math.max(1, Math.round((ch / cw) * sampleW));
  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  tctx.drawImage(workCanvas, 0, 0, sampleW, sampleH);
  const { data } = tctx.getImageData(0, 0, sampleW, sampleH);

  // Sample desk/background color from the 4 outer corners & edges
  const samplesR = [], samplesG = [], samplesB = [];
  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      if (x < 5 || x >= sampleW - 5 || y < 5 || y >= sampleH - 5) {
        const idx = (y * sampleW + x) * 4;
        samplesR.push(data[idx]);
        samplesG.push(data[idx + 1]);
        samplesB.push(data[idx + 2]);
      }
    }
  }
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)] || 0;
  };
  const bgR = median(samplesR);
  const bgG = median(samplesG);
  const bgB = median(samplesB);

  // Build foreground mask (pixels differing from desk color OR having strong edge contrast)
  const fg = new Uint8Array(sampleW * sampleH);
  const colCounts = new Uint16Array(sampleW);
  const rowCounts = new Uint16Array(sampleH);

  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = (y * sampleW + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      const colorDist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);

      // Local gradient magnitude (helps catch white/tan cards on light wood desks)
      const rightIdx = idx + 4;
      const downIdx = idx + sampleW * 4;
      const grad =
        Math.abs(r - data[rightIdx]) +
        Math.abs(g - data[rightIdx + 1]) +
        Math.abs(b - data[rightIdx + 2]) +
        Math.abs(r - data[downIdx]) +
        Math.abs(g - data[downIdx + 1]) +
        Math.abs(b - data[downIdx + 2]);

      if (colorDist > 58 || grad > 72) {
        fg[y * sampleW + x] = 1;
        colCounts[x]++;
        rowCounts[y]++;
      }
    }
  }

  // Scan inward from all 4 sides to snap tightly onto the card's physical edges
  const minColHits = Math.max(5, Math.round(sampleH * 0.22));
  const minRowHits = Math.max(5, Math.round(sampleW * 0.22));

  let left = 0;
  while (left < sampleW - 1 && colCounts[left] < minColHits) left++;
  let right = sampleW - 1;
  while (right > left && colCounts[right] < minColHits) right--;
  let top = 0;
  while (top < sampleH - 1 && rowCounts[top] < minRowHits) top++;
  let bottom = sampleH - 1;
  while (bottom > top && rowCounts[bottom] < minRowHits) bottom--;

  // Trim 2% inner bleed to guarantee zero desk sliver remains on edges
  const boxW = right - left + 1;
  const boxH = bottom - top + 1;
  const areaRatio = (boxW * boxH) / (sampleW * sampleH);

  let crop;
  if (areaRatio >= 0.14 && areaRatio <= 0.96 && boxW > 24 && boxH > 24) {
    const insetX = Math.round(boxW * 0.015);
    const insetY = Math.round(boxH * 0.015);
    const rx = Math.round((left + insetX) * (cw / sampleW));
    const ry = Math.round((top + insetY) * (ch / sampleH));
    const rw = Math.round(Math.max(10, boxW - insetX * 2) * (cw / sampleW));
    const rh = Math.round(Math.max(10, boxH - insetY * 2) * (ch / sampleH));
    crop = fitAspectRect(rx, ry, rw, rh, cw, ch, CARD_ASPECT_RATIO);
  } else {
    crop = fitAspectRect(0, 0, cw, ch, cw, ch, CARD_ASPECT_RATIO);
  }

  // 3. Render cropped card & remove any residual corner desk pixels via border flood-fill
  const out = document.createElement('canvas');
  out.width = crop.w;
  out.height = crop.h;
  const octx = out.getContext('2d', { willReadFrequently: true });
  octx.drawImage(workCanvas, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h);

  removeBorderDeskPixels(out, bgR, bgG, bgB);
  return out;
}

/**
 * Flood-fills from the outer border of the cropped card to remove any remaining
 * desk/table pixels (e.g. from slight card tilt or rounded corners), replacing them
 * with a clean dark card-sleeve matte.
 */
function removeBorderDeskPixels(canvas, bgR, bgG, bgB) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const maxDeskDist = 66;
  const maxRemovable = Math.floor(w * h * 0.22); // Safety cap so we never eat into card art
  let removed = 0;

  const tryEnqueue = (x, y) => {
    const pos = y * w + x;
    if (visited[pos]) return;
    const i = pos * 4;
    const dist = Math.abs(d[i] - bgR) + Math.abs(d[i + 1] - bgG) + Math.abs(d[i + 2] - bgB);
    if (dist <= maxDeskDist) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  // Seed flood-fill strictly along the outer 2px border
  for (let x = 0; x < w; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    tryEnqueue(0, y);
    tryEnqueue(w - 1, y);
  }

  while (head < tail && removed < maxRemovable) {
    const pos = queue[head++];
    const x = pos % w;
    const y = (pos - x) / w;
    const i = pos * 4;

    // Replace desk pixel with clean obsidian card-frame matte (#0f172a)
    d[i] = 15;
    d[i + 1] = 23;
    d[i + 2] = 42;
    d[i + 3] = 255;
    removed++;

    if (x > 0) tryEnqueue(x - 1, y);
    if (x < w - 1) tryEnqueue(x + 1, y);
    if (y > 0) tryEnqueue(x, y - 1);
    if (y < h - 1) tryEnqueue(x, y + 1);
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Adjusts a bounding box around its center to match an exact target aspect ratio (5:7)
 * while staying within canvas bounds.
 */
function fitAspectRect(x, y, w, h, maxW, maxH, targetAspect) {
  const cx = x + w / 2;
  const cy = y + h / 2;
  let nw = w;
  let nh = h;
  const currentAspect = w / Math.max(1, h);

  if (currentAspect > targetAspect) {
    nw = Math.round(h * targetAspect);
  } else {
    nh = Math.round(w / targetAspect);
  }

  nw = Math.min(nw, maxW);
  nh = Math.min(nh, maxH);
  if (nw / nh > targetAspect) nw = Math.round(nh * targetAspect);
  else nh = Math.round(nw / targetAspect);

  const nx = Math.max(0, Math.min(maxW - nw, Math.round(cx - nw / 2)));
  const ny = Math.max(0, Math.min(maxH - nh, Math.round(cy - nh / 2)));
  return { x: nx, y: ny, w: Math.max(1, nw), h: Math.max(1, nh) };
}

/**
 * Computes the normalized source-video rectangle corresponding to the visible
 * 5:7 card guide overlay inside an object-fit:cover <video> element.
 */
export function getCameraGuideCropRect(videoEl, guideEl) {
  if (!videoEl || !guideEl || !videoEl.videoWidth || !videoEl.videoHeight) return null;
  const vRect = videoEl.getBoundingClientRect();
  const gRect = guideEl.getBoundingClientRect();
  if (!vRect.width || !vRect.height || !gRect.width || !gRect.height) return null;

  const vw = videoEl.videoWidth;
  const vh = videoEl.videoHeight;
  const videoAspect = vw / vh;
  const elemAspect = vRect.width / vRect.height;

  // Compute how object-fit: cover maps source pixels into the video element
  let renderedW, renderedH, offsetX, offsetY;
  if (videoAspect > elemAspect) {
    renderedH = vRect.height;
    renderedW = renderedH * videoAspect;
    offsetX = (renderedW - vRect.width) / 2;
    offsetY = 0;
  } else {
    renderedW = vRect.width;
    renderedH = renderedW / videoAspect;
    offsetX = 0;
    offsetY = (renderedH - vRect.height) / 2;
  }

  const relX = (gRect.left - vRect.left + offsetX) / renderedW;
  const relY = (gRect.top - vRect.top + offsetY) / renderedH;
  const relW = gRect.width / renderedW;
  const relH = gRect.height / renderedH;

  return {
    x: Math.max(0, Math.min(1, relX)),
    y: Math.max(0, Math.min(1, relY)),
    w: Math.max(0.1, Math.min(1, relW)),
    h: Math.max(0.1, Math.min(1, relH)),
  };
}

/**
 * Isolates the trading card from the desk/background, snaps to exact 2.5" x 3.5" (5:7)
 * dimensions, removes residual border desk pixels, and returns a crisp JPEG data URL.
 */
export async function compressImageSource(source, maxWidth = 420, quality = 0.84, guideRectNorm = null) {
  const srcCanvas = await loadSourceToCanvas(source, 1280);
  const isolated = isolateCardCanvas(srcCanvas, guideRectNorm);

  const outW = Math.min(maxWidth, isolated.width);
  const outH = Math.round(outW / CARD_ASPECT_RATIO);
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  ctx.drawImage(isolated, 0, 0, isolated.width, isolated.height, 0, 0, outW, outH);
  return out.toDataURL('image/jpeg', quality);
}

/**
 * Isolates the back of the card from the desk first, then applies grayscale +
 * high-contrast enhancement so Tesseract.js reads stat tables cleanly.
 */
export async function preprocessBackForOCR(source, guideRectNorm = null) {
  const srcCanvas = await loadSourceToCanvas(source, 1400);
  const isolated = isolateCardCanvas(srcCanvas, guideRectNorm);

  const outW = Math.min(1000, Math.max(650, isolated.width));
  const outH = Math.round(outW / CARD_ASPECT_RATIO);
  const out = document.createElement('canvas');
  out.width = outW;
  out.height = outH;
  const ctx = out.getContext('2d');
  ctx.filter = 'grayscale(100%) contrast(155%) brightness(105%)';
  ctx.drawImage(isolated, 0, 0, isolated.width, isolated.height, 0, 0, outW, outH);
  return out.toDataURL('image/png');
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
  // Enable continuous autofocus opportunistically where supported
  const track = stream.getVideoTracks?.()[0];
  if (track?.applyConstraints) {
    track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
  }
  return stream;
}

/**
 * Computes object-fit:cover source-video crop region for a target container width/height.
 */
function getVideoCoverSourceRect(videoEl, targetW, targetH) {
  const vw = videoEl.videoWidth || 720;
  const vh = videoEl.videoHeight || 960;
  const videoAspect = vw / vh;
  const targetAspect = targetW / Math.max(1, targetH);

  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (videoAspect > targetAspect) {
    sw = Math.round(vh * targetAspect);
    sx = Math.round((vw - sw) / 2);
  } else {
    sh = Math.round(vw / targetAspect);
    sy = Math.round((vh - sh) / 2);
  }
  return { sx, sy, sw, sh, vw, vh };
}

/**
 * Real-time Adobe Scan-style Live Card Tracker & Hands-Free Auto-Capture Engine.
 * - 10Hz zero-GC 120x160 vision pass (edge tracking + Laplacian sharpness + motion stability)
 * - 60fps smooth lerped corner brackets, scrim cutout, scan sweep, radial capture ring & shutter flash
 */
export function createLiveCardScanner({
  videoEl,
  overlayCanvas,
  stageEl,
  mode = 'front',
  autoCapture = true,
  onStateChange = () => {},
  onAutoCapture = () => {},
}) {
  const AW = 120;
  const AH = 160;
  const analysisCanvas = document.createElement('canvas');
  analysisCanvas.width = AW;
  analysisCanvas.height = AH;
  const actx = analysisCanvas.getContext('2d', { willReadFrequently: true });

  const gray = new Uint8Array(AW * AH);
  const prevGray = new Uint8Array(AW * AH);
  const colHits = new Uint16Array(AW);
  const rowHits = new Uint16Array(AH);

  const octx = overlayCanvas.getContext('2d');
  const defaultRect = { x: 0.14, y: 0.08, w: 0.72, h: 0.76 }; // 5:7 resting guide
  let displayRect = { ...defaultRect };
  let targetRect = { ...defaultRect };
  let prevDetectedRect = null;

  let running = false;
  let rafId = null;
  let autoEnabled = autoCapture;
  let captured = false;
  let hasPrevFrame = false;

  let state = 'SEARCHING';
  let hint = 'Align card inside frame';
  let validTicks = 0;
  let lostMs = 0;
  let unsteadyMs = 0;
  let holdMs = 0;
  let flashAlpha = 0;
  let lastAnalysisT = 0;
  let lastFrameT = 0;

  const HOLD_TARGET_MS = 780;
  const MIN_SHARPNESS = mode === 'back' ? 105 : 72;

  function setState(nextState, nextHint) {
    if (nextState !== state || nextHint !== hint) {
      state = nextState;
      hint = nextHint;
      onStateChange({ state, hint });
    }
  }

  function resizeOverlay() {
    const rect = stageEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (overlayCanvas.width !== w || overlayCanvas.height !== h) {
      overlayCanvas.width = w;
      overlayCanvas.height = h;
    }
  }

  function stageRectToVideoNorm(r) {
    const cover = getVideoCoverSourceRect(videoEl, AW, AH);
    // Add 3% safety margin so isolateCardCanvas trims cleanly to exact 5:7
    const pad = 0.03;
    const rx = Math.max(0, r.x - pad);
    const ry = Math.max(0, r.y - pad);
    const rw = Math.min(1 - rx, r.w + pad * 2);
    const rh = Math.min(1 - ry, r.h + pad * 2);
    return {
      x: (cover.sx + rx * cover.sw) / cover.vw,
      y: (cover.sy + ry * cover.sh) / cover.vh,
      w: (rw * cover.sw) / cover.vw,
      h: (rh * cover.sh) / cover.vh,
    };
  }

  function analyzeFrame(dtMs) {
    if (!videoEl.videoWidth || !videoEl.videoHeight) return;
    const cover = getVideoCoverSourceRect(videoEl, AW, AH);
    actx.drawImage(videoEl, cover.sx, cover.sy, cover.sw, cover.sh, 0, 0, AW, AH);
    const data = actx.getImageData(0, 0, AW, AH).data;

    // 1. Fast luma + desk rim RGB sample
    let bgR = 0, bgG = 0, bgB = 0, bgN = 0;
    for (let y = 0; y < AH; y++) {
      for (let x = 0; x < AW; x++) {
        const i = (y * AW + x) * 4;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        gray[y * AW + x] = (77 * r + 150 * g + 29 * b) >> 8;
        if (x < 4 || x >= AW - 4 || y < 4 || y >= AH - 4) {
          if (((x + y) & 1) === 0) {
            bgR += r; bgG += g; bgB += b; bgN++;
          }
        }
      }
    }
    bgR /= Math.max(1, bgN);
    bgG /= Math.max(1, bgN);
    bgB /= Math.max(1, bgN);

    // 2. Foreground column & row projection
    colHits.fill(0);
    rowHits.fill(0);
    for (let y = 3; y < AH - 3; y++) {
      const rowOff = y * AW;
      for (let x = 3; x < AW - 3; x++) {
        const idx = (rowOff + x) * 4;
        const cDist =
          Math.abs(data[idx] - bgR) +
          Math.abs(data[idx + 1] - bgG) +
          Math.abs(data[idx + 2] - bgB);
        const grad =
          Math.abs(gray[rowOff + x + 1] - gray[rowOff + x - 1]) +
          Math.abs(gray[rowOff + x + AW] - gray[rowOff + x - AW]);
        if (cDist > 52 || grad > 62) {
          colHits[x]++;
          rowHits[y]++;
        }
      }
    }

    const minCol = Math.round(AH * 0.2);
    const minRow = Math.round(AW * 0.2);
    let left = 3;
    while (left < AW - 4 && colHits[left] < minCol) left++;
    let right = AW - 4;
    while (right > left && colHits[right] < minCol) right--;
    let top = 3;
    while (top < AH - 4 && rowHits[top] < minRow) top++;
    let bottom = AH - 4;
    while (bottom > top && rowHits[bottom] < minRow) bottom--;

    const bw = right - left + 1;
    const bh = bottom - top + 1;
    const area = (bw * bh) / (AW * AH);
    const aspect = bw / Math.max(1, bh);
    const notClipped = left > 3 && right < AW - 4 && top > 3 && bottom < AH - 4;

    const detected =
      area >= 0.16 && area <= 0.88 && bw >= 28 && bh >= 36 && aspect >= 0.50 && aspect <= 0.96;

    if (!detected) {
      validTicks = 0;
      lostMs += dtMs;
      holdMs = Math.max(0, holdMs - dtMs * 1.6);
      if (lostMs > 320) {
        targetRect = { ...defaultRect };
        prevDetectedRect = null;
        setState('SEARCHING', 'Align card inside frame');
      }
      prevGray.set(gray);
      hasPrevFrame = true;
      return;
    }

    lostMs = 0;
    validTicks++;
    const normRect = {
      x: left / AW,
      y: top / AH,
      w: bw / AW,
      h: bh / AH,
    };
    targetRect = normRect;

    // 3. Strided Laplacian Variance sharpness inside inner 80% of detected card
    const sx0 = Math.max(2, Math.round(left + bw * 0.1));
    const sx1 = Math.min(AW - 3, Math.round(right - bw * 0.1));
    const sy0 = Math.max(2, Math.round(top + bh * 0.1));
    const sy1 = Math.min(AH - 3, Math.round(bottom - bh * 0.1));
    let lapSum = 0, lapSum2 = 0, lapN = 0, motSum = 0;

    for (let y = sy0; y <= sy1; y += 2) {
      const rOff = y * AW;
      for (let x = sx0; x <= sx1; x += 2) {
        const p = rOff + x;
        const lap = 4 * gray[p] - gray[p - 1] - gray[p + 1] - gray[p - AW] - gray[p + AW];
        lapSum += lap;
        lapSum2 += lap * lap;
        if (hasPrevFrame) motSum += Math.abs(gray[p] - prevGray[p]);
        lapN++;
      }
    }

    const meanLap = lapSum / Math.max(1, lapN);
    const sharpness = lapSum2 / Math.max(1, lapN) - meanLap * meanLap;
    const motion = hasPrevFrame ? motSum / Math.max(1, lapN) : 99;

    const jitter = prevDetectedRect
      ? Math.max(
          Math.abs(normRect.x - prevDetectedRect.x),
          Math.abs(normRect.y - prevDetectedRect.y),
          Math.abs(normRect.w - prevDetectedRect.w),
          Math.abs(normRect.h - prevDetectedRect.h)
        )
      : 1;

    prevDetectedRect = normRect;
    prevGray.set(gray);
    hasPrevFrame = true;

    const isSharp = sharpness >= MIN_SHARPNESS;
    const isSteady = motion < 5.5 && jitter < 0.028;
    const goodAspect = aspect >= 0.56 && aspect <= 0.88;

    if (validTicks >= 2 && notClipped && goodAspect && isSharp && isSteady) {
      unsteadyMs = 0;
      if (autoEnabled) {
        holdMs += dtMs;
        setState('HOLD_STEADY', 'Hold steady… auto-capturing');
        if (holdMs >= HOLD_TARGET_MS && !captured) {
          captured = true;
          flashAlpha = 0.92;
          setState('CAPTURED', 'Locked & Captured!');
          const cropNorm = stageRectToVideoNorm(normRect);
          setTimeout(() => {
            if (running) {
              stop();
              onAutoCapture(cropNorm);
            }
          }, 170);
        }
      } else {
        setState('HOLD_STEADY', 'Locked! Tap Snap Photo');
      }
    } else {
      unsteadyMs += dtMs;
      if (unsteadyMs > 240) {
        holdMs = Math.max(0, holdMs - dtMs * 1.4);
      }
      if (area < 0.22) setState('ALIGNING', 'Move closer to card');
      else if (!notClipped) setState('ALIGNING', 'Center card in frame');
      else if (!goodAspect) setState('ALIGNING', 'Hold phone flat over card');
      else if (!isSharp) setState('ALIGNING', 'Focusing… hold steady');
      else setState('ALIGNING', 'Hold steady…');
    }
  }

  function drawOverlay(now) {
    resizeOverlay();
    const W = overlayCanvas.width;
    const H = overlayCanvas.height;
    octx.clearRect(0, 0, W, H);

    // Smooth lerp towards target bounding box
    const lerp = 0.24;
    displayRect.x += (targetRect.x - displayRect.x) * lerp;
    displayRect.y += (targetRect.y - displayRect.y) * lerp;
    displayRect.w += (targetRect.w - displayRect.w) * lerp;
    displayRect.h += (targetRect.h - displayRect.h) * lerp;

    const x = displayRect.x * W;
    const y = displayRect.y * H;
    const w = displayRect.w * W;
    const h = displayRect.h * H;
    const r = Math.min(18, w * 0.06);

    // Dimmed outer scrim with crisp cutout around tracked card
    octx.save();
    octx.fillStyle = 'rgba(2, 6, 23, 0.56)';
    octx.beginPath();
    octx.rect(0, 0, W, H);
    octx.roundRect(x, y, w, h, r);
    octx.fill('evenodd');
    octx.restore();

    const strokeColor =
      state === 'CAPTURED' || state === 'HOLD_STEADY'
        ? '#10B981'
        : state === 'ALIGNING'
        ? '#FACC15'
        : '#38BDF8';

    // Subtle full perimeter glow
    octx.save();
    octx.strokeStyle = strokeColor;
    octx.globalAlpha = state === 'SEARCHING' ? 0.45 : 0.72;
    octx.lineWidth = Math.max(2, W * 0.004);
    octx.beginPath();
    octx.roundRect(x, y, w, h, r);
    octx.stroke();
    octx.restore();

    // Bold Adobe Scan-style L-shaped corner brackets
    const bLen = Math.min(34, w * 0.16);
    octx.save();
    octx.strokeStyle = strokeColor;
    octx.lineWidth = Math.max(4, W * 0.009);
    octx.lineCap = 'round';
    octx.shadowColor = strokeColor;
    octx.shadowBlur = state === 'HOLD_STEADY' || state === 'CAPTURED' ? 16 : 6;
    octx.beginPath();
    // Top-left
    octx.moveTo(x, y + bLen); octx.lineTo(x, y + r); octx.quadraticCurveTo(x, y, x + r, y); octx.lineTo(x + bLen, y);
    // Top-right
    octx.moveTo(x + w - bLen, y); octx.lineTo(x + w - r, y); octx.quadraticCurveTo(x + w, y, x + w, y + r); octx.lineTo(x + w, y + bLen);
    // Bottom-right
    octx.moveTo(x + w, y + h - bLen); octx.lineTo(x + w, y + h - r); octx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); octx.lineTo(x + w - bLen, y + h);
    // Bottom-left
    octx.moveTo(x + bLen, y + h); octx.lineTo(x + r, y + h); octx.quadraticCurveTo(x, y + h, x, y + h - r); octx.lineTo(x, y + h - bLen);
    octx.stroke();
    octx.restore();

    // Animated scan-line sweep while searching/aligning
    if (state === 'SEARCHING' || state === 'ALIGNING') {
      const sweep = ((now % 2100) / 2100);
      const sy = y + sweep * h;
      const grad = octx.createLinearGradient(x, sy - 10, x, sy + 10);
      grad.addColorStop(0, 'transparent');
      grad.addColorStop(0.5, state === 'ALIGNING' ? 'rgba(250,204,21,0.45)' : 'rgba(56,189,248,0.45)');
      grad.addColorStop(1, 'transparent');
      octx.fillStyle = grad;
      octx.fillRect(x + 4, sy - 10, w - 8, 20);
    }

    // Center radial auto-capture progress ring during HOLD_STEADY
    if (autoEnabled && holdMs > 40 && !captured) {
      const pct = Math.min(1, holdMs / HOLD_TARGET_MS);
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rad = Math.min(34, w * 0.14);
      octx.save();
      octx.beginPath();
      octx.arc(cx, cy, rad, 0, Math.PI * 2);
      octx.fillStyle = 'rgba(2, 6, 23, 0.65)';
      octx.fill();
      octx.lineWidth = Math.max(4, W * 0.009);
      octx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      octx.stroke();

      octx.beginPath();
      octx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      octx.strokeStyle = '#10B981';
      octx.lineCap = 'round';
      octx.stroke();
      octx.restore();
    }

    // Crisp shutter flash on capture
    if (flashAlpha > 0.01) {
      octx.fillStyle = `rgba(255, 255, 255, ${flashAlpha.toFixed(2)})`;
      octx.fillRect(0, 0, W, H);
      flashAlpha *= 0.82;
    }
  }

  function tick(now) {
    if (!running) return;
    if (!lastFrameT) lastFrameT = now;
    if (!captured && now - lastAnalysisT >= 95) {
      const dt = lastAnalysisT ? now - lastAnalysisT : 95;
      lastAnalysisT = now;
      analyzeFrame(dt);
    }
    drawOverlay(now);
    lastFrameT = now;
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (running) return;
    running = true;
    captured = false;
    holdMs = 0;
    validTicks = 0;
    lostMs = 0;
    unsteadyMs = 0;
    hasPrevFrame = false;
    lastAnalysisT = 0;
    lastFrameT = 0;
    overlayCanvas.hidden = false;
    setState('SEARCHING', 'Align card inside frame');
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    overlayCanvas.hidden = true;
    octx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  function setAutoCapture(enabled) {
    autoEnabled = Boolean(enabled);
    holdMs = 0;
  }

  function getCurrentCropRectNorm() {
    const r = prevDetectedRect || displayRect;
    return stageRectToVideoNorm(r);
  }

  return { start, stop, setAutoCapture, getCurrentCropRectNorm };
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

  // Auto-detect sport from trading card column headers or keywords (check Hockey before Basketball 'PPG')
  let detectedSport = sportHint;
  if (!detectedSport) {
    if (/\b(TOI|PIM|NHL|SOG|SHG)\b/.test(upper) || (/\b(HIT|BLK)\b/.test(upper) && /\bG\b/.test(upper) && /\bA\b/.test(upper))) {
      detectedSport = 'hockey';
    } else if (/\b(PPG|RPG|APG|BPG|SPG|NBA|WNBA|REB|AST)\b/.test(upper) || /FG%|3P%/.test(upper)) {
      detectedSport = 'basketball';
    } else if (/\b(AVG|HR|RBI|SB|OBP|SLG|MLB|ERA|BA|AB)\b/.test(upper)) {
      detectedSport = 'baseball';
    } else if (/\b(YDS|TD|TDS|TKL|SCK|QBR|YPC|NFL|REC|ATT|COMP|RUSH)\b/.test(upper)) {
      detectedSport = 'football';
    } else {
      detectedSport = 'basketball';
    }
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

const CARD_BOILERPLATE_RE =
  /\b(PANINI|TOPPS|PRIZM|OPTIC|DONRUSS|FLEER|BOWMAN|SELECT|MOSAIC|CHROME|UPPER|DECK|SCORE|HOOPS|ROOKIE|CARD|RC|OFFICIAL|LICENSED|EDITION|SERIES|LIMITED|CHROME|REFRACTOR|AUTO|NBA|NFL|MLB|NHL|WNBA|PLAYER|TEAM|YEAR|STATS)\b/gi;

/**
 * Extracts a clean 1–3 word athlete name query from noisy front-of-card OCR text
 * so Step 2 can auto-suggest matching players from the local Career Averages DB.
 */
export function extractFrontNameQuery(ocrText) {
  const lines = String(ocrText || '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(CARD_BOILERPLATE_RE, ' ')
        .replace(/[^A-Za-z\s.'-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  // Prefer a clean 2–3 word alphabetic line (typical trading-card nameplate)
  for (const line of lines) {
    const words = line.split(' ').filter((w) => w.length >= 2);
    if (words.length >= 2 && words.length <= 3) {
      return words.join(' ');
    }
  }
  // Fallback: longest single word >= 4 chars (often a bold last name on the card front)
  const allWords = lines
    .join(' ')
    .split(' ')
    .filter((w) => w.length >= 4);
  if (allWords.length > 0) {
    allWords.sort((a, b) => b.length - a.length);
    return allWords[0];
  }
  return '';
}
