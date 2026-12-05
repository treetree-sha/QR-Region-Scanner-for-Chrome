/**
 * QR Region Scanner - Multi-pass QR decoding & image preprocessing module.
 * Works both inside Chrome MV3 Service Worker (via importScripts) and Node.js (for tests).
 */
(function (root) {
  'use strict';

  // QR ECI (Extended Channel Interpretation) assignment number -> WHATWG TextDecoder label
  const ECI_ENCODING_MAP = {
    1: 'iso-8859-1',
    2: 'iso-8859-1',
    3: 'iso-8859-1',
    4: 'iso-8859-2',
    5: 'iso-8859-3',
    6: 'iso-8859-4',
    7: 'iso-8859-5',
    8: 'iso-8859-6',
    9: 'iso-8859-7',
    10: 'iso-8859-8',
    11: 'iso-8859-9',
    13: 'iso-8859-11',
    15: 'iso-8859-13',
    16: 'iso-8859-14',
    17: 'iso-8859-15',
    18: 'iso-8859-16',
    20: 'shift_jis',
    21: 'windows-1250',
    22: 'windows-1251',
    23: 'windows-1252',
    24: 'windows-1256',
    25: 'utf-16be',
    26: 'utf-8',
    27: 'iso-8859-1',
    28: 'big5',
    29: 'gb18030',
    30: 'euc-kr',
  };

  /**
   * Decode raw bytes using explicit ECI encoding if provided, otherwise
   * try strict UTF-8 -> GB18030 (covers GBK/GB2312) -> Shift_JIS -> Windows-1252.
   */
  function decodeBytesSmart(byteArray, eciEncoding) {
    const uint8 = byteArray instanceof Uint8Array ? byteArray : new Uint8Array(byteArray);
    if (uint8.length === 0) return '';

    const candidates = [];
    if (eciEncoding) candidates.push(eciEncoding);
    candidates.push('utf-8', 'gb18030', 'shift_jis');

    for (const label of candidates) {
      try {
        return new TextDecoder(label, { fatal: true }).decode(uint8);
      } catch (_) {
        // Try next candidate encoding
      }
    }

    try {
      return new TextDecoder('windows-1252').decode(uint8);
    } catch (_) {
      let out = '';
      for (let i = 0; i < uint8.length; i++) {
        out += String.fromCharCode(uint8[i]);
      }
      return out;
    }
  }

  /**
   * Reconstruct accurate Unicode text from a jsQR result object, fixing jsQR's
   * limitation where non-UTF-8 byte chunks (such as GBK/GB18030 Chinese QR codes)
   * silently become empty strings.
   */
  function decodeTextFromJsQRResult(result) {
    if (!result) return '';

    if (Array.isArray(result.chunks) && result.chunks.length > 0) {
      let currentEncoding = null;
      let parts = [];

      for (const chunk of result.chunks) {
        if (!chunk) continue;
        if (chunk.type === 'eci') {
          currentEncoding = ECI_ENCODING_MAP[chunk.assignmentNumber] || null;
        } else if (chunk.type === 'byte') {
          if (Array.isArray(chunk.bytes) && chunk.bytes.length > 0) {
            if (currentEncoding || !chunk.text) {
              parts.push(decodeBytesSmart(chunk.bytes, currentEncoding));
            } else {
              parts.push(chunk.text);
            }
          } else if (typeof chunk.text === 'string') {
            parts.push(chunk.text);
          }
        } else if (typeof chunk.text === 'string') {
          parts.push(chunk.text);
        }
      }

      const combined = parts.join('');
      if (combined.length > 0) return combined;
    }

    if (typeof result.data === 'string' && result.data.length > 0) {
      return result.data;
    }

    if (Array.isArray(result.binaryData) && result.binaryData.length > 0) {
      return decodeBytesSmart(result.binaryData, null);
    }

    return '';
  }

  /**
   * Map a CSS-pixel viewport selection rect to exact screenshot bitmap pixels,
   * accounting for DPR, browser zoom, scrollbars, and visualViewport pinch-zoom.
   */
  function computeCropBox(bitmapW, bitmapH, rect) {
    const dpr = rect.dpr > 0 ? rect.dpr : 1;
    let scaleX = dpr;
    let scaleY = dpr;

    if (rect.viewportWidth > 0 && Math.abs(bitmapW - rect.viewportWidth * dpr) <= 3) {
      scaleX = bitmapW / rect.viewportWidth;
    } else if (rect.clientWidth > 0 && Math.abs(bitmapW - rect.clientWidth * dpr) <= 3) {
      scaleX = bitmapW / rect.clientWidth;
    }

    if (rect.viewportHeight > 0 && Math.abs(bitmapH - rect.viewportHeight * dpr) <= 3) {
      scaleY = bitmapH / rect.viewportHeight;
    } else if (rect.clientHeight > 0 && Math.abs(bitmapH - rect.clientHeight * dpr) <= 3) {
      scaleY = bitmapH / rect.clientHeight;
    }

    const rawSx = Math.round(rect.x * scaleX);
    const rawSy = Math.round(rect.y * scaleY);
    const rawEx = Math.round((rect.x + rect.width) * scaleX);
    const rawEy = Math.round((rect.y + rect.height) * scaleY);

    const sx = Math.max(0, Math.min(bitmapW - 1, rawSx));
    const sy = Math.max(0, Math.min(bitmapH - 1, rawSy));
    const ex = Math.max(sx + 1, Math.min(bitmapW, rawEx));
    const ey = Math.max(sy + 1, Math.min(bitmapH, rawEy));

    return {
      sx,
      sy,
      sw: ex - sx,
      sh: ey - sy,
    };
  }

  /**
   * Add a solid quiet-zone border around an RGBA pixel buffer.
   */
  function padRGBA(src, width, height, pad, fillRgb) {
    const outW = width + pad * 2;
    const outH = height + pad * 2;
    const out = new Uint8ClampedArray(outW * outH * 4);
    const r = fillRgb[0];
    const g = fillRgb[1];
    const b = fillRgb[2];

    for (let i = 0; i < out.length; i += 4) {
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = 255;
    }

    const rowBytes = width * 4;
    for (let y = 0; y < height; y++) {
      const srcOffset = y * rowBytes;
      const dstOffset = ((y + pad) * outW + pad) * 4;
      out.set(src.subarray(srcOffset, srcOffset + rowBytes), dstOffset);
    }

    return { data: out, width: outW, height: outH };
  }

  /**
   * Scale an RGBA buffer using either nearest-neighbor (crisp modules for upscaling)
   * or bilinear interpolation (smooth anti-aliased downscaling).
   */
  function scaleRGBA(src, srcW, srcH, dstW, dstH, nearest) {
    const out = new Uint8ClampedArray(dstW * dstH * 4);

    if (nearest) {
      for (let y = 0; y < dstH; y++) {
        const sy = Math.min(srcH - 1, Math.floor((y * srcH) / dstH));
        for (let x = 0; x < dstW; x++) {
          const sx = Math.min(srcW - 1, Math.floor((x * srcW) / dstW));
          const si = (sy * srcW + sx) * 4;
          const di = (y * dstW + x) * 4;
          out[di] = src[si];
          out[di + 1] = src[si + 1];
          out[di + 2] = src[si + 2];
          out[di + 3] = 255;
        }
      }
      return { data: out, width: dstW, height: dstH };
    }

    const xRatio = (srcW - 1) / Math.max(1, dstW - 1);
    const yRatio = (srcH - 1) / Math.max(1, dstH - 1);

    for (let y = 0; y < dstH; y++) {
      const fy = y * yRatio;
      const y0 = Math.floor(fy);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const wy = fy - y0;
      const wy0 = 1 - wy;

      for (let x = 0; x < dstW; x++) {
        const fx = x * xRatio;
        const x0 = Math.floor(fx);
        const x1 = Math.min(srcW - 1, x0 + 1);
        const wx = fx - x0;
        const wx0 = 1 - wx;

        const i00 = (y0 * srcW + x0) * 4;
        const i10 = (y0 * srcW + x1) * 4;
        const i01 = (y1 * srcW + x0) * 4;
        const i11 = (y1 * srcW + x1) * 4;

        const w00 = wx0 * wy0;
        const w10 = wx * wy0;
        const w01 = wx0 * wy;
        const w11 = wx * wy;

        const di = (y * dstW + x) * 4;
        out[di] = src[i00] * w00 + src[i10] * w10 + src[i01] * w01 + src[i11] * w11;
        out[di + 1] = src[i00 + 1] * w00 + src[i10 + 1] * w10 + src[i01 + 1] * w01 + src[i11 + 1] * w11;
        out[di + 2] = src[i00 + 2] * w00 + src[i10 + 2] * w10 + src[i01 + 2] * w01 + src[i11 + 2] * w11;
        out[di + 3] = 255;
      }
    }

    return { data: out, width: dstW, height: dstH };
  }

  /**
   * Compute grayscale luminance array (0..255) and 256-bin histogram.
   */
  function computeLuminanceAndHistogram(src, width, height) {
    const count = width * height;
    const gray = new Uint8Array(count);
    const hist = new Uint32Array(256);

    for (let p = 0, i = 0; p < count; p++, i += 4) {
      // Composite semi-transparent pixels onto white background
      const alpha = src[i + 3];
      let r = src[i];
      let g = src[i + 1];
      let b = src[i + 2];
      if (alpha < 255) {
        const inv = 255 - alpha;
        r = (r * alpha + 255 * inv) >> 8;
        g = (g * alpha + 255 * inv) >> 8;
        b = (b * alpha + 255 * inv) >> 8;
      }
      const lum = (77 * r + 150 * g + 29 * b) >> 8;
      gray[p] = lum;
      hist[lum]++;
    }

    return { gray, hist };
  }

  /**
   * Percentile-clipped contrast stretch to handle low-contrast or tinted QR codes.
   */
  function enhanceContrastRGBA(src, width, height) {
    const { gray, hist } = computeLuminanceAndHistogram(src, width, height);
    const total = width * height;
    const lowTarget = Math.floor(total * 0.02);
    const highTarget = Math.ceil(total * 0.98);

    let acc = 0;
    let minL = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= lowTarget) {
        minL = i;
        break;
      }
    }

    acc = 0;
    let maxL = 255;
    for (let i = 0; i < 256; i++) {
      acc += hist[i];
      if (acc >= highTarget) {
        maxL = i;
        break;
      }
    }

    const span = Math.max(1, maxL - minL);
    const out = new Uint8ClampedArray(total * 4);
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      let v = Math.round(((gray[p] - minL) * 255) / span);
      if (v < 0) v = 0;
      else if (v > 255) v = 255;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }

    return { data: out, width, height };
  }

  /**
   * Otsu global thresholding binarization for washed-out or colored QR codes.
   */
  function binarizeOtsuRGBA(src, width, height) {
    const { gray, hist } = computeLuminanceAndHistogram(src, width, height);
    const total = width * height;

    let sumAll = 0;
    for (let i = 0; i < 256; i++) sumAll += i * hist[i];

    let sumBg = 0;
    let wBg = 0;
    let maxVar = -1;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wBg += hist[t];
      if (wBg === 0) continue;
      const wFg = total - wBg;
      if (wFg === 0) break;

      sumBg += t * hist[t];
      const mBg = sumBg / wBg;
      const mFg = (sumAll - sumBg) / wFg;
      const diff = mBg - mFg;
      const betweenVar = wBg * wFg * diff * diff;

      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        threshold = t;
      }
    }

    const out = new Uint8ClampedArray(total * 4);
    for (let p = 0, i = 0; p < total; p++, i += 4) {
      const v = gray[p] > threshold ? 255 : 0;
      out[i] = v;
      out[i + 1] = v;
      out[i + 2] = v;
      out[i + 3] = 255;
    }

    return { data: out, width, height };
  }

  /**
   * Invert RGB channels (turns white-on-dark inverted QR codes into standard black-on-white).
   */
  function invertRGBA(src, width, height) {
    const out = new Uint8ClampedArray(src.length);
    for (let i = 0; i < src.length; i += 4) {
      out[i] = 255 - src[i];
      out[i + 1] = 255 - src[i + 1];
      out[i + 2] = 255 - src[i + 2];
      out[i + 3] = 255;
    }
    return { data: out, width, height };
  }

  function tryRunJsQR(jsQRFn, img, inversionAttempts, passName) {
    const raw = jsQRFn(img.data, img.width, img.height, { inversionAttempts });
    if (!raw) return null;
    const text = decodeTextFromJsQRResult(raw);
    if (!text && (!raw.binaryData || raw.binaryData.length === 0)) {
      return null;
    }
    return {
      text,
      version: raw.version || null,
      pass: passName,
    };
  }

  /**
   * Pass 1 only (fast path): white quiet-zone padded original.
   */
  function decodeFastPass(rgba, width, height, jsQRFn) {
    if (!rgba || width < 8 || height < 8 || typeof jsQRFn !== 'function') return null;
    const maxDim = Math.max(width, height);
    const pad = Math.max(16, Math.min(48, Math.round(maxDim * 0.12)));

    if (maxDim <= 1600) {
      const padded = padRGBA(rgba, width, height, pad, [255, 255, 255]);
      return tryRunJsQR(jsQRFn, padded, 'dontInvert', 'jsqr-white-padded');
    }
    return null;
  }

  /**
   * Full fallback passes (scaling, contrast stretch, Otsu binarization,
   * dark quiet-zone inversion, unpadded raw).
   */
  function decodeFallbackPasses(rgba, width, height, jsQRFn) {
    if (!rgba || width < 8 || height < 8 || typeof jsQRFn !== 'function') return null;

    const maxDim = Math.max(width, height);
    const minDim = Math.min(width, height);
    const pad = Math.max(16, Math.min(48, Math.round(maxDim * 0.12)));

    // Normalize working copy for expensive passes (cap large, upscale tiny)
    let work = { data: rgba, width, height };

    // Pass 2a: Downscale large crops (> 1000px)
    if (maxDim > 1000) {
      const ratio = 960 / maxDim;
      const dstW = Math.max(8, Math.round(width * ratio));
      const dstH = Math.max(8, Math.round(height * ratio));
      work = scaleRGBA(rgba, width, height, dstW, dstH, false);
      const downPad = Math.max(16, Math.round(Math.max(dstW, dstH) * 0.12));
      const res = tryRunJsQR(
        jsQRFn,
        padRGBA(work.data, work.width, work.height, downPad, [255, 255, 255]),
        'attemptBoth',
        'jsqr-downscaled'
      );
      if (res) return res;
    }

    // Pass 2b: Upscale tiny QR crops (< 180px) with nearest-neighbor to keep crisp modules
    if (minDim < 180) {
      const factor = minDim < 100 ? 3 : 2;
      const dstW = width * factor;
      const dstH = height * factor;
      const upNearest = scaleRGBA(rgba, width, height, dstW, dstH, true);
      const upPad = Math.max(20, Math.round(Math.max(dstW, dstH) * 0.12));
      const res = tryRunJsQR(
        jsQRFn,
        padRGBA(upNearest.data, upNearest.width, upNearest.height, upPad, [255, 255, 255]),
        'attemptBoth',
        'jsqr-upscaled-nearest'
      );
      if (res) return res;

      work = upNearest;
    }

    const workPad = Math.max(16, Math.min(48, Math.round(Math.max(work.width, work.height) * 0.12)));

    // Pass 3: Inverted QR codes (white-on-dark, even tightly cropped with zero quiet zone).
    // Explicitly invert pixels + add white quiet zone and pass 'dontInvert' (avoids jsQR 1.4.0's 'onlyInvert' bug).
    const invertedWork = invertRGBA(work.data, work.width, work.height);
    let res = tryRunJsQR(
      jsQRFn,
      padRGBA(invertedWork.data, invertedWork.width, invertedWork.height, workPad, [255, 255, 255]),
      'dontInvert',
      'jsqr-explicit-invert'
    );
    if (res) return res;

    // Pass 4: Contrast-stretched grayscale + white quiet zone
    const contrasted = enhanceContrastRGBA(work.data, work.width, work.height);
    res = tryRunJsQR(
      jsQRFn,
      padRGBA(contrasted.data, contrasted.width, contrasted.height, workPad, [255, 255, 255]),
      'dontInvert',
      'jsqr-contrast-enhanced'
    );
    if (res) return res;

    // Pass 5: Otsu binarized (normal and inverted) + white quiet zone
    const otsu = binarizeOtsuRGBA(work.data, work.width, work.height);
    res = tryRunJsQR(
      jsQRFn,
      padRGBA(otsu.data, otsu.width, otsu.height, workPad, [255, 255, 255]),
      'dontInvert',
      'jsqr-otsu-white'
    );
    if (res) return res;

    const invertedOtsu = invertRGBA(otsu.data, otsu.width, otsu.height);
    res = tryRunJsQR(
      jsQRFn,
      padRGBA(invertedOtsu.data, invertedOtsu.width, invertedOtsu.height, workPad, [255, 255, 255]),
      'dontInvert',
      'jsqr-otsu-explicit-invert'
    );
    if (res) return res;

    return null;
  }

  /**
   * Combined full multi-pass decoder (convenience helper for tests or non-BarcodeDetector environments).
   */
  function decodeQrFromRGBA(rgba, width, height, jsQRFn) {
    return (
      decodeFastPass(rgba, width, height, jsQRFn) ||
      decodeFallbackPasses(rgba, width, height, jsQRFn)
    );
  }

  const api = {
    decodeBytesSmart,
    decodeTextFromJsQRResult,
    computeCropBox,
    padRGBA,
    scaleRGBA,
    enhanceContrastRGBA,
    binarizeOtsuRGBA,
    invertRGBA,
    decodeFastPass,
    decodeFallbackPasses,
    decodeQrFromRGBA,
  };

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.QRDecoder = api;
  }
})(typeof self !== 'undefined' ? self : this);
