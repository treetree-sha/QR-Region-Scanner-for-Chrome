# 框选扫码 - QR Region Scanner（Chrome 扩展程序）

简体中文 | [English](./README_EN.md)

一款基于 Chrome Manifest V3 开发的轻量级二维码识别插件：点击工具栏图标后，在当前网页中用鼠标拖拽框选任意区域，即可完全本地离线识别区域内的二维码内容。

## 功能特性

- **一键框选识别**：点击插件图标（或按快捷键 `Alt + Shift + Q`）即可在当前页面拖拽框选，按 `ESC` 或鼠标右键随时取消。
- **高识别率多阶段解码**：
  - 结合 `jsQR` 与 Chrome 原生 `BarcodeDetector`，自动补齐空白静区（Quiet Zone），即使紧贴二维码边缘框选也能识别。
  - 支持反色二维码（深色背景白色码）、超小尺寸二维码、低对比度/彩色二维码与高分屏缩放页面（自动适配 DPI 与滚动条）。
  - 完美支持中文 **UTF-8** 与 **GBK / GB18030** 编码，解决普通 JS 解码器扫描 GBK 中文二维码乱码或空白的问题。
- **智能结果展示**：
  - 独立 Shadow DOM 悬浮结果卡片（可拖动标题栏），不受网页原样式干扰。
  - 自动识别 `http/https` 网址（提供一键安全打开新标签页）、`WIFI:` 配置（自动解析网络名、加密方式与密码并提供一键复制密码）及普通文本。
  - 一键复制内容与「再次框选」快捷操作。
- **隐私安全**：仅申请最小权限（`activeTab`、`scripting`），所有截屏与二维码解析均在浏览器本地完成，不向任何外部服务器上传数据。

## 下载与安装（Chrome 浏览器）

请前往 [**GitHub Releases（最新版本）**](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest) 下载发布包：

- **ZIP 发布包（推荐）**：[`QR-Region-Scanner-v1.0.0.zip`](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/download/v1.0.0/QR-Region-Scanner-v1.0.0.zip)
- **CRX 安装包**：[`QR-Region-Scanner-v1.0.0.crx`](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/download/v1.0.0/QR-Region-Scanner-v1.0.0.crx)

### 方式一：通过 `.zip` 发布包安装（推荐，全版本 Chrome 稳定可用）

1. 从 [Releases 页面](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest) 下载 `QR-Region-Scanner-v1.0.0.zip` 并解压到本地文件夹。
2. 打开 Chrome 浏览器，在地址栏输入 `chrome://extensions/` 并回车。
3. 打开右上角的 **开发者模式（Developer mode）** 开关。
4. 点击左上角的 **加载已解压的扩展程序（Load unpacked）**，选择解压后的 `QR-Region-Scanner-v1.0.0` 目录。
5. 建议点击地址栏右侧的「扩展程序（拼图图标）」，将 **框选扫码 - QR Region Scanner** 固定（Pin）到工具栏，方便随时点击。

### 方式二：通过 `.crx` 文件安装（快捷）

1. 从 [Releases 页面](https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome/releases/latest) 下载 `QR-Region-Scanner-v1.0.0.crx`（也可使用仓库根目录中的 [`QRscaner.crx`](./QRscaner.crx)）。
2. 打开 Chrome 浏览器，在地址栏输入 `chrome://extensions/` 并回车。
3. 打开右上角的 **开发者模式（Developer mode）** 开关。
4. 将 `.crx` 文件直接**拖拽**到扩展程序管理页面中，在弹出的确认窗口里点击 **添加扩展程序（Add extension）**。
5. 将插件固定（Pin）到工具栏即可使用。

> **提示**：部分 Windows / macOS 正式版 Chrome 可能会拦截或重启后停用非 Chrome 应用商店来源的 `.crx` 安装包（如提示「无法从该网站添加应用、扩展程序和用户脚本」或「程序包无效」）。如遇到此限制，请优先使用 **方式一（`.zip` 发布包）** 安装。

### 方式三：从源码安装（开发者）

```bash
git clone https://github.com/treetree-sha/QR-Region-Scanner-for-Chrome.git
```

然后在 `chrome://extensions/` 开启 **开发者模式**，点击 **加载已解压的扩展程序** 并选择克隆后的项目根目录即可。

## 使用方法

1. 打开任意包含二维码的网页（也可打开项目内置测试页 `tests/test-page.html` 体验）。
2. 点击工具栏中的插件图标，或使用快捷键 `Alt + Shift + Q`。
3. 按住鼠标左键拖拽框选二维码区域，松开鼠标即可弹出识别结果卡片。
4. 在结果卡片中可点击 **复制内容**、**打开链接**（识别为网址时）、**复制密码**（识别为 Wi-Fi 时）或 **再次框选**。

> **注意事项**：
> - Chrome 安全策略禁止插件向浏览器内置页面（如 `chrome://`、扩展商店页）注入脚本，在这些页面点击插件图标会显示红色 `!` 提示。
> - 如果需要在本地 `file://` 网页（例如直接双击打开 `tests/test-page.html`）中使用本插件，请先在 `chrome://extensions/` 中点击本插件的 **详情**，开启 **允许访问文件网址（Allow access to file URLs）**。

## 目录结构

```text
QR-Region-Scanner-for-Chrome/
├── manifest.json          # Chrome Manifest V3 配置文件
├── background.js          # 后台 Service Worker（注入脚本、截取可视页、调度多阶段解码）
├── qr-decoder.js          # 图像预处理与多阶段二维码解码模块（含 UTF-8/GB18030 编码处理）
├── content.js             # 页面框选遮罩与 Shadow DOM 识别结果卡片
├── lib/
│   ├── jsQR.js            # jsQR v1.4.0（Apache 2.0 开源离线解码库）
│   └── jsQR.LICENSE       # jsQR 开源许可证
├── icons/                 # 扩展图标（16 / 32 / 48 / 128 px）
├── tests/
│   └── test-page.html     # 离线测试页（包含多种常见与高难度二维码样例）
├── QRscaner.crx           # 已打包的 Chrome 扩展安装包
├── README.md              # 中文说明文档
├── README_EN.md           # 英文说明文档
└── LICENSE                # 开源协议
```
