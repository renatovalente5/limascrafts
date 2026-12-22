/* O WORKER DAS ENCOMENDAS DA LIMAS'CRAFTS (limascrafts-encomendas; o de ensaio é limascrafts-encomendas-ensaio).
 *
 *   GET  /disponivel?ids=a,b   o que o livro das reservas diz de cada peça (reservadas, vendidas, até quando, Multibanco).
 *   POST /checkout             a encomenda do site: lê o stock do main (o painel), refaz as contas, reserva as peças no
 *                              livro, abre a página segura da Stripe e grava a encomenda «pendente».
 *   GET  /encomenda?e=&c=[&s=] o que a página da encomenda mostra (sem dados pessoais); ou só ?s=<sessão>.
 *   POST /encomenda/desistir   { e, c }: a pessoa voltou da Stripe sem pagar; a página fecha-se, a encomenda fica
 *                              «expirou» e a reserva sai (sem emails). Com `trocar: true` (o «Pagar de outra forma» da
 *                              página da encomenda) cancela também a referência Multibanco já emitida.
 *   POST /stripe/webhook       os eventos da Stripe (assinados): o estado da encomenda, o livro e os emails.
 *   POST /visita               a contagem das visitas do site (o beacon das páginas do site a sério): responde sempre 204
 *                              e conta na D1 VISITAS depois da resposta (visitas.js).
 *
 * A base é o Worker da Chama & Calma, sem códigos de desconto. Cada peça é única: quem a reserva primeiro leva-a, e o
 * livro (livro.js) é o único sítio que o decide; o alarme dele vê as reservas que passaram da hora e grava as vendas no
 * main. O tratamento de cada evento é do webhook.js (o alarme também o usa). As frases dos erros saem na língua da
 * encomenda (lingua.js). Sem dependências npm: fetch puro. */
import { json, lerCorpoJson } from './http.js';
import { LivroDasReservas } from './livro.js';
import { Encomenda, livroDe } from './objecto.js';
import { lerLoja, lerStockComLimite } from './catalogo.js';
import { validarPedido, ErroDoPedido, chaveDoEmail, chaveDaRede, redeDoIp, RE_PECA } from './validar.js';
import { contasDoPedido } from '../../src/lib/portes.mjs';
import { criarEncomenda, idLivre, novaChave, lerEncomenda, gravarEncomenda, alterarEncomenda, mudarEstado, vistaPublica, iguais, RE_ID, RE_CHAVE, TTL_ENCOMENDA, TTL_EVENTO } from './encomenda.js';
import { criarSessao, expiraEmDaSessao, expirarSessao, lerSessao, multibancoDe, verificarAssinatura, fecharPagamento } from './stripe.js';
import { tratarEvento } from './webhook.js';
import { frasesDe, linguaValida } from './lingua.js';
import { visita } from './visitas.js';

export { LivroDasReservas, Encomenda };
export { Loja } from './loja.js';
// O que o painel da R-Digital lê: só totais (resumo.js).
export { Resumo } from './resumo.js';

const RE_SESSAO = /^cs_[A-Za-z0-9_]{10,}$/;
const MAX_IDS = 30;
/* A reserva acaba 5 minutos depois do fim da sessão da Stripe: quem paga nos últimos segundos ainda tem a peça quando o
   webhook chegar. */
const MARGEM_DA_RESERVA_SEGUNDOS = 300;

/* Os estados de uma encomenda já feita e paga: quem pagou o Multibanco no banco e carrega em «Voltar» não pode ouvir
   «não se cobrou nada» e pagar outra vez. */
const FEITAS = Object.freeze(['paga', 'pronta', 'enviada', 'entregue']);

/* As frases sem língua (ainda não se sabe qual, ou a rota não tem encomenda): em português. */
const FRASES = Object.freeze({
  demasiados: 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.',
  naoHa: 'Encomenda não encontrada.',
  imprevisto: 'Não consegui tratar o pedido agora. Tente outra vez daqui a pouco.',
});

const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const hojeLisboa = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date());

/* ---------------------------------------------------------------- CORS
   Só as origens de ALLOWED_ORIGINS. Um pedido SEM Origin (o curl, um servidor) não é um pedido entre origens: segue sem
   cabeçalhos CORS. Um pedido com uma origem desconhecida, 403. */
