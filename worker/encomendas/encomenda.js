/* A ENCOMENDA: a forma, os ids, a chave, os estados e a vista pública.
 *
 * A VERDADE DE CADA ENCOMENDA ESTÁ NO OBJETO DURÁVEL DELA (objecto.js): lê-se sempre a de agora, e cada escrita
 * confere a versão. O KV (ORDERS) guarda uma cópia, com os metadados da lista da 2.ª entrega.
 *
 * Chaves do namespace ORDERS (só este Worker escreve):
 *   order:<id>       a cópia da encomenda, com os metadados da lista, 400 dias (cada escrita renova)
 *   evt:<evt_…>      → 1, 30 dias (um webhook repetido não repete emails; é do stripe.js)
 */

import { pedirAoObjecto } from './objecto.js';

export const TTL_ENCOMENDA = 400 * 86400;
export const TTL_EVENTO = 30 * 86400;

/* Sem 0/O/1/I: os ids dizem-se por mensagem e escrevem-se à mão. */
export const ALFABETO = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const RE_ID = /^LC-\d{8}-[A-Z0-9]{6}$/;
/* A chave tem 20 letras do mesmo alfabeto (novaChave). */
export const RE_CHAVE = new RegExp(`^[${ALFABETO}]{20}$`);

/* 256 = 8 × 32: o resto por 32 não favorece nenhuma letra. */
function aleatorio(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(b, (x) => ALFABETO[x % ALFABETO.length]).join('');
}
/* LC-AAAAMMDD-XXXXXX: a data (de Lisboa) à frente faz os ids ordenarem por dia. */
export const novoId = (hoje) => `LC-${String(hoje).replace(/-/g, '')}-${aleatorio(6)}`;
export const novaChave = () => aleatorio(20);

