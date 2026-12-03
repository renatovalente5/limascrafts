// Servidor local da pré-visualização (o site em _site/, nas duas línguas): node scripts/servir.mjs [porta] [pasta]
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const porta = Number(process.argv[2] || 8981);
const raiz = process.argv[3] || join(fileURLToPath(new URL('..', import.meta.url)), '_site');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml' };
createServer(async (req, res) => {
  try {
    const caminho = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let f = join(raiz, caminho);
    let s = await stat(f).catch(() => null);
    if (s?.isDirectory()) { f = join(f, 'index.html'); s = await stat(f).catch(() => null); }
    if (!s) { res.writeHead(404, { 'Content-Type': TIPOS['.html'] }); res.end(await readFile(join(raiz, '404.html')).catch(() => 'não existe')); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(await readFile(f));
  } catch (e) { res.writeHead(500); res.end(String(e)); }
}).listen(porta, '127.0.0.1', () => console.log(`http://127.0.0.1:${porta}/ (${raiz})`));