const origensDe = (env) => String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
function corsDe(request, env) {
  const origem = request.headers.get('Origin');
  if (!origem) return {};
  if (!origensDe(env).includes(origem)) return null;
  return {
    'Access-Control-Allow-Origin': origem,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

/* ---------------------------------------------------------------- o travão do /checkout
   O da Cloudflare (o binding TRAVAO_CHECKOUT, 5 por minuto por IP) conta por localização: os contadores não se juntam
   num limite mundial. O de memória (10 por minuto por IP) vale sempre, também com o binding a funcionar, e só trava
   este isolate. Cada /checkout aceite abre uma sessão na Stripe. No IPv6, cada ligação tem uma rede /64 inteira: conta-se a rede, não o endereço. */
const batidas = new Map();
function travadoEmMemoria(chave, agora = Date.now()) {
  const r = batidas.get(chave);
  if (!r || agora - r.inicio > 60_000) { batidas.set(chave, { inicio: agora, n: 1 }); return false; }
  r.n += 1;
  if (batidas.size > 5000) batidas.clear();
  return r.n > 10;
}
const chaveDoIp = (ip) => redeDoIp(ip) || String(ip);
async function travado(env, ip) {
  const chave = `checkout:${chaveDoIp(ip)}`;
  if (env.TRAVAO_CHECKOUT && typeof env.TRAVAO_CHECKOUT.limit === 'function') {
    try {
      const { success } = await env.TRAVAO_CHECKOUT.limit({ key: chave });
      if (!success) return true;
    } catch (e) {
      console.error('travão da Cloudflare falhou (vale o de memória):', e.message);
    }
  }
  return travadoEmMemoria(chave);
}

/* ---------------------------------------------------------------- GET /disponivel */

async function disponivel(url, env, cors) {
  const ids = [...new Set((url.searchParams.get('ids') || '').split(',').map((s) => s.trim()))];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => RE_PECA.test(id))) return json({ erro: 'Indique de 1 a 30 peças.' }, 400, cors);
  const estado = await livroDe(env).estado(ids);
  const pecas = {};
  for (const [id, e] of Object.entries(estado)) pecas[id] = { ...e, ate: iso(e.ate) };
  return json({ pecas }, 200, cors);
}

/* ---------------------------------------------------------------- desistir (a regra única)
   Fecha a página da Stripe PRIMEIRO: se a pessoa pagou nesse instante, a Stripe recusa, e a encomenda fica para o
   webhook. Só uma encomenda pendente passa a «expirou», e só então a reserva sai. Devolve o corpo da resposta de
   /encomenda/desistir. Serve também o /checkout, quando o mesmo email tem um Multibanco aberto sem referência.
   Com `trocar` (a pessoa já tem a referência Multibanco e quer pagar de outra forma), a referência cancela-se na
   Stripe (o mesmo fecho do painel, fecharPagamento): só com a certeza de que fechou a encomenda passa a «expirou». */
async function retirarEncomenda(env, enc, { trocar = false } = {}) {
  const sessao = enc.stripe && enc.stripe.session_id;
  if (FEITAS.includes(enc.estado)) return { estado: enc.estado, feita: true, ...(sessao ? { s: sessao } : {}) };
  if (enc.estado !== 'pendente') return { estado: enc.estado };
  if (sessao && env.STRIPE_SECRET_KEY && trocar) {
    let fecho;
    try {
      fecho = await fecharPagamento(env, sessao);
    } catch (err) {
      console.error('trocar: o pagamento na Stripe não fechou', enc.id, err.message);
      return { estado: enc.estado };
    }
    if (fecho === 'paga') return { estado: 'paga', feita: true, s: sessao };
  } else if (sessao && env.STRIPE_SECRET_KEY) {
    try {
      await expirarSessao(env, sessao);
    } catch (err) {
      /* A página não fechou: pergunta-se à Stripe porquê. Completou-se (pagou nesse instante, ou escolheu Multibanco e
         já tem a referência): a encomenda está feita, e o site leva-a à página da encomenda (`feita`, com a sessão).
         Já tinha expirado: segue para «expirou». Sem resposta: fica como está. */
      const s = await lerSessao(env, sessao).catch(() => null);
      if (!s || s.status !== 'expired') {
        if (s && s.status === 'complete') return { estado: s.payment_status && s.payment_status !== 'unpaid' ? 'paga' : enc.estado, feita: true, s: sessao };
        console.error('desistir: a página da Stripe não fechou', enc.id, err.status, err.message);
        return { estado: enc.estado };
      }
    }
  }
  const r = await alterarEncomenda(env, enc.id, (x) => {
    if (x.estado !== 'pendente') return { parar: true };
    mudarEstado(x, 'expirou', { por: 'cliente', nota: trocar ? 'Cancelou o pagamento para pagar de outra forma.' : 'Voltou da página de pagamento sem pagar.' });
    return {};
  });
  if (r.enc && !r.parar) await soltar(env, enc.id);
  return { estado: r.enc ? r.enc.estado : 'expirou' };
}