/* Comparação em tempo constante: a chave de uma encomenda não se adivinha letra a letra pelo tempo de resposta. */
export function iguais(a, b) {
  const x = String(a ?? ''), y = String(b ?? '');
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

const agoraISO = () => new Date().toISOString();

/* ---------------------------------------------------------------- estados */

export const ESTADOS = Object.freeze(['pendente', 'paga', 'pronta', 'enviada', 'entregue', 'anulada', 'reembolsada', 'falhou', 'expirou']);

/* As transições que o painel pode pedir. As da Stripe são do webhook. Os finais (entregue, anulada, reembolsada) não
   mudam mais. */
export const TRANSICOES_PAINEL = Object.freeze({
  pendente: ['paga', 'anulada'],
  paga: ['pronta', 'enviada', 'entregue', 'anulada'],
  pronta: ['entregue', 'anulada'],
  enviada: ['anulada'],
  falhou: ['paga', 'anulada'],
  expirou: ['paga', 'anulada'],
  entregue: [],
  anulada: [],
  reembolsada: [],
});

/* «pronta» e «entregue» são da recolha no ateliê; «enviada» é do envio. */
const SO_ATELIER = ['pronta', 'entregue'];
const SO_ENVIO = ['enviada'];
const noAtelier = (enc) => enc.entrega === 'atelier';
const porEnvio = (enc) => enc.entrega === 'envio';

/* A razão de uma transição do painel não se poder fazer, ou null quando pode. As frases são para a loja. */
export function razaoParaNao(enc, novo) {
  if (!ESTADOS.includes(novo)) return 'Esse estado não existe.';
  if (SO_ATELIER.includes(novo) && !noAtelier(enc)) {
    return novo === 'pronta'
      ? 'Só uma encomenda para recolher no ateliê fica «pronta»; uma que segue por envio marca-se «enviada».'
      : 'Só uma encomenda para recolher no ateliê se marca «entregue».';
  }
  if (SO_ENVIO.includes(novo) && !porEnvio(enc)) return 'Só uma encomenda que segue por envio se marca «enviada»: marca-a «pronta» e, depois, «entregue».';
  if (enc.estado === novo) return `A encomenda já está «${novo}».`;
  // Só as transições que fazem sentido para ESTA entrega: a mensagem lista-as.
  const permitidas = (TRANSICOES_PAINEL[enc.estado] || []).filter((e) => (SO_ATELIER.includes(e) ? noAtelier(enc) : SO_ENVIO.includes(e) ? porEnvio(enc) : true));
  if (!permitidas.includes(novo)) {
    return permitidas.length
      ? `De «${enc.estado}» só se passa a ${permitidas.map((e) => `«${e}»`).join(', ')}.`
      : `Uma encomenda «${enc.estado}» não muda mais de estado.`;
  }
  return null;
}

/* Muda o estado e acrescenta a linha ao histórico (`por`: site, stripe, ou quem marcou no painel; `nota` opcional). */
export function mudarEstado(enc, estado, { por, nota = '', em = agoraISO() } = {}) {
  enc.estado = estado;
  const linha = { em, estado, por: por || 'painel' };
  if (nota) linha.nota = nota;
  enc.historico = [...(enc.historico || []), linha];
  enc.actualizada_em = em;
  return enc;
}

/* Uma linha no histórico sem mudar o estado (um reembolso parcial, um pagamento que chega a uma encomenda já
   anulada): é informação, não um estado. */
export function anotarHistorico(enc, { por, nota, em = agoraISO() }) {
  enc.historico = [...(enc.historico || []), { em, estado: enc.estado, por, nota }];
  return enc;
}

/* Foi paga alguma vez (passou por «paga»)? Um pagamento atrasado que chega a uma encomenda já anulada não a põe paga,
   e o dinheiro volta. */
export const foiPaga = (enc) => Boolean(enc) && (Array.isArray(enc.historico) ? enc.historico : []).some((h) => h && h.estado === 'paga');

/* ---------------------------------------------------------------- a encomenda */

/* A encomenda nova. `pedido` vem de validar.js (validarPedido), `pecas` do lerStock (preços em euros) e `contas` do
   contasDoPedido (cêntimos). Os valores vão em cêntimos; o nome de cada linha vai na língua da encomenda. */
export function criarEncomenda({ id, chave, pedido, pecas, contas, em = agoraISO() }) {
  const { lingua, entrega, zona, pagamento, cliente, notas } = pedido;
  return {
    v: 1,
    id,
    chave,
    estado: 'pendente',
    lingua,
    entrega,
    zona,
    pais: cliente.pais,
    pagamento,
    cliente,
    notas,
    linhas: pedido.linhas.map((l) => {
      const p = pecas.pecas[l.id];
      return {
        id: l.id,
        nome: (lingua === 'en' && p.nome_en) || p.nome,
        qtd: l.qtd,
        preco: Math.round(p.preco * 100),
        peso: p.peso,
        opcao: l.opcao,
      };
    }),
    subtotal: contas.subtotal,
    portes: contas.portes,
    total: contas.total,
    criada: em,
    historico: [{ em, estado: 'pendente', por: 'site' }],
    avisos: {},
    stripe: {},
    verificacao: null,
  };
}

/* ---------------------------------------------------------------- guardar (o objeto e o KV) */

export const chaveKV = (id) => `order:${id}`;

/* A encomenda como está AGORA: a do objeto dela (objecto.js); sem ele, a cópia do KV. Traz `versao`, que a escrita
   seguinte devolve. */
export async function lerEncomenda(env, id) {
  const { enc } = await pedirAoObjecto(env, 'ENCOMENDA', id, { op: 'ler' });
  if (enc) return enc;
  const bruto = await env.ORDERS.get(chaveKV(id));
  return bruto ? JSON.parse(bruto) : null;
}

/* Os metadados da chave, para a lista da 2.ª entrega SEM ler cada encomenda. A Cloudflare aceita 1 024 BYTES de
   metadados — bytes de UTF-8, e não o .length (um «ã» são 2 bytes, um emoji 4): mede-se com o TextEncoder, corta-se o
   que for preciso e diz-se quantas linhas ficaram de fora. Cada linha é [nome, qtd, peça]: é pela peça que a lista do
   painel mostra a fotografia (há várias com o mesmo nome). As de antes de 25 dez 2026 são só [nome, qtd]. */
export const MAX_METADADOS = 1000;
const bytesDe = (o) => new TextEncoder().encode(JSON.stringify(o)).length;
const cortar = (s, n) => String(s ?? '').slice(0, n);

/* O último reembolso falhou, e depois dele não se pediu outro no painel: a lista não pode dizer que o dinheiro voltou.
   É a regra da ficha (o reembolsoFalhado do painel, encomendas-regras.js). */
function reembolsoFalhou(enc) {
  const s = enc.stripe || {};
  const falhado = (s.reembolsos_falhados || []).at(-1);
  if (!falhado) return false;
  const r = s.reembolso;
  return !(r && r.id !== falhado.id && r.estado !== 'failed' && Date.parse(r.pedido_em) > Date.parse(falhado.em));
}

export function metadadosDe(enc) {
  const c = enc.cliente || {};
  const base = {
    estado: enc.estado,
    entrega: enc.entrega,
    pagamento: enc.pagamento,
    total: enc.total,
    criada: enc.criada,
    actualizada_em: enc.actualizada_em,
    nome: cortar(c.nome, 60),
    telefone: cortar(c.telefone, 20),
    email: cortar(c.email, 80),
    ...(reembolsoFalhou(enc) ? { reembolso_falhou: true } : {}),
  };
  const todas = (enc.linhas || []).map((l) => [cortar(l.nome, 50), l.qtd, l.id]);
  let m = { ...base, linhas: todas };
  for (let n = todas.length - 1; n >= 0 && bytesDe(m) > MAX_METADADOS; n--) {
    m = { ...base, linhas: todas.slice(0, n), mais: todas.length - n };
  }
  return m;
}

/* Outra escrita passou entre a leitura e esta escrita: volta-se a ler e a fazer (alterarEncomenda). */
export class Conflito extends Error {
  constructor(id) { super(`a encomenda ${id} mudou entretanto`); this.name = 'Conflito'; }
}

/* Grava a encomenda SE ninguém a mudou desde que se leu (a `versao` que trouxe; uma nova vai com 0). O objeto copia-a
   para o KV. Lança Conflito quando outra escrita passou primeiro. */
export async function gravarEncomenda(env, enc, { em = agoraISO() } = {}) {
  enc.actualizada_em = em;
  const r = await pedirAoObjecto(env, 'ENCOMENDA', enc.id, { op: 'gravar', enc, versao: Number(enc.versao) || 0 });
  if (r.conflito) throw new Conflito(enc.id);
  enc.versao = r.enc.versao;
  return enc;
}

/* LER, MUDAR E GRAVAR SEM PERDER A ESCRITA DE OUTRO: `fn(enc)` muda a encomenda (a de agora) e devolve o que quiser;
   com `{ parar: true }` não se grava nada. Se outra escrita passou entretanto, lê-se outra vez e repete-se o `fn` (até
   6 vezes). → { enc, ...o que o fn devolveu }; { enc: null } se a encomenda não existe. O `fn` pode repetir-se: não
   deve mandar emails nem mudar nada fora dela. */
export async function alterarEncomenda(env, id, fn, { em } = {}) {
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const enc = await lerEncomenda(env, id);
    if (!enc) return { enc: null };
    const r = (await fn(enc)) || {};
    if (r.parar) return { ...r, enc };
    try {
      await gravarEncomenda(env, enc, { em: em || agoraISO() });
      return { ...r, enc };
    } catch (e) {
      if (!(e instanceof Conflito)) throw e;
    }
  }
  throw new Error(`a encomenda ${id} não se gravou: escritas ao mesmo tempo de mais`);
}

