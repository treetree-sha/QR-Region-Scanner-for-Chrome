# QR Region Scanner for Chrome

[简体中文](./README.md) | English

A lightweight Chrome Manifest V3 extension that lets you click the toolbar icon, drag a selection box over any area of a web page, and decode QR codes completely offline in your browser.

## Features

- **One-Click Region Selection**: Click the extension icon (or press `Alt + Shift + Q`) to drag-select any QR code on the current page. Press `ESC` or right-click to cancel anytime.
- **High-Accuracy Multi-Pass Decoding**:
  - Combines `jsQR` with Chrome's native `BarcodeDetector` and automatically pads a quiet zone, so tightly cropped QR codes still decode reliably.
  - Handles inverted (white-on-dark) QR codes, tiny QR codes (automatic upscaling), low-contrast/tinted QR codes (contrast enhancement & Otsu binarization), and high-DPI / zoomed viewports.
  - Full Unicode support including **UTF-8** and legacy **GBK / GB18030** Chinese byte-mode QR codes.
- **Smart Floating Result Card**:
  - Rendered inside an isolated Shadow DOM (draggable by its header) so host page CSS never breaks the UI.
  - Automatically detects safe `http/https` URLs (one-click **Open Link**), `WIFI:` payloads (parses SSID, security type, password, with one-click **Copy Password**), and plain text.
  - One-click copy to clipboard and **Scan Again** action.
- **Privacy First**: Requests only minimal permissions (`activeTab`, `scripting`). All screenshot cropping and QR decoding run 100% locally in the browser—no data is ever sent to external servers.

## Download & Installation (Google Chrome)

Download the latest release packages from [**GitHub Releases**](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest):

- **ZIP Package (Recommended)**: [`QR-Region-Scanner-v1.0.0.zip`](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/download/v1.0.0/QR-Region-Scanner-v1.0.0.zip)
- **CRX Package**: [`QR-Region-Scanner-v1.0.0.crx`](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/download/v1.0.0/QR-Region-Scanner-v1.0.0.crx)

### Option 1: Install from `.zip` Release Package (Recommended)

1. Download `QR-Region-Scanner-v1.0.0.zip` from the [Releases page](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest) and extract it to a local folder.
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** in the top-left corner and select the extracted `QR-Region-Scanner-v1.0.0` folder.
5. Pin **QR Region Scanner** to the Chrome toolbar from the Extensions (puzzle piece) menu for quick access.

### Option 2: Install from `.crx` Package

1. Download `QR-Region-Scanner-v1.0.0.crx` from the [Releases page](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest) (or use [`QRscaner.crx`](./QRscaner.crx) in the repository root).
2. Open Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** in the top-right corner.
4. Drag and drop the `.crx` file onto the Extensions page and click **Add extension** in the confirmation prompt.
5. Pin the extension to the Chrome toolbar.

> **Note**: Some stable Chrome builds on Windows/macOS restrict or automatically disable `.crx` packages installed outside the Chrome Web Store. If you run into this restriction, use **Option 1 (`.zip` package)** instead.

### Option 3: Install from Source (Developers)

```bash
git clone https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome.git
```

Open `chrome://extensions/`, enable **Developer mode**, click **Load unpacked**, and select the cloned repository root directory.

## Usage

1. Open any webpage containing a QR code (or open the included offline test page `tests/test-page.html`).
2. Click the extension icon in the toolbar, or press `Alt + Shift + Q`.
3. Hold the left mouse button and drag a box around the QR code, then release to view the decoded result.
4. Use the result card to **Copy**, **Open Link** (for `http/https` URLs), **Copy Password** (for `WIFI:` QR codes), or **Scan Again**.

> **Notes**:
> - Chrome restricts extensions from running on internal browser pages (`chrome://`, Chrome Web Store, etc.). Clicking the icon on restricted pages displays a red `!` badge on the toolbar icon.
> - To scan QR codes on local `file://` pages (such as opening `tests/test-page.html` directly), open `chrome://extensions/`, click **Details** on this extension, and enable **Allow access to file URLs**.

## Project Structure

```text
QR-Region-Scanner-for-Chrome/
├── manifest.json          # Chrome Manifest V3 configuration
├── background.js          # MV3 Service Worker (script injection, captureVisibleTab, multi-pass decoding)
├── qr-decoder.js          # Image preprocessing & multi-pass QR decoder (UTF-8 / GB18030 support)
├── content.js             # Drag-to-select overlay & Shadow DOM floating result card
├── lib/
│   ├── jsQR.js            # jsQR v1.4.0 (Apache 2.0 offline QR decoding library)
│   └── jsQR.LICENSE       # jsQR Apache 2.0 license notice
├── icons/                 # Extension icons (16 / 32 / 48 / 128 px)
├── tests/
│   └── test-page.html     # Offline test page with diverse QR code samples
├── QRscaner.crx           # Packaged Chrome extension (.crx)
├── README.md              # Documentation (Chinese)
├── README_EN.md           # Documentation (English)
└── LICENSE                # Repository license
```
