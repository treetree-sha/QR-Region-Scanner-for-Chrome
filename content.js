(() => {
  'use strict';

  if (window.__QR_REGION_SCANNER_LOADED__) {
    return;
  }
  window.__QR_REGION_SCANNER_LOADED__ = true;

  const HOST_ID = 'qr-region-scanner-extension-host';
  const MIN_SELECT_PX = 8;

  let hostEl = null;
  let shadowRoot = null;
  let isSelecting = false;
  let isScanning = false;
  let activeOverlayCleanup = null;
  let activeResultCleanup = null;

  /**
   * Ensure the isolated Shadow DOM host exists on document.documentElement.
   */
  function ensureHost() {
    if (hostEl && hostEl.isConnected && shadowRoot) {
      return shadowRoot;
    }

    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    hostEl = document.createElement('div');
    hostEl.id = HOST_ID;
    hostEl.style.cssText =
      'all: initial !important; position: fixed !important; inset: 0 !important; ' +
      'z-index: 2147483647 !important; pointer-events: none !important; display: block !important;';

    shadowRoot = hostEl.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = getStyles();
    shadowRoot.appendChild(style);

    (document.documentElement || document.body).appendChild(hostEl);
    return shadowRoot;
  }

  function removeHostIfEmpty() {
    if (!isSelecting && !activeResultCleanup && hostEl) {
      hostEl.remove();
      hostEl = null;
      shadowRoot = null;
    }
  }

  function getStyles() {
    return `
      :host {
        all: initial;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 14px;
        line-height: 1.5;
        color: #0f172a;
        -webkit-font-smoothing: antialiased;
      }

      *, *::before, *::after {
        box-sizing: border-box;
      }

      /* Selection overlay */
      .qrs-overlay {
        position: fixed;
        inset: 0;
        cursor: crosshair;
        pointer-events: auto;
        user-select: none;
        -webkit-user-select: none;
        touch-action: none;
        background: rgba(15, 23, 42, 0.36);
        transition: background 0.12s ease;
      }

      .qrs-overlay.qrs-dragging {
        background: transparent;
      }

      .qrs-banner {
        position: fixed;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 10px 18px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.88);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        color: #f8fafc;
        font-size: 13px;
        font-weight: 500;
        letter-spacing: 0.01em;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.28), 0 0 0 1px rgba(255, 255, 255, 0.12);
        pointer-events: none;
        white-space: nowrap;
        z-index: 3;
        transition: opacity 0.15s ease;
      }

      .qrs-banner.qrs-banner-faded {
        opacity: 0.25;
      }

      .qrs-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #38bdf8;
        box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.28);
        flex-shrink: 0;
      }

      .qrs-kbd {
        display: inline-block;
        padding: 1px 6px;
        font-size: 11px;
        font-weight: 600;
        border-radius: 5px;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.2);
        color: #e2e8f0;
      }

      .qrs-selection {
        position: fixed;
        display: none;
        border: 2px solid #38bdf8;
        box-shadow: 0 0 0 99999px rgba(15, 23, 42, 0.46), 0 0 16px rgba(56, 189, 248, 0.35);
        pointer-events: none;
        z-index: 2;
      }

      .qrs-corner {
        position: absolute;
        width: 12px;
        height: 12px;
        border-color: #ffffff;
        border-style: solid;
      }
      .qrs-corner.tl { top: -2px; left: -2px; border-width: 3px 0 0 3px; }
      .qrs-corner.tr { top: -2px; right: -2px; border-width: 3px 3px 0 0; }
      .qrs-corner.bl { bottom: -2px; left: -2px; border-width: 0 0 3px 3px; }
      .qrs-corner.br { bottom: -2px; right: -2px; border-width: 0 3px 3px 0; }

      .qrs-size-badge {
        position: absolute;
        left: 0;
        top: -28px;
        padding: 2px 8px;
        border-radius: 5px;
        background: rgba(15, 23, 42, 0.88);
        color: #f8fafc;
        font-size: 11px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        white-space: nowrap;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }

      .qrs-size-badge.inside {
        top: 6px;
        left: 6px;
      }

      /* Result Modal Card */
      .qrs-card {
        position: fixed;
        top: 24px;
        right: 24px;
        width: 390px;
        max-width: calc(100vw - 32px);
        background: #ffffff;
        border-radius: 14px;
        box-shadow: 0 20px 50px rgba(15, 23, 42, 0.22), 0 0 0 1px rgba(15, 23, 42, 0.08);
        pointer-events: auto;
        overflow: hidden;
        color: #0f172a;
        animation: qrs-pop-in 0.18s cubic-bezier(0.16, 1, 0.3, 1);
      }

      @keyframes qrs-pop-in {
        from {
          opacity: 0;
          transform: translateY(-8px) scale(0.97);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      .qrs-card-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 13px 16px;
        background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
        border-bottom: 1px solid #e2e8f0;
        cursor: move;
        user-select: none;
      }

      .qrs-title-wrap {
        display: flex;
        align-items: center;
        gap: 9px;
        min-width: 0;
      }

      .qrs-status-icon {
        width: 24px;
        height: 24px;
        border-radius: 7px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }

      .qrs-status-icon.success {
        background: #dcfce7;
        color: #15803d;
      }

      .qrs-status-icon.warn {
        background: #fef3c7;
        color: #b45309;
      }

      .qrs-status-icon.error {
        background: #fee2e2;
        color: #b91c1c;
      }

      .qrs-title {
        font-size: 14px;
        font-weight: 600;
        color: #0f172a;
        margin: 0;
      }

      .qrs-type-pill {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 7px;
        border-radius: 999px;
        background: #e0f2fe;
        color: #0369a1;
        white-space: nowrap;
      }

      .qrs-close-btn {
        width: 28px;
        height: 28px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: #64748b;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        transition: background 0.12s ease, color 0.12s ease;
        flex-shrink: 0;
      }

      .qrs-close-btn:hover {
        background: #e2e8f0;
        color: #0f172a;
      }

      .qrs-card-body {
        padding: 15px 16px 16px;
      }

      .qrs-content-box {
        width: 100%;
        max-height: 210px;
        overflow-y: auto;
        padding: 11px 12px;
        border-radius: 10px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "PingFang SC", "Microsoft YaHei", monospace;
        font-size: 13px;
        line-height: 1.55;
        color: #0f172a;
        white-space: pre-wrap;
        word-break: break-all;
        user-select: text;
        -webkit-user-select: text;
      }

      .qrs-wifi-grid {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: 6px 12px;
        padding: 10px 12px;
        margin-bottom: 10px;
        border-radius: 10px;
        background: #f0f9ff;
        border: 1px solid #bae6fd;
        font-size: 13px;
      }

      .qrs-wifi-label {
        color: #0369a1;
        font-weight: 600;
        white-space: nowrap;
      }

      .qrs-wifi-value {
        color: #0f172a;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        word-break: break-all;
        user-select: text;
      }

      .qrs-hint-text {
        margin: 0;
        font-size: 13px;
        color: #475569;
        line-height: 1.6;
      }

      .qrs-tips-list {
        margin: 8px 0 0;
        padding-left: 18px;
        font-size: 12px;
        color: #64748b;
        line-height: 1.65;
      }

      .qrs-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 14px;
      }

      .qrs-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 35px;
        padding: 0 13px;
        border-radius: 8px;
        border: 1px solid transparent;
        font-family: inherit;
        font-size: 13px;
        font-weight: 500;
        cursor: pointer;
        transition: background 0.14s ease, border-color 0.14s ease, transform 0.08s ease;
        white-space: nowrap;
      }

      .qrs-btn:active {
        transform: scale(0.98);
      }

      .qrs-btn-primary {
        background: #2563eb;
        color: #ffffff;
      }

      .qrs-btn-primary:hover {
        background: #1d4ed8;
      }

      .qrs-btn-primary.copied {
        background: #16a34a;
      }

      .qrs-btn-accent {
        background: #0ea5e9;
        color: #ffffff;
      }

      .qrs-btn-accent:hover {
        background: #0284c7;
      }

      .qrs-btn-secondary {
        background: #f1f5f9;
        color: #334155;
        border-color: #cbd5e1;
      }

      .qrs-btn-secondary:hover {
        background: #e2e8f0;
        color: #0f172a;
      }

      .qrs-btn-spacer {
        flex: 1;
      }
    `;
  }

  /**
   * Reliable clipboard copy with execCommand fallback for non-HTTPS / local pages.
   */
  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      // Fall through to legacy textarea fallback
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position: fixed; left: -9999px; top: -9999px; opacity: 0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  /**
   * Check whether a decoded string is a safe http/https URL.
   */
  function parseSafeHttpUrl(text) {
    const trimmed = (text || '').trim();
    if (!/^https?:\/\//i.test(trimmed) || /\s/.test(trimmed)) {
      return null;
    }
    try {
      const parsed = new URL(trimmed);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
        return parsed.href;
      }
    } catch (_) {}
    return null;
  }

  /**
   * Parse standard ZXing WIFI: QR code payload:
   * e.g. WIFI:T:WPA;S:MySSID;P:MyPass;H:false;;
   */
  function parseWifiQr(text) {
    const trimmed = (text || '').trim();
    if (!/^WIFI:/i.test(trimmed)) return null;

    const body = trimmed.slice(5);
    const fields = {};
    let key = '';
    let val = '';
    let readingKey = true;

    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === '\\' && i + 1 < body.length) {
        if (readingKey) key += body[++i];
        else val += body[++i];
      } else if (readingKey && ch === ':') {
        readingKey = false;
      } else if (!readingKey && ch === ';') {
        if (key) fields[key.toUpperCase()] = val;
        key = '';
        val = '';
        readingKey = true;
      } else {
        if (readingKey) key += ch;
        else val += ch;
      }
    }
    if (key && !readingKey) fields[key.toUpperCase()] = val;

    if (!fields.S && !fields.P) return null;
    return {
      ssid: fields.S || '',
      password: fields.P || '',
      security: fields.T || '未指定',
      hidden: /^true$/i.test(fields.H || ''),
    };
  }

  function detectContentType(text) {
    if (parseSafeHttpUrl(text)) return '网址链接';
    if (parseWifiQr(text)) return 'Wi-Fi 配置';
    const trimmed = (text || '').trim();
    if (/^mailto:/i.test(trimmed)) return '电子邮箱';
    if (/^tel:/i.test(trimmed)) return '电话号码';
    if (/^BEGIN:VCARD/i.test(trimmed)) return '联系人名片';
    if (/^otpauth:\/\//i.test(trimmed)) return '双重验证密钥';
    return '文本内容';
  }

  function closeResultCard() {
    if (typeof activeResultCleanup === 'function') {
      const fn = activeResultCleanup;
      activeResultCleanup = null;
      fn();
    }
    removeHostIfEmpty();
  }

  function stopSelector() {
    if (typeof activeOverlayCleanup === 'function') {
      const fn = activeOverlayCleanup;
      activeOverlayCleanup = null;
      fn();
    }
    isSelecting = false;
    removeHostIfEmpty();
  }

  /**
   * Wait for the browser to composite cleanly after hiding the overlay before taking screenshot.
   */
  function waitForCleanFrame() {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTimeout(resolve, 45);
        });
      });
    });
  }

  /**
   * Build an SVG element safely from static trusted icon paths.
   */
  function createIconSvg(pathD, size = 15) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2.1');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', pathD);
    svg.appendChild(path);
    return svg;
  }

  /**
   * Make the result card draggable by its header within viewport bounds.
   */
  function attachCardDrag(card, handle) {
    let dragging = false;
    let offsetX = 0;
    let offsetY = 0;

    const onDown = (e) => {
      if (e.button !== 0 || e.target.closest('button')) return;
      dragging = true;
      const rect = card.getBoundingClientRect();
      card.style.left = `${rect.left}px`;
      card.style.top = `${rect.top}px`;
      card.style.right = 'auto';
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      handle.setPointerCapture(e.pointerId);
    };

    const onMove = (e) => {
      if (!dragging) return;
      const maxX = Math.max(0, window.innerWidth - card.offsetWidth);
      const maxY = Math.max(0, window.innerHeight - card.offsetHeight);
      const nx = Math.max(0, Math.min(maxX, e.clientX - offsetX));
      const ny = Math.max(0, Math.min(maxY, e.clientY - offsetY));
      card.style.left = `${nx}px`;
      card.style.top = `${ny}px`;
    };

    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      try {
        handle.releasePointerCapture(e.pointerId);
      } catch (_) {}
    };

    handle.addEventListener('pointerdown', onDown);
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  }

  /**
   * Display the floating Shadow DOM result card (success, not found, or error).
   */
  function showResultCard(options) {
    closeResultCard();
    const root = ensureHost();

    const card = document.createElement('div');
    card.className = 'qrs-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', '二维码识别结果');

    // Header
    const header = document.createElement('div');
    header.className = 'qrs-card-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'qrs-title-wrap';

    const iconWrap = document.createElement('div');
    iconWrap.className = `qrs-status-icon ${options.status}`;

    if (options.status === 'success') {
      iconWrap.appendChild(createIconSvg('M20 6L9 17l-5-5', 15));
    } else if (options.status === 'warn') {
      iconWrap.appendChild(createIconSvg('M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z', 15));
    } else {
      iconWrap.appendChild(createIconSvg('M18 6L6 18M6 6l12 12', 15));
    }

    const title = document.createElement('h3');
    title.className = 'qrs-title';
    title.textContent = options.title;

    titleWrap.appendChild(iconWrap);
    titleWrap.appendChild(title);

    if (options.typeBadge) {
      const pill = document.createElement('span');
      pill.className = 'qrs-type-pill';
      pill.textContent = options.typeBadge;
      titleWrap.appendChild(pill);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'qrs-close-btn';
    closeBtn.title = '关闭 (ESC)';
    closeBtn.setAttribute('aria-label', '关闭');
    closeBtn.appendChild(createIconSvg('M18 6L6 18M6 6l12 12', 16));
    closeBtn.addEventListener('click', closeResultCard);

    header.appendChild(titleWrap);
    header.appendChild(closeBtn);
    card.appendChild(header);

    // Body
    const body = document.createElement('div');
    body.className = 'qrs-card-body';

    const actions = document.createElement('div');
    actions.className = 'qrs-actions';

    if (options.status === 'success') {
      const text = options.text || '';
      const safeUrl = parseSafeHttpUrl(text);
      const wifi = parseWifiQr(text);

      if (wifi) {
        const wifiGrid = document.createElement('div');
        wifiGrid.className = 'qrs-wifi-grid';
        const rows = [
          ['网络名称', wifi.ssid || '(空)'],
          ['加密方式', wifi.security],
          ['连接密码', wifi.password || '(无密码)'],
        ];
        if (wifi.hidden) rows.push(['隐藏网络', '是']);

        for (const [k, v] of rows) {
          const lk = document.createElement('span');
          lk.className = 'qrs-wifi-label';
          lk.textContent = k;
          const lv = document.createElement('span');
          lv.className = 'qrs-wifi-value';
          lv.textContent = v;
          wifiGrid.appendChild(lk);
          wifiGrid.appendChild(lv);
        }
        body.appendChild(wifiGrid);
      }

      const contentBox = document.createElement('div');
      contentBox.className = 'qrs-content-box';
      contentBox.textContent = text;
      body.appendChild(contentBox);

      // Copy button
      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'qrs-btn qrs-btn-primary';
      const copyIcon = createIconSvg('M9 9h10a2 2 0 012 2v10a2 2 0 01-2 2H9a2 2 0 01-2-2V11a2 2 0 012-2zM5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1', 14);
      const copyLabel = document.createElement('span');
      copyLabel.textContent = '复制内容';
      copyBtn.appendChild(copyIcon);
      copyBtn.appendChild(copyLabel);
      let copyTimer = null;
      copyBtn.addEventListener('click', async () => {
        const ok = await copyToClipboard(text);
        if (ok) {
          copyBtn.classList.add('copied');
          copyLabel.textContent = '已复制 ✓';
          clearTimeout(copyTimer);
          copyTimer = setTimeout(() => {
            copyBtn.classList.remove('copied');
            copyLabel.textContent = '复制内容';
          }, 2000);
        } else {
          copyLabel.textContent = '请手动选中复制';
        }
      });
      actions.appendChild(copyBtn);

      // Open URL button (only for validated http/https URLs)
      if (safeUrl) {
        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'qrs-btn qrs-btn-accent';
        openBtn.appendChild(createIconSvg('M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6M15 3h6v6M10 14L21 3', 14));
        const openLabel = document.createElement('span');
        openLabel.textContent = '打开链接';
        openBtn.appendChild(openLabel);
        openBtn.addEventListener('click', () => {
          chrome.runtime.sendMessage({ type: 'OPEN_URL', url: safeUrl });
        });
        actions.appendChild(openBtn);
      }

      // Copy Wi-Fi password quick button
      if (wifi && wifi.password) {
        const pwBtn = document.createElement('button');
        pwBtn.type = 'button';
        pwBtn.className = 'qrs-btn qrs-btn-accent';
        const pwLabel = document.createElement('span');
        pwLabel.textContent = '复制密码';
        pwBtn.appendChild(pwLabel);
        let pwTimer = null;
        pwBtn.addEventListener('click', async () => {
          const ok = await copyToClipboard(wifi.password);
          if (ok) {
            pwLabel.textContent = '密码已复制 ✓';
            clearTimeout(pwTimer);
            pwTimer = setTimeout(() => {
              pwLabel.textContent = '复制密码';
            }, 2000);
          }
        });
        actions.appendChild(pwBtn);
      }

      const rescanBtn = document.createElement('button');
      rescanBtn.type = 'button';
      rescanBtn.className = 'qrs-btn qrs-btn-secondary';
      rescanBtn.textContent = '再次框选';
      rescanBtn.addEventListener('click', () => {
        closeResultCard();
        startSelector();
      });
      actions.appendChild(rescanBtn);
    } else {
      const hint = document.createElement('p');
      hint.className = 'qrs-hint-text';
      hint.textContent = options.message || '未在框选区域内识别到二维码。';
      body.appendChild(hint);

      if (options.tips && options.tips.length > 0) {
        const ul = document.createElement('ul');
        ul.className = 'qrs-tips-list';
        for (const tip of options.tips) {
          const li = document.createElement('li');
          li.textContent = tip;
          ul.appendChild(li);
        }
        body.appendChild(ul);
      }

      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'qrs-btn qrs-btn-primary';
      retryBtn.textContent = '重新框选';
      retryBtn.addEventListener('click', () => {
        closeResultCard();
        startSelector();
      });
      actions.appendChild(retryBtn);

      const dismissBtn = document.createElement('button');
      dismissBtn.type = 'button';
      dismissBtn.className = 'qrs-btn qrs-btn-secondary';
      dismissBtn.textContent = '关闭';
      dismissBtn.addEventListener('click', closeResultCard);
      actions.appendChild(dismissBtn);
    }

    body.appendChild(actions);
    card.appendChild(body);
    attachCardDrag(card, header);
    root.appendChild(card);

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeResultCard();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);

    activeResultCleanup = () => {
      window.removeEventListener('keydown', onKeyDown, true);
      card.remove();
    };
  }

  /**
   * Capture the selected viewport area via background service worker and display result.
   */
  async function scanSelectedRegion(rawRect) {
    if (isScanning) return;
    isScanning = true;

    // Account for visualViewport offset/scale (handles trackpad pinch-zoom while being a no-op at scale=1)
    const vv = window.visualViewport;
    const vvScale = vv && vv.scale ? vv.scale : 1;
    const vvOffsetLeft = vv ? vv.offsetLeft : 0;
    const vvOffsetTop = vv ? vv.offsetTop : 0;

    const rect = {
      x: (rawRect.x - vvOffsetLeft) * vvScale,
      y: (rawRect.y - vvOffsetTop) * vvScale,
      width: rawRect.width * vvScale,
      height: rawRect.height * vvScale,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      clientWidth: document.documentElement ? document.documentElement.clientWidth : window.innerWidth,
      clientHeight: document.documentElement ? document.documentElement.clientHeight : window.innerHeight,
      dpr: window.devicePixelRatio || 1,
    };

    try {
      await waitForCleanFrame();

      const response = await chrome.runtime.sendMessage({
        type: 'CAPTURE_AND_SCAN',
        rect,
      });

      if (!response) {
        showResultCard({
          status: 'error',
          title: '扫描失败',
          message: '未能连接到插件后台服务，请刷新页面后重试。',
        });
        return;
      }

      if (!response.ok) {
        showResultCard({
          status: 'error',
          title: '扫描失败',
          message: response.error || '截屏或解析过程中发生错误。',
        });
        return;
      }

      if (response.found) {
        showResultCard({
          status: 'success',
          title: '扫描成功',
          typeBadge: detectContentType(response.text),
          text: response.text,
        });
      } else {
        showResultCard({
          status: 'warn',
          title: '未识别到二维码',
          message: '在当前框选的区域中没有检测到有效的二维码。',
          tips: [
            '请完整框选二维码的三个定位角，并在四周留出少量空白边缘',
            '若页面中的二维码较小或模糊，可按 Ctrl + 放大网页后再框选',
          ],
        });
      }
    } catch (err) {
      showResultCard({
        status: 'error',
        title: '扫描异常',
        message: err && err.message ? err.message : '扩展通信失败，请刷新页面后重试。',
      });
    } finally {
      isScanning = false;
    }
  }

  /**
   * Launch the full-viewport interactive drag-to-select overlay.
   */
  function startSelector() {
    if (isScanning) return;
    closeResultCard();
    stopSelector();

    const root = ensureHost();
    isSelecting = true;

    const overlay = document.createElement('div');
    overlay.className = 'qrs-overlay';

    const banner = document.createElement('div');
    banner.className = 'qrs-banner';

    const dot = document.createElement('span');
    dot.className = 'qrs-dot';
    const bannerText = document.createElement('span');
    bannerText.textContent = '按住左键拖拽框选二维码区域';
    const kbdEsc = document.createElement('span');
    kbdEsc.className = 'qrs-kbd';
    kbdEsc.textContent = 'ESC / 右键取消';

    banner.appendChild(dot);
    banner.appendChild(bannerText);
    banner.appendChild(kbdEsc);

    const selection = document.createElement('div');
    selection.className = 'qrs-selection';

    for (const pos of ['tl', 'tr', 'bl', 'br']) {
      const c = document.createElement('span');
      c.className = `qrs-corner ${pos}`;
      selection.appendChild(c);
    }

    const sizeBadge = document.createElement('span');
    sizeBadge.className = 'qrs-size-badge';
    selection.appendChild(sizeBadge);

    overlay.appendChild(selection);
    overlay.appendChild(banner);
    root.appendChild(overlay);

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let currentRect = null;

    function updateBox(x1, y1, x2, y2) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cx1 = Math.max(0, Math.min(vw, x1));
      const cy1 = Math.max(0, Math.min(vh, y1));
      const cx2 = Math.max(0, Math.min(vw, x2));
      const cy2 = Math.max(0, Math.min(vh, y2));

      const left = Math.min(cx1, cx2);
      const top = Math.min(cy1, cy2);
      const width = Math.abs(cx2 - cx1);
      const height = Math.abs(cy2 - cy1);

      currentRect = { x: left, y: top, width, height };

      selection.style.display = 'block';
      selection.style.left = `${left}px`;
      selection.style.top = `${top}px`;
      selection.style.width = `${width}px`;
      selection.style.height = `${height}px`;

      sizeBadge.textContent = `${Math.round(width)} × ${Math.round(height)}`;
      if (top < 36) {
        sizeBadge.classList.add('inside');
      } else {
        sizeBadge.classList.remove('inside');
      }

      // Fade top banner slightly if selection approaches top area
      if (top < 80) {
        banner.classList.add('qrs-banner-faded');
      } else {
        banner.classList.remove('qrs-banner-faded');
      }
    }

    const onPointerDown = (e) => {
      if (e.button === 2) {
        e.preventDefault();
        stopSelector();
        return;
      }
      if (e.button !== 0) return;

      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      overlay.classList.add('qrs-dragging');
      try {
        overlay.setPointerCapture(e.pointerId);
      } catch (_) {}
      updateBox(startX, startY, startX, startY);
    };

    const onPointerMove = (e) => {
      if (!dragging) return;
      e.preventDefault();
      updateBox(startX, startY, e.clientX, e.clientY);
    };

    const onPointerUp = (e) => {
      if (!dragging) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = false;
      try {
        overlay.releasePointerCapture(e.pointerId);
      } catch (_) {}

      updateBox(startX, startY, e.clientX, e.clientY);

      if (!currentRect || currentRect.width < MIN_SELECT_PX || currentRect.height < MIN_SELECT_PX) {
        // Ignore accidental tiny click; keep overlay ready so user can drag again
        selection.style.display = 'none';
        overlay.classList.remove('qrs-dragging');
        banner.classList.remove('qrs-banner-faded');
        bannerText.textContent = '选区过小，请按住左键拖拽出矩形框选区域';
        currentRect = null;
        return;
      }

      const finalRect = { ...currentRect };
      stopSelector();
      scanSelectedRegion(finalRect);
    };

    const onContextMenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      stopSelector();
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        stopSelector();
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        stopSelector();
      }
    };

    overlay.addEventListener('pointerdown', onPointerDown);
    overlay.addEventListener('pointermove', onPointerMove);
    overlay.addEventListener('pointerup', onPointerUp);
    overlay.addEventListener('pointercancel', stopSelector);
    overlay.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('visibilitychange', onVisibilityChange);

    activeOverlayCleanup = () => {
      overlay.removeEventListener('pointerdown', onPointerDown);
      overlay.removeEventListener('pointermove', onPointerMove);
      overlay.removeEventListener('pointerup', onPointerUp);
      overlay.removeEventListener('pointercancel', stopSelector);
      overlay.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      overlay.remove();
    };
  }

  /**
   * Listen to toolbar activation commands from background.js.
   */
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === 'START_SELECTOR') {
      startSelector();
      sendResponse({ ok: true, active: true });
      return false;
    }

    if (message.type === 'TOGGLE_SELECTOR') {
      if (isSelecting) {
        stopSelector();
        sendResponse({ ok: true, active: false });
      } else {
        startSelector();
        sendResponse({ ok: true, active: true });
      }
      return false;
    }

    return false;
  });
})();
