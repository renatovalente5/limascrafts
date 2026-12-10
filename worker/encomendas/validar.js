/* A VALIDAÇÃO DO PEDIDO: tudo o que o browser manda no POST /checkout passa por aqui, e nada daqui para a frente
   confia nele. Devolve o pedido normalizado ou recusa com um ErroDoPedido (a frase na língua do pedido e o `campo` do
   formulário a marcar). Adaptada da validação da Chama & Calma (RE_EMAIL, emailCanonico, o NIF), com zonas de portes,
   países da UE e a regra do MB WAY. */
import { paisDaUe } from '../../src/lib/paises.mjs';
import { MEIOS_DE_PAGAMENTO } from '../../src/lib/pagamentos.mjs';
import { linguaValida, frasesDe } from './lingua.js';

/* Os ids de `MEIOS_DE_PAGAMENTO` → o meio na Stripe (payment_method_types). */
export const METODO_STRIPE = Object.freeze({ cartao: 'card', mbway: 'mb_way', multibanco: 'multibanco' });

const MAX_LINHAS = 30;
const MAX_OPCAO = 40;
const MAX_QTD = 999;
const MAX_EMAIL = 120;
const MAX_NOTAS = 500;
export const RE_PECA = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RE_CP_PT = /^\d{4}-\d{3}$/;
const RE_CP_UE = /^[A-Za-z0-9 -]{2,12}$/;
const RE_NIF_UE = /^[A-Z0-9]{4,20}$/;
export const RE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

/* Um pedido recusado: a frase vai tal e qual para o site; `campo` diz o campo a marcar e `linha` a linha do cesto
   (só com campo «linhas»). */
export class ErroDoPedido extends Error {
  constructor(msg, { campo = null, linha = null, status = 400 } = {}) {
    super(msg);
    this.name = 'ErroDoPedido';
    this.campo = campo;
    this.linha = linha;
    this.status = status;
  }

  get corpo() {
    return { erro: this.message, ...(this.campo ? { campo: this.campo } : {}), ...(Number.isInteger(this.linha) ? { linha: this.linha } : {}) };
  }
}

const eObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* Só texto (um número também): sem caracteres de controlo, com os espaços juntos e aparado. Outra coisa dá vazio. */
function limpar(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v).replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/* As notas guardam as mudanças de linha (uma linha em branco seguida, no máximo). */
function limparNotas(v) {
  if (typeof v !== 'string') return '';
  return v
    .replace(/\r\n?/g, '\n')
    .replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? c : ' '))
    .replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim();
}

/* O NIF português: 9 algarismos, o primeiro de 1 a 9, e o último é o de controlo (módulo 11). */
function nifPortuguesValido(s) {
  if (!/^[1-9][0-9]{8}$/.test(s)) return false;
  let soma = 0;
  for (let i = 0; i < 8; i++) soma += Number(s[i]) * (9 - i);
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(s[8]);
}

/* Sem os separadores (espaços, «-», «.», «(» e «)»), o que sobra é um «+» opcional e algarismos. */
const semSeparadores = (t) => String(t ?? '').replace(/[\s\-().]/g, '');

/* De 9 a 15 algarismos, com os separadores do costume e um «+» à frente; qualquer outro carácter recusa-se. */
const telefoneValido = (t) => /^\+?\d{9,15}$/.test(semSeparadores(t));

/* Um telemóvel português: tirados os separadores e o +351 ou 00351, são 9 algarismos de 91, 92, 93 ou 96. */
export function telefonePortugues(t) {
  return /^9[1236]\d{7}$/.test(semSeparadores(t).replace(/^(\+351|00351)/, ''));
}

/* O email como se compara: em minúsculas, sem a etiqueta depois do «+» e, no Gmail, sem pontos (o Gmail ignora-os:
   ana.silva+x@gmail.com e anasilva@gmail.com são a mesma caixa). */
