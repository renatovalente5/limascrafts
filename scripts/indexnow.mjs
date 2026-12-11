// Avisa o IndexNow (o Bing e a rede dele: Yandex, Seznam, Naver) das páginas do sitemap que está no ar.
// Corre-se À MÃO, depois de o GitHub publicar (o dia em que o site abriu ao Google, e depois de mudanças grandes):
//
//     node scripts/indexnow.mjs
//
// Não faz nada se o site no ar ainda tiver noindex na página inicial ou se a chave não estiver publicada.
// A resposta 200 ou 202 quer dizer «aceite». O Google não usa o IndexNow: para ele, o sitemap no Search Console.
// (Não é um passo do publicar.yml: o ensaio do painel corre os passos do CI, e não pode avisar ninguém.)
import { INDEXNOW } from '../src/seo.mjs';

const SITE = 'https://limascrafts.pt';
const ler = async (caminho) => {
  const r = await fetch(`${SITE}${caminho}${caminho.includes('?') ? '&' : '?'}_=${Date.now()}`, { headers: { 'user-agent': 'limascrafts-indexnow' } });
  if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
  return r.text();
};
const inicio = await ler('/');
if (/<meta name="robots" content="noindex/.test(inicio)) throw new Error('o site no ar ainda tem noindex: o aviso fica para quando abrir ao Google');
if ((await ler(`/${INDEXNOW}.txt`)).trim() !== INDEXNOW) throw new Error('a chave do IndexNow não está no ar');
const urls = [...(await ler('/sitemap.xml')).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (!urls.length) throw new Error('o sitemap no ar está vazio');
const r = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: new URL(SITE).host, key: INDEXNOW, keyLocation: `${SITE}/${INDEXNOW}.txt`, urlList: urls }),
});
console.log(`IndexNow: ${r.status} ${r.statusText} — ${urls.length} páginas`);
if (![200, 202].includes(r.status)) process.exitCode = 1;
