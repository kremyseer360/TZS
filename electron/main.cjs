const { app, BrowserWindow, ipcMain, shell } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let mainWindow = null;
let staticServer = null;
let rawWorker = null;
let rawJobSeq = 1;
const rawPending = new Map();
let rawStdoutBuf = '';

// Ensure single instance on Windows
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function getDistRoot() {
  const localDist = path.join(__dirname, 'dist');
  if (fs.existsSync(localDist)) return localDist;
  return path.join(__dirname, '..', 'dist');
}

function startStaticServer() {
  return new Promise((resolve, reject) => {
    const distRoot = getDistRoot();
    const server = http.createServer((req, res) => {
      try {
        const cleanUrl = (req.url || '/').split('?')[0].split('#')[0];
        let relPath = decodeURIComponent(cleanUrl);
        if (relPath === '/' || relPath === '') relPath = '/index.html';

        const safePath = path.normalize(relPath).replace(/^(\.\.[\/\\])+/, '');
        let fullPath = path.join(distRoot, safePath);

        if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
          fullPath = path.join(distRoot, 'index.html');
        }

        const ext = path.extname(fullPath).toLowerCase();
        const mime = MIME_TYPES[ext] || 'application/octet-stream';
        const data = fs.readFileSync(fullPath);

        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=86400',
        });
        res.end(data);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
      }
    });

    server.once('error', () => {
      // Fallback to OS-assigned free port if 47890 is already in use
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        resolve({ server, port: addr.port });
      });
    });

    server.listen(47890, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });

    server.on('clientError', () => {});
  });
}

function buildPowerShellRawWorkerScript() {
  return `
$ErrorActionPreference = "Stop"
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class TzsRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFOW {
    [MarshalAs(UnmanagedType.LPWStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPWStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPWStr)] public string pDataType;
  }
  [DllImport("winspool.Drv", EntryPoint="OpenPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
  public static extern bool OpenPrinter(string src, out IntPtr hPrinter, IntPtr pd);
  [DllImport("winspool.Drv", SetLastError=true)]
  public static extern bool ClosePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", EntryPoint="StartDocPrinterW", SetLastError=true, CharSet=CharSet.Unicode)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOW di);
  [DllImport("winspool.Drv", SetLastError=true)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);
  [DllImport("winspool.Drv", SetLastError=true)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  public static string SendBytes(string printerName, byte[] data, string docName) {
    IntPtr hPrinter = IntPtr.Zero;
    DOCINFOW di = new DOCINFOW { pDocName = string.IsNullOrEmpty(docName) ? "TZS Print Job" : docName, pDataType = "RAW" };
    if (!OpenPrinter(printerName.Normalize(), out hPrinter, IntPtr.Zero)) {
      return "OpenPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ") for: " + printerName;
    }
    IntPtr pUnmanaged = IntPtr.Zero;
    try {
      if (!StartDocPrinter(hPrinter, 1, di)) return "StartDocPrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")";
      if (!StartPagePrinter(hPrinter)) return "StartPagePrinter failed";
      pUnmanaged = Marshal.AllocCoTaskMem(data.Length);
      Marshal.Copy(data, 0, pUnmanaged, data.Length);
      int written = 0;
      bool ok = WritePrinter(hPrinter, pUnmanaged, data.Length, out written);
      EndPagePrinter(hPrinter);
      EndDocPrinter(hPrinter);
      return ok ? "" : ("WritePrinter failed (Win32=" + Marshal.GetLastWin32Error() + ")");
    } finally {
      if (pUnmanaged != IntPtr.Zero) Marshal.FreeCoTaskMem(pUnmanaged);
      if (hPrinter != IntPtr.Zero) ClosePrinter(hPrinter);
    }
  }
}
"@
[Console]::Out.WriteLine('{"ready":true}')
[Console]::Out.Flush()
while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ([string]::IsNullOrWhiteSpace($line)) { continue }
  try {
    $req = $line | ConvertFrom-Json
    $bytes = [System.Convert]::FromBase64String($req.base64Data)
    $err = [TzsRawPrinter]::SendBytes($req.printerName, $bytes, $req.jobName)
    if ([string]::IsNullOrEmpty($err)) {
      $resp = @{ id = $req.id; ok = $true } | ConvertTo-Json -Compress
    } else {
      $resp = @{ id = $req.id; ok = $false; error = $err } | ConvertTo-Json -Compress
    }
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  } catch {
    $errMsg = $_.Exception.Message
    $resp = @{ id = 0; ok = $false; error = $errMsg } | ConvertTo-Json -Compress
    [Console]::Out.WriteLine($resp)
    [Console]::Out.Flush()
  }
}
`;
}

function ensureRawWorker() {
  if (process.platform !== 'win32') return null;
  if (rawWorker && !rawWorker.killed) return rawWorker;

  const ps = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', '-'], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  rawStdoutBuf = '';

  ps.stdout.on('data', (chunk) => {
    rawStdoutBuf += chunk.toString('utf8');
    let nl = rawStdoutBuf.indexOf('\n');
    while (nl !== -1) {
      const line = rawStdoutBuf.slice(0, nl).trim();
      rawStdoutBuf = rawStdoutBuf.slice(nl + 1);
      if (line.startsWith('{')) {
        try {
          const msg = JSON.parse(line);
          if (msg.id && rawPending.has(msg.id)) {
            const { resolve, timer } = rawPending.get(msg.id);
            clearTimeout(timer);
            rawPending.delete(msg.id);
            resolve({ ok: Boolean(msg.ok), error: msg.error });
          }
        } catch {
          // ignore non-json output
        }
      }
      nl = rawStdoutBuf.indexOf('\n');
    }
  });

  ps.on('exit', () => {
    rawWorker = null;
    for (const [id, entry] of rawPending.entries()) {
      clearTimeout(entry.timer);
      entry.resolve({ ok: false, error: 'Spooler worker exited' });
      rawPending.delete(id);
    }
  });

  ps.stdin.write(buildPowerShellRawWorkerScript() + '\n');
  rawWorker = ps;
  return rawWorker;
}