/* Liberta a reserva de uma encomenda. Se falhar, regista-se: a resposta à pessoa não depende disto. */
async function soltar(env, id) {
  try {
    await livroDe(env).libertar(id);
  } catch (e) {
    console.error('RESERVA POR LIBERTAR', id, e.message);
  }
}

async function desistir(request, env, cors) {
  const { corpo, resposta } = await lerCorpoJson(request, cors);
  if (resposta) return resposta;
  const e = typeof corpo.e === 'string' ? corpo.e : '', c = typeof corpo.c === 'string' ? corpo.c : '';
  if (!RE_ID.test(e) || !RE_CHAVE.test(c)) return json({ erro: FRASES.naoHa }, 404, cors);
  const enc = await lerEncomenda(env, e);
  if (!enc || !iguais(enc.chave, c)) return json({ erro: FRASES.naoHa }, 404, cors);
  return json(await retirarEncomenda(env, enc, { trocar: corpo.trocar === true }), 200, cors);
}

/* ---------------------------------------------------------------- GET /encomenda */

/* A pessoa aterra na página da encomenda segundos depois de pagar, antes de o webhook chegar: a sessão da Stripe é a
   fonte mais fresca. Só promove o que se mostra (gravar é do webhook). Por Multibanco a sessão completa-se sem
   pagamento: a referência lê-se do PaymentIntent dela. */
async function promoverPelaSessao(env, s, vista) {
  if (!env.STRIPE_SECRET_KEY) return;
  try {
    const sessao = await lerSessao(env, s);
    if (sessao.payment_status && sessao.payment_status !== 'unpaid') {
      vista.estado = 'paga';
      delete vista.multibanco;   // paga: já não há referência para pagar
    } else if (!vista.multibanco) {
      const mb = multibancoDe(sessao.payment_intent);
      if (mb) vista.multibanco = mb;
    }
  } catch (err) {
    console.error('sessão por ler', s, err.message);
  }
}

async function encomenda(url, env, cors) {
  const e = url.searchParams.get('e'), c = url.searchParams.get('c') || '', s = url.searchParams.get('s');
  const naoHa = () => json({ erro: FRASES.naoHa }, 404, cors);
  if (e) {
    if (!RE_ID.test(e) || !RE_CHAVE.test(c)) return naoHa();
    const enc = await lerEncomenda(env, e);
    if (!enc || !iguais(enc.chave, c)) return naoHa();
    const vista = vistaPublica(enc);
    // de volta da Stripe (o success_url leva o número, a chave e a sessão): a sessão é a mais fresca
    if (vista.estado === 'pendente' && s && enc.stripe && enc.stripe.session_id === s) await promoverPelaSessao(env, s, vista);
    return json(vista, 200, cors);
  }
  if (s) {
    // Só por sessões que este Worker abriu (o índice session:): não serve de procurador à Stripe.
    if (!RE_SESSAO.test(s)) return naoHa();
    const id = await env.ORDERS.get(`session:${s}`);
    const enc = id && RE_ID.test(id) ? await lerEncomenda(env, id) : null;
    if (!enc || !enc.stripe || enc.stripe.session_id !== s) return naoHa();
    const vista = vistaPublica(enc);
    if (vista.estado === 'pendente') await promoverPelaSessao(env, s, vista);
    return json(vista, 200, cors);
  }
  return json({ erro: 'Falta o número da encomenda.' }, 400, cors);
}