const GMAIL = new Set(['gmail.com', 'googlemail.com']);
export function emailCanonico(email) {
  const e = String(email ?? '').trim().toLowerCase();
  const i = e.lastIndexOf('@');
  if (i < 1) return e;
  let local = e.slice(0, i);
  let dominio = e.slice(i + 1);
  const mais = local.indexOf('+');
  if (mais > 0) local = local.slice(0, mais);
  if (GMAIL.has(dominio)) { local = local.replace(/\./g, ''); dominio = 'gmail.com'; }
  return `${local}@${dominio}`;
}

/* O SHA-256, em hex, do email canónico (o mesmo email escrito de outra maneira dá a mesma chave). */
/* A rede de quem pede, para contar as reservas de uma mesma ligação: o IPv4 inteiro; no IPv6, cada ligação tem uma rede
   /64 inteira, por isso conta-se a rede (os 4 primeiros grupos, por extenso, seja qual for a forma do endereço).
   Um endereço que não se percebe → null. */
export function redeDoIp(ip) {
  if (typeof ip !== 'string' || !ip) return null;
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4) return v4[1];
  if (!ip.includes(':')) return null;
  const partes = ip.toLowerCase().split('::');
  if (partes.length > 2) return null;
  const grupos = (x) => (x ? x.split(':') : []);
  const [cabeca, cauda] = [grupos(partes[0]), partes.length === 2 ? grupos(partes[1]) : []];
  const zeros = partes.length === 2 ? 8 - cabeca.length - cauda.length : 0;
  if (zeros < 0 || (partes.length === 2 && zeros < 1)) return null;
  const todos = [...cabeca, ...Array(zeros).fill('0'), ...cauda];
  if (todos.length !== 8 || !todos.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return todos.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':') + '::/64';
}