function printRawWindows({ printerName, base64Data, jobName }) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, error: 'الطباعة المباشرة RAW مدعومة على ويندوز فقط.' });
  }
  const worker = ensureRawWorker();
  if (!worker || !worker.stdin.writable) {
    return Promise.resolve({ ok: false, error: 'تعذر تشغيل خدمة الطباعة المباشرة على ويندوز.' });
  }
  const id = rawJobSeq++;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (rawPending.has(id)) {
        rawPending.delete(id);
        resolve({ ok: false, error: 'انتهت مهلة إرسال أمر الطباعة.' });
      }
    }, 10000);
    rawPending.set(id, { resolve, timer });
    const payload = JSON.stringify({ id, printerName, base64Data, jobName });
    worker.stdin.write(payload + '\n');
  });
}

async function printSilentHtmlWindow({ printerName, html, mode, wMm = 40, hMm = 25 }) {
  const isSticker = mode === 'sticker';
  const pageSizeCss = isSticker ? `${wMm}mm ${hMm}mm` : '80mm auto';
  const containerCss = isSticker
    ? `width: ${wMm}mm; margin: 0; padding: 0;`
    : `width: 66mm; margin: 0 auto; padding: 0 3.5mm 3mm 1.5mm;`;

  const fullDoc = `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: ${pageSizeCss}; margin: 0 !important; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #ffffff !important;
    color: #000000 !important;
    font-family: 'Cairo', 'Segoe UI', Tahoma, Arial, sans-serif;
    font-weight: 800;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .print-wrap { ${containerCss} box-sizing: border-box; direction: rtl; overflow-x: hidden; }
  .thermal-logo-crisp { image-rendering: pixelated; image-rendering: crisp-edges; }
  .cut-line { border-top: 1.5px dashed #000; margin: 10px 0 8px 0; padding-top: 4px; text-align: center; font-size: 10px; font-weight: 800; }
  .sticker-page {
    page-break-after: always;
    break-after: page;
    page-break-inside: avoid;
    break-inside: avoid;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    text-align: center;
    margin: 0;
  }
  .sticker-page:last-child { page-break-after: auto; break-after: auto; }
</style>
</head>
<body><div class="print-wrap">${html}</div></body>
</html>`;

  const printWin = new BrowserWindow({
    show: false,
    width: isSticker ? 280 : 380,
    height: isSticker ? 220 : 800,
    webPreferences: {
      sandbox: false,
      contextIsolation: true,
    },
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(fullDoc)}`);
    const measuredHeightPx = await printWin.webContents.executeJavaScript(`
      (async () => {
        if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch {} }
        const imgs = Array.from(document.querySelectorAll('img'));
        await Promise.all(imgs.map((img) => {
          if (img.complete && img.naturalWidth > 0) return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
          return new Promise((r) => { img.onload = r; img.onerror = r; });
        }));
        return Math.ceil(document.body.scrollHeight || 400);
      })()
    `);

    const pageSize = isSticker
      ? {
          width: Math.max(20000, Math.round(wMm * 1000)),
          height: Math.max(15000, Math.round(hMm * 1000)),
        }
      : {
          width: 78000,
          height: Math.max(85000, Math.min(2000000, Math.ceil(Number(measuredHeightPx || 400) * 264.58) + 8000)),
        };

    return await new Promise((resolve) => {
      printWin.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: printerName,
          margins: { marginType: 'none' },
          pageSize,
        },
        (success, failureReason) => {
          if (!printWin.isDestroyed()) printWin.close();
          resolve(success ? { ok: true } : { ok: false, error: failureReason || 'Print failed' });
        }
      );
    });
  } catch (err) {
    if (!printWin.isDestroyed()) printWin.close();
    return { ok: false, error: err instanceof Error ? err.message : 'Silent print error' };
  }
}

async function createMainWindow() {
  const { server, port } = await startStaticServer();
  staticServer = server;

  const iconPath = path.join(__dirname, 'icon.ico');
  mainWindow = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 1024,
    minHeight: 700,
    title: 'تك زون ستور | نظام الإدارة ونقاط البيع TZS',
    backgroundColor: '#0B1026',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.maximize();

  // Keep Firebase Google Auth popup working inside Electron while opening external URLs in default browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.includes('accounts.google.com') ||
      url.includes('firebaseapp.com') ||
      url.startsWith('http://localhost:') ||
      url.startsWith('about:blank')
    ) {
      return { action: 'allow' };
    }
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(`http://localhost:${port}/`);
  ensureRawWorker();
}

ipcMain.handle('tzs:get-printers', async () => {
  if (!mainWindow) return [];
  const printers = await mainWindow.webContents.getPrintersAsync();
  return printers.map((p) => p.name);
});

ipcMain.handle('tzs:print-raw', async (_event, params) => {
  return printRawWindows(params);
});

ipcMain.handle('tzs:print-silent-html', async (_event, params) => {
  return printSilentHtmlWindow(params);
});

app.whenReady().then(() => {
  void createMainWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (rawWorker && !rawWorker.killed) {
    rawWorker.kill();
  }
  if (staticServer) {
    staticServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