/* ---------------------------------------------------------------- POST /checkout */

const idsDasOpcoes = (opcoes) => (opcoes && Array.isArray(opcoes.valores) ? opcoes.valores.map((v) => v && v.id) : []);

/* A primeira linha que não se pode vender, como resposta; ou null. A quantidade conta-se pelo TOTAL da peça no pedido. */
function recusaDasLinhas(pedido, pecas, t, lingua, cors) {
  const total = new Map();
  for (const l of pedido.linhas) total.set(l.id, (total.get(l.id) || 0) + l.qtd);
  const nomeDe = (p) => (lingua === 'en' && p.nome_en) || p.nome;
  for (let linha = 0; linha < pedido.linhas.length; linha++) {
    const l = pedido.linhas[linha];
    const p = pecas[l.id];
    if (!p || p.estado !== 'a-venda') {
      return json({ erro: p ? t('{nome} já não está à venda.', { nome: nomeDe(p) }) : t('Esta peça já não está à venda.'), motivo: 'fora-de-venda', linha }, 409, cors);
    }
    if (total.get(l.id) > p.maximo) return json({ erro: t('A quantidade pedida de {nome} já não está disponível.', { nome: nomeDe(p) }), motivo: 'quantidade', linha }, 409, cors);
    // a peça com opções exige uma delas; a peça sem opções exige opcao null
    const opcoes = idsDasOpcoes(p.opcoes);
    if (opcoes.length && l.opcao === null) return json({ erro: t('Escolha uma opção para {nome}.', { nome: nomeDe(p) }), campo: 'linhas', linha }, 400, cors);
    if (opcoes.length ? !opcoes.includes(l.opcao) : l.opcao !== null) {
      return json({ erro: t('A opção escolhida para {nome} não existe.', { nome: nomeDe(p) }), campo: 'linhas', linha }, 400, cors);
    }
  }
  return null;
}