/* Um id que ainda não existe (uma colisão em 32^6 por dia é improvável, mas uma leitura custa pouco; a escrita nova
   também confere: versão 0). */
export async function idLivre(env, hoje) {
  for (let i = 0; i < 5; i++) {
    const id = novoId(hoje);
    if (!(await lerEncomenda(env, id))) return id;
  }
  throw new Error('não se arranjou um id livre');
}

/* ---------------------------------------------------------------- vista pública */

/* O que a página da encomenda lê (só com o número e a chave): sem nome, email, telefone, morada, NIF, notas nem a
   chave. A referência Multibanco (a forma do multibancoDe: valor em cêntimos, validade em segundos) só aparece
   enquanto a encomenda está pendente. */
export function vistaPublica(enc) {
  const mb = enc.estado === 'pendente' && enc.stripe && enc.stripe.multibanco ? enc.stripe.multibanco : null;
  return {
    id: enc.id,
    estado: enc.estado,
    lingua: enc.lingua,
    entrega: enc.entrega,
    // a peça (id e opção) vai para o «Pagar de outra forma» a pôr outra vez no pedido; nada de pessoal
    linhas: (enc.linhas || []).map((l) => ({ id: l.id, opcao: l.opcao ?? null, nome: l.nome, qtd: l.qtd, preco: l.preco })),
    subtotal: enc.subtotal,
    portes: enc.portes,
    total: enc.total,
    ...(mb ? { multibanco: { entidade: mb.entidade, referencia: mb.referencia, valor: mb.valor, validade: mb.validade, url: mb.url ?? null } } : {}),
  };
}
