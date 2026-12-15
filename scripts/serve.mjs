// Tiny static server for dist/ (local preview / LAN testing). Usage: node scripts/serve.mjs [port] [host]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const port = Number(process.argv[2] ?? 5175), host = process.argv[3] ?? '127.0.0.1';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.map': 'application/json' };
createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = normalize(join('dist', p));
  if (!file.startsWith('dist')) { res.writeHead(403).end(); return; }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', 'cache-control': p.endsWith('sw.js') || p.endsWith('.html') ? 'no-cache' : 'public, max-age=0', 'x-robots-tag': 'noindex' });
    res.end(body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, host, () => console.log(`Project 175 at http://${host}:${port}/`));