async function checkout(request, env, cors) {
  const ip = request.headers.get('CF-Connecting-IP') || 'desconhecido';
  if (await travado(env, ip)) return json({ erro: FRASES.demasiados }, 429, cors);
  const { corpo, resposta } = await lerCorpoJson(request, cors);
  if (resposta) return resposta;

  // Sem a chave da Stripe, ou sem o loja.json, não há encomendas: diz-se já, na língua do pedido.
  const t0 = frasesDe(linguaValida(corpo.lingua));
  if (!env.STRIPE_SECRET_KEY) return json({ erro: t0('O pagamento no site ainda não está ligado.') }, 503, cors);
  try {
    await lerLoja(env);
  } catch (e) {
    console.error('loja.json por ler:', e.message);
    return json({ erro: t0('Não consegui confirmar os preços agora. Tente daqui a um minuto.') }, 503, cors);
  }

  let pedido;
  try {
    pedido = validarPedido(corpo);
  } catch (e) {
    if (e instanceof ErroDoPedido) return json(e.corpo, e.status, cors);
    throw e;
  }
  const { lingua } = pedido;
  const t = frasesDe(lingua);

  // O stock do main: a hora a que se começa a ler conta (uma venda gravada depois ainda trava a peça).
  const lidoEm = Date.now();
  let stock;
  try {
    stock = await lerStockComLimite(env, [...new Set(pedido.linhas.map((l) => l.id))]);
    if (!stock || !stock.pecas || !stock.portes) throw new Error('o painel respondeu sem as peças');
  } catch (e) {
    console.error('stock por ler:', e.message);
    return json({ erro: t('Não consegui confirmar as peças. Tente daqui a pouco.') }, 503, cors);
  }

  const recusa = recusaDasLinhas(pedido, stock.pecas, t, lingua, cors);
  if (recusa) return recusa;

  // O que se cobra são os preços e os pesos do main, nunca os do browser.
  const contas = contasDoPedido(stock.portes, pedido.linhas.map((l) => ({ preco: stock.pecas[l.id].preco, peso: stock.pecas[l.id].peso, qtd: l.qtd })), pedido.entrega, pedido.zona);
  if (!contas.pagavel) return json({ erro: t('Não consegui calcular os portes desta encomenda. Confirme a entrega e a morada.'), motivo: 'portes' }, 409, cors);
  if (contas.total !== pedido.totalCents) {
    return json({
      erro: t('Os preços mudaram entretanto. Confirme o total e carregue outra vez em «Encomendar e pagar».'),
      motivo: 'precos',
      total_cents: contas.total,
      linhas: pedido.linhas.map((l) => ({ id: l.id, preco: stock.pecas[l.id].preco })),
      portes_cents: contas.portes,
    }, 409, cors);
  }

  // A encomenda só em memória: só se grava com a sessão da Stripe aberta e a reserva feita.
  const em = new Date().toISOString();
  const id = await idLivre(env, hojeLisboa());
  const enc = criarEncomenda({ id, chave: novaChave(), pedido, pecas: stock, contas, em });

  const livro = livroDe(env);
  const email = await chaveDoEmail(enc.cliente.email);
  const quem = await chaveDaRede(ip);
  const ateDaReserva = (expiraEmDaSessao(enc) + MARGEM_DA_RESERVA_SEGUNDOS) * 1000;
  // Se o reservar atira (a resposta perdeu-se, o objeto reiniciou) a reserva pode já estar guardada: sai, e o erro segue.
  const reservar = async () => { try { return await reservarNoLivro(); } catch (e) { await soltar(env, id); throw e; } };
  const reservarNoLivro = () => livro.reservar({
    encomenda: id,
    linhas: enc.linhas.map((l) => ({ peca: l.id, qtd: l.qtd })),
    noMain: Object.fromEntries(pedido.linhas.map((l) => [l.id, stock.pecas[l.id].maximo])),
    ate: ateDaReserva,
    metodo: pedido.pagamento,
    email,
    quem,
    lidoEm,
  });
  let r = await reservar();
  if (!r.ok && r.motivo === 'multibanco-aberto' && !r.referencia) {
    // Um Multibanco aberto sem referência (outro separador, ou a pessoa voltou atrás): desiste-se dele e tenta-se outra vez.
    const outra = await lerEncomenda(env, r.encomenda);
    if (outra) await retirarEncomenda(env, outra);
    r = await reservar();
  }
  if (!r.ok) {
    const linha = enc.linhas.findIndex((l) => l.id === r.peca);
    const nome = linha >= 0 ? enc.linhas[linha].nome : '';
    switch (r.motivo) {
      case 'reservada': return json({ erro: t('{nome}: esta peça está reservada neste momento.', { nome }), motivo: 'reservada', linha, ate: iso(r.ate) }, 409, cors);
      case 'vendida': return json({ erro: t('{nome}: esta peça acabou de ser vendida.', { nome }), motivo: 'vendida', linha, ate: null }, 409, cors);
      case 'esgotada': return json({ erro: t('A quantidade pedida de {nome} já não está disponível.', { nome }), motivo: 'quantidade', linha }, 409, cors);
      // o travão de quem guarda peças a mais (livro.js, LIMITES_POR_REDE)
      case 'limite': return json({ erro: r.por === 'pecas' ? t('São peças a mais para pagar no site de uma só vez. Escreva-me e eu ajudo.') : t('Já tem várias encomendas por pagar. Pague uma delas primeiro, ou escreva-me.'), motivo: 'limite' }, 409, cors);
      default: return json({ erro: t('Já tem uma referência Multibanco por pagar. Pague essa primeiro, ou escolha outro meio.'), motivo: 'multibanco' }, 409, cors);
    }
  }

  // Daqui para a frente a reserva existe: qualquer saída sem a encomenda gravada liberta-a.
  let sessao;
  try {
    sessao = await criarSessao(env, enc);   // uma só vez: repetir mais de ~60 s depois é recusado pela Stripe
  } catch (e) {
    console.error('a Stripe não abriu a sessão', id, e.status, e.codigo, e.message);
    await soltar(env, id);
    return json({ erro: t('Não consegui abrir o pagamento. Tente outra vez daqui a pouco.') }, 502, cors);
  }
  enc.stripe = { session_id: sessao.id };
  try {
    await gravarEncomenda(env, enc, { em });
    await env.ORDERS.put(`session:${sessao.id}`, id, { expirationTtl: TTL_ENCOMENDA });
  } catch (e) {
    console.error('ENCOMENDA NÃO GRAVADA', id, sessao.id, e.message);
    // Ninguém paga uma encomenda que não ficou registada: a página fecha-se e a reserva sai.
    await expirarSessao(env, sessao.id).catch((err) => console.error('a página da Stripe não fechou', id, sessao.id, err.status, err.message));
    await soltar(env, id);
    return json({ erro: t('Não consegui registar a encomenda agora. Tente daqui a pouco.') }, 503, cors);
  }
  return json({ encomenda: id, chave: enc.chave, url: sessao.url, total_cents: enc.total }, 200, cors);
}

