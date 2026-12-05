/* global importScripts, jsQR, QRDecoder, BarcodeDetector, OffscreenCanvas, createImageBitmap */
'use strict';

importScripts('lib/jsQR.js', 'qr-decoder.js');

const DEFAULT_TITLE = '框选识别二维码 (Alt+Shift+Q)';
let cachedBarcodeDetector = undefined;

/**
 * Lazily initialize Chrome's native BarcodeDetector (if supported on this platform/Chrome build).
 */
async function getNativeQrDetector() {
  if (cachedBarcodeDetector !== undefined) {
    return cachedBarcodeDetector;
  }
  if (typeof BarcodeDetector === 'undefined') {
    cachedBarcodeDetector = null;
    return null;
  }
  try {
    if (typeof BarcodeDetector.getSupportedFormats === 'function') {
      const formats = await BarcodeDetector.getSupportedFormats();
      if (!Array.isArray(formats) || !formats.includes('qr_code')) {
        cachedBarcodeDetector = null;
        return null;
      }
    }
    cachedBarcodeDetector = new BarcodeDetector({ formats: ['qr_code'] });
  } catch (_) {
    cachedBarcodeDetector = null;
  }
  return cachedBarcodeDetector;
}

/**
 * Attempt detection with native BarcodeDetector on a white-quiet-zone padded OffscreenCanvas.
 */
async function tryNativeBarcodeDetector(bitmap, crop) {
  const detector = await getNativeQrDetector();
  if (!detector) return null;

  try {
    const pad = Math.max(16, Math.min(48, Math.round(Math.max(crop.sw, crop.sh) * 0.12)));
    const canvas = new OffscreenCanvas(crop.sw + pad * 2, crop.sh + pad * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, pad, pad, crop.sw, crop.sh);

    const barcodes = await detector.detect(canvas);
    if (Array.isArray(barcodes) && barcodes.length > 0) {
      const first = barcodes.find((b) => typeof b.rawValue === 'string' && b.rawValue.length > 0);
      if (first) {
        return {
          text: first.rawValue,
          version: null,
          pass: 'native-barcode-detector',
        };
      }
    }
  } catch (_) {
    // Gracefully fall back to jsQR passes
  }
  return null;
}

/**
 * Show brief visual error feedback on the extension icon for restricted pages (e.g., chrome://).
 */
async function flashRestrictedBadge(tabId, reason) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#EF4444' });
    await chrome.action.setBadgeText({ tabId, text: '!' });
    await chrome.action.setTitle({ tabId, title: reason });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
      chrome.action.setTitle({ tabId, title: DEFAULT_TITLE }).catch(() => {});
    }, 3500);
  } catch (_) {
    // Tab may already be closed
  }
}

/**
 * Clicking the toolbar icon (or pressing Alt+Shift+Q) activates/toggles region selection.
 */
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || typeof tab.id !== 'number') return;

  // Clear any lingering warning badge on this tab
  chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {});

  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'TOGGLE_SELECTOR' });
    return;
  } catch (_) {
    // Content script is not injected into this tab yet; proceed to inject
  }

  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
    await chrome.tabs.sendMessage(tab.id, { type: 'START_SELECTOR' });
  } catch (err) {
    const url = tab.url || '';
    let reason = '当前页面不支持框选扫码';
    if (/^(chrome|edge|brave|chrome-extension|devtools):\/\//i.test(url)) {
      reason = '浏览器内置系统页面受安全限制，无法框选扫码';
    } else if (/^https?:\/\/chromewebstore\.google\.com|^https?:\/\/chrome\.google\.com\/webstore/i.test(url)) {
      reason = 'Chrome 应用商店页面受安全限制，无法框选扫码';
    } else if (/^file:\/\//i.test(url)) {
      reason = '本地文件页请在扩展管理中开启“允许访问文件网址”后再试';
    }
    await flashRestrictedBadge(tab.id, reason);
  }
});

/**
 * Capture the visible viewport of the sender tab, crop to the selected rectangle,
 * and decode any QR code inside it.
 */
async function handleCaptureAndScan(rect, tab) {
  if (!tab || typeof tab.windowId !== 'number') {
    return { ok: false, error: '无法获取当前标签页信息' };
  }
  if (!rect || rect.width < 4 || rect.height < 4) {
    return { ok: false, error: '框选区域过小，请重新拖拽框选' };
  }

  let bitmap = null;
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
    const response = await fetch(dataUrl);
    const blob = await response.blob();
    bitmap = await createImageBitmap(blob);

    const crop = QRDecoder.computeCropBox(bitmap.width, bitmap.height, rect);
    if (crop.sw < 8 || crop.sh < 8) {
      return { ok: false, error: '框选区域像素过小，请放大页面或框选完整二维码' };
    }

    const canvas = new OffscreenCanvas(crop.sw, crop.sh);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { ok: false, error: '无法初始化画布上下文' };
    }

    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
    const imageData = ctx.getImageData(0, 0, crop.sw, crop.sh);

    // Stage 1: Fast jsQR pass with white quiet-zone padding (preserves exact UTF-8 / GB18030 / ECI bytes)
    let result = QRDecoder.decodeFastPass(imageData.data, crop.sw, crop.sh, self.jsQR);

    // Stage 2: Native Chrome BarcodeDetector (handles perspective distortion, rotated or logo-embedded QR codes)
    if (!result) {
      result = await tryNativeBarcodeDetector(bitmap, crop);
    }

    // Stage 3: Full multi-pass jsQR fallbacks (upscaling tiny QR, downscaling large crops,
    // contrast stretching, Otsu binarization, dark quiet-zone for inverted white-on-black QR)
    if (!result) {
      result = QRDecoder.decodeFallbackPasses(imageData.data, crop.sw, crop.sh, self.jsQR);
    }

    if (result) {
      return {
        ok: true,
        found: true,
        text: result.text,
        method: result.pass,
        cropSize: { width: crop.sw, height: crop.sh },
      };
    }

    return {
      ok: true,
      found: false,
      cropSize: { width: crop.sw, height: crop.sh },
    };
  } catch (err) {
    const msg = err && err.message ? err.message : String(err);
    return {
      ok: false,
      error: `截屏或识别失败：${msg}`,
    };
  } finally {
    if (bitmap && typeof bitmap.close === 'function') {
      try {
        bitmap.close();
      } catch (_) {}
    }
  }
}

/**
 * Message router from content scripts.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || typeof message.type !== 'string') return false;

  if (message.type === 'CAPTURE_AND_SCAN') {
    handleCaptureAndScan(message.rect, sender.tab)
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          error: err && err.message ? err.message : '未知错误',
        })
      );
    return true; // Keep message channel open for async response
  }

  if (message.type === 'OPEN_URL') {
    try {
      const parsed = new URL(message.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        chrome.tabs.create({
          url: parsed.href,
          openerTabId: sender.tab ? sender.tab.id : undefined,
        });
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false, error: '出于安全限制，仅支持直接打开 http/https 链接' });
      }
    } catch (_) {
      sendResponse({ ok: false, error: '无效的链接格式' });
    }
    return false;
  }

  return false;
});
