/* O QUE O PAINEL LÊ: a lista das encomendas e a ficha de uma. São funções (a entrada `Loja` chama-as por RPC): não há
 * HTTP nem segredo aqui.
 *
 * A LISTA faz-se SÓ dos metadados das chaves `order:` do KV (o `metadadosDe`): ler cada encomenda esgotava os
 * subpedidos de um pedido. Por isso uma mudança de estado pode levar até um minuto a chegar à lista. A FICHA lê a
 * encomenda de agora e nunca leva a `chave` (a da página pública). */
import { ESTADOS, RE_ID, lerEncomenda } from './encomenda.js';

export const POR_PAGINA = 100;
const MAX_PROCURA = 120;

/* Todas as chaves order:, com os metadados (o list() dá 1 000 de cada vez). */
async function todasAsChaves(env) {
  const chaves = [];
  let cursor;
  do {
    const r = await env.ORDERS.list({ prefix: 'order:', cursor, limit: 1000 });
    chaves.push(...(r.keys || []));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return chaves;
}

/* Sem acentos nem maiúsculas, para a procura (\p{M}: as marcas que a NFD separa das letras). */
const normalizar = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const soAlgarismos = (s) => String(s || '').replace(/\D/g, '');

/* O número, o nome e o email; com 3 ou mais algarismos, também o telefone. */
function corresponde(id, m, texto) {
  if (normalizar(id).includes(texto)) return true;
  if (!m) return false;
  if (normalizar(m.nome).includes(texto) || normalizar(m.email).includes(texto)) return true;
  const algarismos = soAlgarismos(texto);
  return algarismos.length >= 3 && soAlgarismos(m.telefone).includes(algarismos);
}

/* Os metadados guardam cada linha como [nome, qtd]; o painel recebe { nome, qtd }. */
function resumo(id, m) {
  if (!m) return { id, estado: null };
  return {
    id,
    estado: m.estado,
    entrega: m.entrega,
    pagamento: m.pagamento,
    total: m.total,
    criada: m.criada,
    actualizada_em: m.actualizada_em,
    nome: m.nome,
    telefone: m.telefone,
    email: m.email,
    linhas: (Array.isArray(m.linhas) ? m.linhas : []).map(([nome, qtd]) => ({ nome, qtd })),
    mais: Number(m.mais) || 0,
  };
}

export async function listarEncomendas(env, { estados = [], q = '', pagina = 1 } = {}) {
  const quais = (Array.isArray(estados) ? estados : []).filter((e) => ESTADOS.includes(e));
  const texto = normalizar(String(q || '').slice(0, MAX_PROCURA));
  let itens = (await todasAsChaves(env)).map((k) => ({ id: k.name.replace(/^order:/, ''), m: k.metadata || null }));
  if (quais.length) itens = itens.filter((x) => x.m && quais.includes(x.m.estado));
  if (texto) itens = itens.filter((x) => corresponde(x.id, x.m, texto));
  // As mais recentes primeiro, pela hora de criação (a seguir, pelo id).
  itens.sort((a, b) => {
    const ca = (a.m && a.m.criada) || '', cb = (b.m && b.m.criada) || '';
    if (ca !== cb) return cb < ca ? -1 : 1;
    return b.id < a.id ? -1 : b.id > a.id ? 1 : 0;
  });
  const total = itens.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const n = Math.min(paginas, Math.max(1, Math.floor(Number(pagina)) || 1));
  const fatia = itens.slice((n - 1) * POR_PAGINA, n * POR_PAGINA);
  return { encomendas: fatia.map((x) => resumo(x.id, x.m)), pagina: n, paginas, total };
}

export async function verEncomenda(env, id) {
  if (typeof id !== 'string' || !RE_ID.test(id)) return null;
  const enc = await lerEncomenda(env, id);
  if (!enc) return null;
  const { chave, ...resto } = enc;   // a chave é a da página pública: nunca sai para o painel
  return resto;
}