/* ---------------------------------------------------------------- POST /stripe/webhook
   Sem CORS, sem Origin, sem travão: a Stripe não é um browser, e um 403/429 provocava reentregas sem fim. O estado grava-se
   ANTES do 200; a marca do evento grava-se DEPOIS de aplicar, de acertar o livro e de enviar (antes, uma reentrega
   encontrava a marca e engolia o evento). Um 500 pede à Stripe que reentregue. O resto é do tratarEvento (webhook.js). */
async function webhook(request, env) {
  if (request.method !== 'POST') return new Response('método', { status: 405 });
  if (!env.STRIPE_WEBHOOK_SECRET) return new Response('webhook por ligar', { status: 503 });
  const bruto = await request.text();   // UMA vez: a assinatura é sobre os bytes crus
  let evento;
  try {
    evento = await verificarAssinatura(bruto, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET, Math.floor(Date.now() / 1000));
  } catch (e) {
    console.error('webhook rejeitado:', e.message);
    return new Response('assinatura inválida', { status: 400 });
  }
  if (!evento || typeof evento.id !== 'string' || typeof evento.type !== 'string') return new Response('evento inválido', { status: 400 });
  const marca = `evt:${evento.id}`;
  if (await env.ORDERS.get(marca)) return new Response('repetido');
  const r = await tratarEvento(env, evento);
  if (r.marcar) await env.ORDERS.put(marca, '1', { expirationTtl: TTL_EVENTO });
  return new Response(r.texto, { status: r.status });
}

/* ---------------------------------------------------------------- o encaminhador */

const PUBLICAS = Object.freeze(['/checkout', '/disponivel', '/encomenda', '/encomenda/desistir', '/visita']);
const naoPermitido = (cors) => json({ erro: 'Método não permitido.' }, 405, cors);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const caminho = url.pathname.replace(/\/+$/, '') || '/';
    let cors = {};
    try {
      if (caminho === '/stripe/webhook') return await webhook(request, env);
      const daOrigem = corsDe(request, env);
      if (!daOrigem) return json({ erro: 'Origem não autorizada.' }, 403);
      cors = daOrigem;
      if (request.method === 'OPTIONS') return PUBLICAS.includes(caminho) ? new Response(null, { status: 204, headers: cors }) : json({ erro: 'Rota desconhecida.' }, 404, cors);
      if (caminho === '/disponivel') return request.method === 'GET' ? await disponivel(url, env, cors) : naoPermitido(cors);
      if (caminho === '/checkout') return request.method === 'POST' ? await checkout(request, env, cors) : naoPermitido(cors);
      if (caminho === '/encomenda') return request.method === 'GET' ? await encomenda(url, env, cors) : naoPermitido(cors);
      if (caminho === '/encomenda/desistir') return request.method === 'POST' ? await desistir(request, env, cors) : naoPermitido(cors);
      if (caminho === '/visita') return request.method === 'POST' ? await visita(request, env, ctx, cors) : naoPermitido(cors);
      if (caminho === '/') return json({ ok: true, servico: 'limascrafts-encomendas' }, 200, cors);
      return json({ erro: 'Rota desconhecida.' }, 404, cors);
    } catch (e) {
      console.error('erro não previsto', caminho, e && e.stack ? e.stack : e);
      return json({ erro: FRASES.imprevisto }, 500, cors);
    }
  },
};