/* O que o livro guarda da rede: um resumo, nunca o IP. Sem rede → null (essa reserva não conta para os limites). */
export async function chaveDaRede(ip) {
  const rede = redeDoIp(ip);
  if (!rede) return null;
  const resumo = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rede:${rede}`));
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function chaveDoEmail(email) {
  const bytes = new TextEncoder().encode(emailCanonico(email));
  const resumo = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(resumo)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------------------------------------------------------------- as linhas */

function validarLinhas(brutas, t) {
  if (!Array.isArray(brutas) || !brutas.length) throw new ErroDoPedido(t('O cesto está vazio.'), { campo: 'linhas' });
  if (brutas.length > MAX_LINHAS) throw new ErroDoPedido(t('O cesto tem peças a mais: divida a encomenda em duas.'), { campo: 'linhas' });
  const vistos = new Set();
  return brutas.map((l, linha) => {
    const recusa = (msg) => new ErroDoPedido(msg, { campo: 'linhas', linha });
    if (!eObjeto(l)) throw recusa(t('Esta linha do cesto não está certa.'));
    if (typeof l.id !== 'string' || !RE_PECA.test(l.id)) throw recusa(t('Esta peça não está certa.'));
    if (!Number.isInteger(l.qtd) || l.qtd < 1 || l.qtd > MAX_QTD) throw recusa(t('Indique uma quantidade de 1 a 999.'));
    let opcao = null;
    if (l.opcao !== null && l.opcao !== undefined) {
      if (typeof l.opcao !== 'string') throw recusa(t('A opção não está certa.'));
      opcao = l.opcao.trim() || null;
      if (opcao && opcao.length > MAX_OPCAO) throw recusa(t('A opção tem texto a mais.'));
    }
    // a mesma peça pode vir em duas linhas com opções diferentes; só o mesmo par (peça, opção) se repete
    const par = JSON.stringify([l.id, opcao]);
    if (vistos.has(par)) throw recusa(t('Esta peça está repetida no cesto.'));
    vistos.add(par);
    return { id: l.id, qtd: l.qtd, opcao };
  });
}

/* ---------------------------------------------------------------- o pedido */

/* O corpo do /checkout, conferido e limpo (a língua, as linhas, a entrega, o cliente, o pagamento, as notas e o
   total); lança ErroDoPedido. */
export function validarPedido(corpo) {
  const b = eObjeto(corpo) ? corpo : {};
  const lingua = linguaValida(b.lingua);
  const t = frasesDe(lingua);
  const erro = (msg, campo) => new ErroDoPedido(msg, { campo });

  const linhas = validarLinhas(b.linhas, t);

  if (b.entrega !== 'envio' && b.entrega !== 'atelier') throw erro(t('Escolha como quer receber a encomenda.'), 'entrega');
  const entrega = b.entrega;
  const envio = entrega === 'envio';
  let zona = null;
  if (envio) {
    if (b.zona !== 'pt' && b.zona !== 'ilhas' && b.zona !== 'ue') throw erro(t('Escolha para onde enviamos.'), 'zona');
    zona = b.zona;
  }

  const c = eObjeto(b.cliente) ? b.cliente : {};
  const nome = limpar(c.nome);
  if (nome.length < 2 || nome.length > 80) throw erro(t('Indique o seu nome.'), 'nome');
  const email = limpar(c.email).toLowerCase();
  if (email.length > MAX_EMAIL || !RE_EMAIL.test(email)) throw erro(t('Indique um email válido.'), 'email');
  const telefone = limpar(c.telefone);
  if (!telefoneValido(telefone)) throw erro(t('Indique um telefone com 9 a 15 algarismos.'), 'telefone');

  let morada = null;
  let cp = null;
  let localidade = null;
  let pais = null;
  if (envio) {
    morada = limpar(c.morada);
    if (morada.length < 5 || morada.length > 200) throw erro(t('Indique a morada.'), 'morada');
    localidade = limpar(c.localidade);
    if (localidade.length < 2 || localidade.length > 80) throw erro(t('Indique a localidade.'), 'localidade');
    cp = limpar(c.cp);
    if (zona === 'ue') {
      pais = limpar(c.pais).toUpperCase();
      if (!paisDaUe(pais)) throw erro(t('Escolha um país da União Europeia.'), 'pais');
      if (!RE_CP_UE.test(cp)) throw erro(t('Indique um código postal válido.'), 'cp');
    } else {
      pais = 'PT';
      const certo = RE_CP_PT.test(cp) && (zona === 'pt' ? Number(cp.slice(0, 4)) <= 8999 && Number(cp.slice(0, 4)) >= 1000 : Number(cp.slice(0, 4)) >= 9000);
      if (!certo) throw erro(zona === 'pt' ? t('Indique um código postal do continente, como 2735-000.') : t('Indique um código postal das ilhas, como 9500-100.'), 'cp');
    }
  }

  let nif = limpar(c.nif).replace(/\s/g, '');
  if (zona === 'ue') {
    nif = nif.toUpperCase();
    if (nif && !RE_NIF_UE.test(nif)) throw erro(t('O NIF não está certo. Confirme-o ou deixe-o em branco.'), 'nif');
  } else if (nif && !nifPortuguesValido(nif)) {
    throw erro(t('O NIF não está certo. Confirme-o ou deixe-o em branco.'), 'nif');
  }

  if (typeof b.pagamento !== 'string' || !MEIOS_DE_PAGAMENTO.includes(b.pagamento)) throw erro(t('Escolha como quer pagar.'), 'pagamento');
  const pagamento = b.pagamento;
  if (pagamento === 'mbway' && !telefonePortugues(telefone)) throw erro(t('O MB WAY precisa de um telemóvel português.'), 'telefone');

  const notas = limparNotas(b.notas);
  if (notas.length > MAX_NOTAS) throw erro(t('As notas têm texto a mais.'), 'notas');

  if (b.termos !== true) throw erro(t('Aceite os termos para continuar.'), 'termos');
  if (!Number.isInteger(b.total_cents) || b.total_cents < 1) throw erro(t('O total não está certo.'), 'total');

  return {
    lingua,
    linhas,
    entrega,
    zona,
    pagamento,
    cliente: { nome, email, telefone, morada, cp, localidade, pais, nif: nif || null },
    notas: notas || null,
    totalCents: b.total_cents,
  };
}
