// Constrói uma proposta do site da Limas'Crafts em _site/ (ou noutra pasta).
//   node src/build.mjs --variante=a --base= --base-img= --site=http://127.0.0.1:8981 --propostas='{"a":"",…}' --saida=_site
// A proposta A leva também os ficheiros partilhados (assets/); a B e a C usam-nos da A (--base-img).
import { mkdirSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CFG } from './util.mjs';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)=?(.*)$/);
  return m ? [m[1], m[2]] : [a, ''];
}));
CFG.variante = args.variante || 'a';
CFG.base = (args.base || '').replace(/\/$/, '');
CFG.baseImg = (args['base-img'] ?? CFG.base).replace(/\/$/, '');
CFG.site = (args.site || CFG.site).replace(/\/$/, '');
CFG.propostas = args.propostas ? JSON.parse(args.propostas) : null;
CFG.previa = args.final !== 'sim';
CFG.versao = args.versao || String(Date.now()).slice(-6);
const saida = join(raiz, args.saida || '_site');

const { variante } = await import(`./${CFG.variante}.mjs`);
const { documento } = await import('./layout.mjs');
const { listaDePaginas, pecasJson } = await import('./paginas.mjs');

if (CFG.variante === 'a') {
  if (existsSync(saida)) rmSync(saida, { recursive: true, force: true });
  mkdirSync(saida, { recursive: true });
  cpSync(join(raiz, 'assets'), join(saida, 'assets'), { recursive: true, filter: (f) => !f.endsWith('.DS_Store') });
  writeFileSync(join(saida, '.nojekyll'), '');
  writeFileSync(join(saida, 'robots.txt'), CFG.previa ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
}

let n = 0;
for (const pg of listaDePaginas(variante)) {
  const html = documento(variante, pg);
  const ficheiro = pg.caminho.endsWith('.html') ? join(saida, pg.caminho) : join(saida, pg.caminho, 'index.html');
  mkdirSync(dirname(ficheiro), { recursive: true });
  writeFileSync(ficheiro, html);
  n += 1;
}
mkdirSync(saida, { recursive: true });
writeFileSync(join(saida, 'pecas.json'), JSON.stringify(pecasJson()));
console.log(`proposta ${CFG.variante.toUpperCase()} «${variante.nome}»: ${n} páginas em ${saida.replace(raiz + '/', '')}`);
