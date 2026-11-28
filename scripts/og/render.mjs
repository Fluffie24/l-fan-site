import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKSPACE = path.resolve(SCRIPT_DIR, '..', '..');
const FFMPEG_PATH = process.env.FFMPEG_PATH || 'ffmpeg';

function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHROME_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not find Edge or Chrome. Set EDGE_PATH or CHROME_PATH.');
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
};

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 24 || buf.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error(`Invalid PNG file: ${filePath}`);
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

function readJpegDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      return {
        height: buf.readUInt16BE(i + 5),
        width: buf.readUInt16BE(i + 7),
      };
    }
    i += 2 + len;
  }
  throw new Error(`Could not parse JPEG dimensions: ${filePath}`);
}

function runAsync(cmd, args, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Timed out after ${timeoutMs}ms: ${stderr || stdout}`));
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ status: code, stdout, stderr });
    });
  });
}

const browserPath = findBrowser();
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lsfansite-og-'));

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];

  if (reqPath === '/__og_main.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(path.join(SCRIPT_DIR, 'og-main.html')).pipe(res);
    return;
  }

  if (reqPath === '/__og_game.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    fs.createReadStream(path.join(SCRIPT_DIR, 'og-game.html')).pipe(res);
    return;
  }

  if (reqPath.startsWith('/assets/')) {
    const safeRel = path.normalize(reqPath.slice(1)).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(WORKSPACE, safeRel);
    if (fullPath.startsWith(path.join(WORKSPACE, 'assets')) && fs.existsSync(fullPath)) {
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
      return;
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const baseUrl = `http://127.0.0.1:${port}`;

const jobs = [
  {
    name: 'main',
    url: `${baseUrl}/__og_main.html`,
    png: path.join(tempDir, 'og-main-raw.png'),
    jpg: path.join(WORKSPACE, 'assets', 'og.jpg'),
  },
  {
    name: 'game',
    url: `${baseUrl}/__og_game.html`,
    png: path.join(tempDir, 'og-game-raw.png'),
    jpg: path.join(WORKSPACE, 'assets', 'og-watadoridash.jpg'),
  },
];

try {
  for (const job of jobs) {
    const userDataDir = path.join(tempDir, `profile-${job.name}`);
    fs.mkdirSync(userDataDir, { recursive: true });

    const browserRes = await runAsync(
      browserPath,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-extensions',
        '--no-first-run',
        '--hide-scrollbars',
        '--window-size=1200,720',
        '--force-device-scale-factor=2',
        `--user-data-dir=${userDataDir}`,
        `--screenshot=${job.png}`,
        job.url,
      ],
      30000
    );

    if (browserRes.status !== 0 || !fs.existsSync(job.png)) {
      throw new Error(`Browser capture failed for ${job.name}: ${browserRes.stderr || browserRes.stdout}`);
    }

    const pngDim = readPngDimensions(job.png);
    console.log(`[${job.name}] Raw PNG: ${pngDim.width}x${pngDim.height}`);
    if (pngDim.width < 2400 || pngDim.height < 1260) {
      throw new Error(`Captured PNG too small (${pngDim.width}x${pngDim.height}), expected >= 2400x1260`);
    }

    const ffRes = spawnSync(
      FFMPEG_PATH,
      [
        '-y',
        '-i',
        job.png,
        '-vf',
        'crop=2400:1260:0:0,scale=1200:630:flags=lanczos',
        '-q:v',
        '2',
        '-pix_fmt',
        'yuvj420p',
        job.jpg,
      ],
      { encoding: 'utf8', timeout: 20000 }
    );

    if (ffRes.status !== 0 || !fs.existsSync(job.jpg)) {
      throw new Error(`ffmpeg failed for ${job.name}: ${ffRes.stderr || ffRes.stdout}`);
    }

    const jpgDim = readJpegDimensions(job.jpg);
    const kb = (fs.statSync(job.jpg).size / 1024).toFixed(1);
    console.log(`[${job.name}] Output JPEG: ${job.jpg} | ${jpgDim.width}x${jpgDim.height} | ${kb} KB`);
  }
} finally {
  server.close();
  fs.rmSync(tempDir, { recursive: true, force: true });
}
