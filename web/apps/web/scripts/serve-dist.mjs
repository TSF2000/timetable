#!/usr/bin/env node
/**
 * 生产构建产物静态服务器。
 *
 * - 托管 apps/web/dist，默认监听 4173（开发服务器 5173 不受影响）
 * - 对 JS/CSS/HTML/字体等文本资源做 brotli（优先）或 gzip 压缩
 * - SPA fallback：刷新任意前端路由都返回 index.html
 * - /api 反向代理到本机 API，保留原始 Host，保证 Cookie 与 Origin 校验正常
 * - 不校验 Host，natapp 免费版域名变化无需改配置
 */
import { createServer, request as httpRequest } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { brotliCompress, constants as zlibConstants, gzip } from 'node:zlib';
import { promisify } from 'node:util';

const brotli = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const DIST_DIR = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', 'dist');
const PORT = Number(process.env.WEB_PORT || 4173);
const API_TARGET = new URL(process.env.API_TARGET || 'http://localhost:3000');
const API_HOST = API_TARGET.hostname;
const API_PORT = Number(API_TARGET.port || 80);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

// 只压缩文本类与字体资源；图片等已压缩格式跳过
const COMPRESSIBLE_EXT = new Set([
  '.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg', '.txt', '.xml', '.map',
  '.woff', '.woff2', '.ttf', '.otf',
]);

/** @type {Map<string, Buffer>} 压缩结果缓存，key 含文件 mtime/size */
const compressCache = new Map();

function pickEncoding(req) {
  const header = String(req.headers['accept-encoding'] || '');
  if (/\bbr\b/.test(header)) return 'br';
  if (/\bgzip\b/.test(header)) return 'gzip';
  return null;
}

async function getBody(filePath, encoding) {
  const info = await stat(filePath);
  const key = `${filePath}:${info.mtimeMs}:${info.size}:${encoding || 'id'}`;
  const cached = compressCache.get(key);
  if (cached) return cached;

  const raw = await readFile(filePath);
  let body = raw;
  if (encoding === 'br') {
    body = await brotli(raw, {
      params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 },
    });
  } else if (encoding === 'gzip') {
    body = await gzipAsync(raw, { level: 6 });
  }
  compressCache.set(key, body);
  return body;
}

async function sendFile(req, res, filePath, statusCode = 200) {
  const ext = extname(filePath).toLowerCase();
  const type = MIME_TYPES[ext] || 'application/octet-stream';
  const encoding = COMPRESSIBLE_EXT.has(ext) ? pickEncoding(req) : null;

  let body;
  try {
    body = await getBody(filePath, encoding);
  } catch (error) {
    if (error && error.code === 'ENOENT') return sendNotFound(res);
    throw error;
  }

  const headers = {
    'Content-Type': type,
    'Content-Length': body.length,
    Vary: 'Accept-Encoding',
    // 带 hash 的资源可长期缓存；HTML 每次回源，避免发版后引用已删除的旧 chunk
    'Cache-Control': filePath.includes(`${sep}assets${sep}`)
      ? 'public, max-age=31536000, immutable'
      : ext === '.html'
        ? 'no-store, must-revalidate'
        : 'no-cache',
  };
  if (encoding) headers['Content-Encoding'] = encoding;

  res.writeHead(statusCode, headers);
  if (req.method === 'HEAD') res.end();
  else res.end(body);
}

function sendNotFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

async function tryStatic(req, res, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative.endsWith('/')) relative += 'index.html';

  const filePath = resolve(DIST_DIR, `.${relative}`);
  if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  let info = null;
  try {
    info = await stat(filePath);
  } catch {}

  if (info && info.isFile()) return sendFile(req, res, filePath);

  if (info && info.isDirectory()) return sendFile(req, res, resolve(filePath, 'index.html'));

  // 带扩展名的静态资源缺失时返回 404；无扩展名的前端路由回退到 index.html
  if (extname(relative)) return sendNotFound(res);
  return sendFile(req, res, resolve(DIST_DIR, 'index.html'));
}

function proxyApi(req, res) {
  const headers = { ...req.headers };
  // 保留原始 Host：API 的 CSRF 校验会比较 Origin 与 Host，natapp 域名下才能通过
  if (req.headers.host) headers.host = req.headers.host;
  headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || 'http';
  headers['x-forwarded-host'] = req.headers.host || '';
  const remote = req.socket.remoteAddress;
  if (remote) {
    headers['x-forwarded-for'] = req.headers['x-forwarded-for']
      ? `${req.headers['x-forwarded-for']}, ${remote}`
      : remote;
  }

  const upstream = httpRequest(
    {
      hostname: API_HOST,
      port: API_PORT,
      method: req.method,
      path: req.url,
      headers,
    },
    (upRes) => {
      res.writeHead(upRes.statusCode || 502, upRes.headers);
      upRes.pipe(res);
    },
  );

  upstream.on('error', (error) => {
    if (res.headersSent) {
      res.destroy(error);
      return;
    }
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: { code: 'BAD_GATEWAY', message: 'API 服务不可用' } }));
  });

  req.pipe(upstream);
}

const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname === '/api' || pathname.startsWith('/api/')) return proxyApi(req, res);

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    await tryStatic(req, res, pathname);
  } catch (error) {
    console.error('[serve-dist]', error);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[serve-dist] dist: ${DIST_DIR}`);
  console.log(`[serve-dist] web:  http://localhost:${PORT}`);
  console.log(`[serve-dist] api:  ${API_TARGET.origin} (/api 反向代理)`);
});
