/* O livro das reservas: o único sítio que impede duas pessoas de pagarem a mesma peça. Um só objeto durável para a loja
   inteira; cada método que muda alguma coisa lê, confere e grava dentro de um blockConcurrencyWhile, sem mais nenhum
   I/O lá dentro. Os tempos vão em ms. Tudo numa chave, 'livro':
   { reservas: { [encomenda]: { linhas, ate, validade, metodo, email, referencia, criada } },
     vendidas: { [encomenda]: { linhas, desde, tentativas, avisada } },
     gravadas: { [encomenda]: { linhas, em } } }
   As gravadas são vendas que o painel já tem: ficam 24 h só para travar quem leu o main antes de elas entrarem.
   Uma reserva só sai por libertar() (ou vender()); o `ate` nunca a liberta sozinho.

   O ALARME (alarm) grava no main, pelo painel (que tem 60 s), as vendas por gravar, e vê as reservas que passaram
   da hora: a encomenda e a Stripe dizem o que fazer, e o que a Stripe disser passa pelo tratarEvento do webhook
   (webhook.js). As chamadas à Stripe e ao painel ficam fora do bloqueio; o resultado aplica-se com uma leitura nova.
   O próximo alarme vem do livro inteiro; fora do alarm(), uma escrita só o ADIANTA (#adiantarAlarme). */
import { DurableObject } from 'cloudflare:workers';
import { lerEncomenda, foiPaga } from './encomenda.js';
import { lerSessao, lerPi, multibancoDe } from './stripe.js';
import { tratarEvento, avisarUmaVez, juntarPorPeca, linhasDe } from './webhook.js';

const CHAVE = 'livro';
const FOLGA_DA_REFERENCIA = 3600000; // 1 h depois da validade da referência Multibanco
const GUARDA_DAS_GRAVADAS = 24 * 3600000; // quanto tempo uma venda gravada fica no livro
const MARGEM_DA_LEITURA = 60000; // a replicação do GitHub e os relógios não são exatos
const VOLTA_A_VER = 15 * 60000; // a reserva que fica (a página ainda aberta, a Stripe sem resposta) vê-se daqui a 15 min
const VOLTA_A_GRAVAR = 10 * 60000; // a venda que o painel não gravou tenta outra vez daqui a 10 min
const AVISO_DO_COMMIT = 3600000; // 1 h sem o commit: a loja é avisada (uma vez)
const LIMITE_DO_COMMIT = 60000; // quanto o alarme espera pelo painel a gravar uma venda
const LINHAS_INVALIDAS = Symbol('linhas');

/* Uma lista de linhas que o livro aceita: não vazia, cada uma { peca: texto não vazio, qtd: inteiro >= 1 }. */
const linhasValidas = (linhas) => Array.isArray(linhas) && linhas.length > 0
  && Array.from(linhas).every((l) => l && typeof l.peca === 'string' && l.peca !== '' && Number.isInteger(l.qtd) && l.qtd >= 1);

/* A hora «para mostrar» de uma reserva: a validade, se já tem referência Multibanco; senão o seu `ate`. */
const paraMostrar = (r) => (r.referencia ? r.validade : r.ate);

/* As quantidades por peça (somando as linhas da mesma peça). */
function porPeca(linhas) {
  const m = new Map();
  for (const { peca, qtd } of linhas) m.set(peca, (m.get(peca) || 0) + qtd);
  return m;
}

/* Quanto há de cada peça num conjunto de encomendas (reservas, vendidas ou gravadas). */
function somar(conjunto, peca) {
  let n = 0;
  for (const { linhas } of Object.values(conjunto)) for (const l of linhas) if (l.peca === peca) n += l.qtd;
  return n;
}

/* As gravadas que ainda contam para quem leu o main em `lidoEm`: as que entraram depois (com margem) de ele o ler. */
const gravadasQueContam = (gravadas, lidoEm) =>
  Object.fromEntries(Object.entries(gravadas).filter(([, g]) => lidoEm < g.em + MARGEM_DA_LEITURA));

/* A hora (ms) do próximo alarme, do livro inteiro: o `ate` mais cedo das reservas (um `ate` que não é número: já); com
   vendas por gravar, agora + 10 min — ou já, logo a seguir a um vender (`logo`) ou se alguma ainda não foi tentada
   nesta volta do alarme (`tentadas`: as que ela já tentou). Nada por fazer: null. */
function proximoAlarme({ reservas, vendidas }, agora, { logo = false, tentadas = null } = {}) {
  let t = null;
  const cedo = (x) => { if (t === null || x < t) t = x; };
  for (const r of Object.values(reservas)) cedo(Number.isFinite(r.ate) ? r.ate : agora);
  const ids = Object.keys(vendidas);
  if (ids.length) cedo(logo || (tentadas && ids.some((id) => !tentadas.has(id))) ? agora : agora + VOLTA_A_GRAVAR);
  return t;
}

/* A validade (ms) da referência Multibanco de uma encomenda: a que o PaymentIntent mostra, a que a encomenda guardou, ou
   a da reserva (o alarme também estende). Nenhuma: null. */
function validadeDaReferencia(pi, enc, reserva) {
  const mb = multibancoDe(pi) || (enc.stripe && enc.stripe.multibanco);
  if (mb && Number.isFinite(mb.validade)) return mb.validade * 1000;
  return Number.isFinite(reserva.validade) ? reserva.validade : null;
}

/* O commit de uma venda pelo painel, com 60 s para responder (como o lerStockComLimite do catalogo.js, e o temporizador
   apaga-se sempre). Sem resposta a tempo, atira como uma falha: a volta seguinte repete o pedido, e o painel responde
   «repetida» se já o tinha gravado. */
function marcarComLimite(env, encomenda, linhas) {
  let temporizador;
  const limite = new Promise((_, rejeitar) => {
    temporizador = setTimeout(() => rejeitar(new Error('o painel não respondeu em 60 s')), LIMITE_DO_COMMIT);
  });
  const pedido = Promise.resolve().then(() => env.PAINEL.marcarVendidas(encomenda, linhas, { ramo: env.STOCK_RAMO }));
  return Promise.race([pedido, limite]).finally(() => clearTimeout(temporizador));
}

/* O travão de quem guarda peças sem pagar (#74): sem ele, um programa reservava todas as peças únicas (e com o
   Multibanco, por 7 dias). Por rede, entre as reservas por pagar, com a nova: até 3 encomendas, 2 delas de Multibanco, e
   20 peças diferentes. Quem compra a sério fica muito abaixo disto; quem passa escreve à loja.
   → null (passa), 'encomendas' ou 'pecas'. */
export const LIMITES_POR_REDE = Object.freeze({ encomendas: 3, multibanco: 2, pecas: 20 });
function passaDoLimite(reservas, quem, linhas, metodo) {
  const dela = Object.values(reservas).filter((r) => r.quem === quem);
  if (dela.length + 1 > LIMITES_POR_REDE.encomendas) return 'encomendas';
  if (metodo === 'multibanco' && dela.filter((r) => r.metodo === 'multibanco').length + 1 > LIMITES_POR_REDE.multibanco) return 'encomendas';
  const pecas = new Set(linhas.map((l) => l.peca));
  for (const r of dela) for (const l of r.linhas) pecas.add(l.peca);
  return pecas.size > LIMITES_POR_REDE.pecas ? 'pecas' : null;
}

export class LivroDasReservas extends DurableObject {
  async #ler() {
    const l = (await this.ctx.storage.get(CHAVE)) || {};
    return { reservas: l.reservas || {}, vendidas: l.vendidas || {}, gravadas: l.gravadas || {} };
  }

  /* Lê, deixa `corpo` decidir e grava (se ele devolver `gravar`), tudo dentro do mesmo bloco; e adianta o alarme
     (`logo`: para já). */
  #mudar(corpo, { logo = false } = {}) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const livro = await this.#ler();
      const { resposta, gravar } = corpo(livro);
      if (gravar) {
        for (const [enc, g] of Object.entries(livro.gravadas)) if (g.em < Date.now() - GUARDA_DAS_GRAVADAS) delete livro.gravadas[enc];
        await this.ctx.storage.put(CHAVE, livro);
        await this.#adiantarAlarme(livro, logo);
      }
      return resposta;
    });
  }

  /* Uma escrita só ADIANTA o alarme: uma referência que vale dias não pode atrasar a varredura das outras reservas. Sem
     nada por fazer (nem reservas nem vendas por gravar), sai. Quem o pode atrasar é só o fim do alarm(). */
  async #adiantarAlarme(livro, logo) {
    const s = this.ctx.storage;
    const proximo = proximoAlarme(livro, Date.now(), { logo });
    if (proximo === null) return s.deleteAlarm();
    const marcado = await s.getAlarm();
    if (marcado === null || proximo < marcado) await s.setAlarm(proximo);
  }

  /* `lidoEm`: a hora (ms) a que quem pede começou a ler o main; sem ela (ou se não for um número), 0.
     `quem`: o resumo da rede de quem pede (validar.js, chaveDaRede); sem ele, a reserva não conta para os limites. */
  async reservar({ encomenda, linhas, noMain, ate, metodo, email, quem, lidoEm }) {
    /* Tudo se confere antes do bloco: um erro lá dentro reinicia o objeto. */
    if (!linhasValidas(linhas)) throw new Error('linhas');
    if (!noMain || typeof noMain !== 'object' || Array.isArray(noMain)) throw new Error('noMain');
    if (!Number.isFinite(lidoEm)) lidoEm = 0;
    return this.#mudar((livro) => {
      const { reservas, vendidas, gravadas } = livro;
      /* Uma repetição do mesmo pedido (RPC repetido) não conta duas vezes nem choca consigo própria. */
      if (reservas[encomenda] || vendidas[encomenda] || gravadas[encomenda]) return { resposta: { ok: true } };
      const aindaContam = gravadasQueContam(gravadas, lidoEm);

      if (metodo === 'multibanco') {
        const aberta = Object.entries(reservas).find(([, r]) => r.metodo === 'multibanco' && r.email === email);
        if (aberta) return { resposta: { ok: false, motivo: 'multibanco-aberto', encomenda: aberta[0], referencia: !!aberta[1].referencia } };
      }

      const limite = typeof quem === 'string' && quem ? passaDoLimite(reservas, quem, linhas, metodo) : null;
      if (limite) return { resposta: { ok: false, motivo: 'limite', por: limite } };

      for (const [peca, qtd] of porPeca(linhas)) {
        const main = noMain[peca] || 0;
        const reservadas = somar(reservas, peca);
        const vendidasPorGravar = somar(vendidas, peca) + somar(aindaContam, peca);
        if (main - reservadas - vendidasPorGravar >= qtd) continue;
        if (main < qtd) return { resposta: { ok: false, motivo: 'esgotada', peca } };
        if (main - vendidasPorGravar < qtd) return { resposta: { ok: false, motivo: 'vendida', peca } };
        return { resposta: { ok: false, motivo: 'reservada', peca, ate: this.#ateDaPeca(reservas, peca) } };
      }

      reservas[encomenda] = { linhas, ate, validade: null, metodo, email, referencia: false, criada: Date.now(), ...(typeof quem === 'string' && quem ? { quem } : {}) };
      return { resposta: { ok: true }, gravar: true };
    });
  }

  /* A hora mais tardia «para mostrar» entre as reservas da peça. */
  #ateDaPeca(reservas, peca) {
    let max = null;
    for (const r of Object.values(reservas)) {
      if (!r.linhas.some((l) => l.peca === peca)) continue;
      const t = paraMostrar(r);
      if (t !== null && t !== undefined && (max === null || t > max)) max = t;
    }
    return max;
  }

  /* A referência Multibanco saiu: guarda a validade e dá uma hora de folga ao `ate`. */
  estender(encomenda, validade) {
    return this.#mudar(({ reservas }) => {
      const r = reservas[encomenda];
      if (!r) return { resposta: { ok: false } };
      r.referencia = true;
      r.validade = validade;
      r.ate = validade + FOLGA_DA_REFERENCIA;
      return { resposta: { ok: true }, gravar: true };
    });
  }

  libertar(encomenda) {
    return this.#mudar(({ reservas }) => {
      if (!reservas[encomenda]) return { resposta: { ok: true } };
      delete reservas[encomenda];
      return { resposta: { ok: true }, gravar: true };
    });
  }

  /* A reserva (ou, se já não existir, as `linhas`) passa a vendida por gravar no painel; o alarme grava-a já. */
  async vender(encomenda, linhas) {
    const resposta = await this.#mudar(({ reservas, vendidas, gravadas }) => {
      if (vendidas[encomenda] || gravadas[encomenda]) return { resposta: { ok: true } };
      const reserva = reservas[encomenda];
      const dela = reserva ? reserva.linhas : linhas;
      if (!linhasValidas(dela)) return { resposta: LINHAS_INVALIDAS };
      vendidas[encomenda] = { linhas: dela, desde: Date.now(), tentativas: 0, avisada: false };
      delete reservas[encomenda];
      return { resposta: { ok: true }, gravar: true };
    }, { logo: true });
    /* O erro atira-se depois do bloco, com o livro intacto. */
    if (resposta === LINHAS_INVALIDAS) throw new Error('linhas');
    return resposta;
  }

  /* O painel já tem a venda gravada: passa das vendidas por gravar às gravadas, que ainda travam (24 h) quem leu o main
     antes dela. */
  gravada(encomenda) {
    return this.#mudar(({ vendidas, gravadas }) => {
      const venda = vendidas[encomenda];
      if (!venda) return { resposta: { ok: true } };
      delete vendidas[encomenda];
      gravadas[encomenda] = { linhas: venda.linhas, em: Date.now() };
      return { resposta: { ok: true }, gravar: true };
    });
  }

  /* { [peca]: { reservadas, vendidas, ate, multibanco } }, só das peças pedidas em que há alguma coisa. */
  async estado(pecas) {
    const { reservas, vendidas } = await this.#ler();
    const resposta = {};
    for (const peca of pecas) {
      const dela = Object.values(reservas).filter((r) => r.linhas.some((l) => l.peca === peca));
      const reservadas = somar(reservas, peca);
      const vendida = somar(vendidas, peca);
      if (!reservadas && !vendida) continue;
      resposta[peca] = {
        reservadas,
        vendidas: vendida,
        ate: this.#ateDaPeca(reservas, peca),
        multibanco: dela.length > 0 && dela.every((r) => r.referencia),
      };
    }
    return resposta;
  }

  /* As reservas de uma peça, as mais recentes primeiro (as vendidas não entram). */
  async pendentesDe(peca) {
    const { reservas } = await this.#ler();
    return Object.entries(reservas)
      .filter(([, r]) => r.linhas.some((l) => l.peca === peca))
      .map(([encomenda, r]) => ({
        encomenda,
        qtd: r.linhas.filter((l) => l.peca === peca).reduce((n, l) => n + l.qtd, 0),
        ate: paraMostrar(r),
        criada: r.criada,
      }))
      .sort((a, b) => b.criada - a.criada);
  }

  /* ---------------------------------------------------------------- o alarme
     1. As vendas por gravar que já estavam no livro vão ao painel, com 60 s cada (as que esta volta vender gravam-se na
        seguinte, já).
     2. As reservas que passaram da hora ficam logo para daqui a 15 min (o que falhar vê-se na volta seguinte, não
        num ciclo), e cada uma pergunta à encomenda e à Stripe o que fazer.
     Cada entrada que falha regista-se e espera pela volta seguinte. O próximo alarme marca-se SEMPRE no fim (a
     Cloudflare só repete 6 vezes um alarme que atira, e depois larga-o): aqui pode atrasar-se, porque vem do livro
     inteiro. */
  async alarm() {
    const tentadas = new Set();
    try {
      for (const id of Object.keys((await this.#ler()).vendidas)) {
        tentadas.add(id);
        try { await this.#gravarVenda(id); } catch (e) { console.error('VENDA POR GRAVAR', id, e && e.message); }
      }
      const agora = Date.now();
      const devidas = await this.#mudar((livro) => {
        const ids = Object.keys(livro.reservas).filter((id) => !(livro.reservas[id].ate > agora));
        for (const id of ids) livro.reservas[id].ate = agora + VOLTA_A_VER;
        return { resposta: ids, gravar: ids.length > 0 };
      });
      for (const id of devidas) {
        try { await this.#varrer(id); } catch (e) { console.error('RESERVA POR VER', id, e && e.message); }
      }
    } catch (e) {
      console.error('ALARME DO LIVRO', e && e.message);
    } finally {
      await this.ctx.blockConcurrencyWhile(async () => {
        const proximo = proximoAlarme(await this.#ler(), Date.now(), { tentadas });
        if (proximo === null) await this.ctx.storage.deleteAlarm();
        else await this.ctx.storage.setAlarm(proximo);
      });
    }
  }

  /* Uma reserva que passou da hora. Sem encomenda (o /checkout caiu a meio), ninguém a pode pagar: sai. Paga → passa a
     vendida. Anulada, expirou ou falhou → sai. Pendente → a Stripe tem a última palavra: pagou (o webhook perdeu-se) →
     o tratarEvento, como se ele chegasse; ainda pode pagar (a página aberta, o dinheiro a caminho, a referência
     Multibanco ainda válida) → fica; já não pode (a sessão expirou; a sessão completa com o PaymentIntent cancelado ou
     em requires_payment_method, que é a referência caducada ou o pagamento falhado, com ou sem referência guardada; a
     referência passou da validade) → o tratarEvento com um evento feito aqui, e a encomenda fica «expirou» ou
     «falhou». A Stripe sem resposta → fica. */
  async #varrer(id) {
    const reserva = (await this.#ler()).reservas[id];
    if (!reserva) return;   // saiu entretanto (um webhook)
    const enc = await lerEncomenda(this.env, id);
    if (!enc) return this.libertar(id);
    if (foiPaga(enc)) return this.vender(id, linhasDe(enc));
    if (enc.estado !== 'pendente') return this.libertar(id);
    const sessao = enc.stripe && enc.stripe.session_id;
    if (!sessao) return this.libertar(id);
    let s;
    try {
      s = await lerSessao(this.env, sessao);
    } catch (e) {
      console.error('A STRIPE NÃO RESPONDEU (a reserva fica 15 min)', id, e.status, e.message);
      return;
    }
    if (s.payment_status && s.payment_status !== 'unpaid') return this.#evento(`alarme:${sessao}`, 'checkout.session.completed', s);
    if (s.status === 'expired') return this.#evento(`alarme:expirou:${sessao}`, 'checkout.session.expired', s);
    if (s.status !== 'complete') return;   // a página ainda está aberta
    let pi = s.payment_intent;
    if (typeof pi === 'string') {
      try {
        pi = await lerPi(this.env, pi);
      } catch (e) {
        console.error('A STRIPE NÃO RESPONDEU (a reserva fica 15 min)', id, e.status, e.message);
        return;
      }
    }
    if (pi && (pi.status === 'canceled' || pi.status === 'requires_payment_method')) return this.#evento(`alarme:falhou:${sessao}`, 'checkout.session.async_payment_failed', s);
    if (pi && (pi.status === 'succeeded' || pi.status === 'processing')) return;   // o dinheiro está a caminho
    const validade = validadeDaReferencia(pi, enc, reserva);
    if (validade === null) return;
    if (validade > Date.now()) return this.estender(id, validade);
    return this.#evento(`alarme:falhou:${sessao}`, 'checkout.session.async_payment_failed', s);
  }

  /* O que a Stripe disse, pelo mesmo caminho do webhook (com este livro, e não o stub dele). */
  async #evento(id, type, sessao) {
    const r = await tratarEvento(this.env, { id, type, data: { object: sessao } }, { livro: this });
    if (r.status !== 200) throw new Error(`${type}: ${r.status} ${r.texto}`);
  }

  /* Uma venda por gravar no main, pelo painel (que a grava uma vez só, mesmo repetida). Entrou → gravada, e as peças
     que o painel saltou e a verificação do pagamento não tinha visto vão num «Atenção» à loja. Falhou (ou não
     respondeu em 60 s) → conta a tentativa, e ao fim de 1 hora a loja recebe «Venda por marcar no painel» (uma vez; se
     o email falhar, tenta na volta seguinte). Esse email diz que não é preciso mexer no painel; se mesmo assim a peça
     for marcada à mão, a venda grava-se sem «Atenção» pela peça fora de venda (a `faltam` continua a avisar). */
  async #gravarVenda(id) {
    const venda = (await this.#ler()).vendidas[id];
    if (!venda) return;
    let r;
    try {
      r = await marcarComLimite(this.env, id, juntarPorPeca(venda.linhas));
    } catch (e) {
      r = { ok: false, motivo: e && e.message };
    }
    if (r && r.ok) {
      await this.gravada(id);
      const saltadas = venda.avisada ? (r.saltadas || []).filter((s) => s && s.motivo !== 'fora-de-venda') : r.saltadas;
      await this.#avisarDasSaltadas(id, saltadas);
      return;
    }
    console.error('COMMIT POR FAZER', id, r && r.motivo);
    const avisar = await this.#mudar(({ vendidas }) => {
      const v = vendidas[id];
      if (!v) return { resposta: false };
      v.tentativas = (Number(v.tentativas) || 0) + 1;
      return { resposta: !v.avisada && Date.now() - v.desde >= AVISO_DO_COMMIT, gravar: true };
    });
    if (!avisar) return;
    const enc = await lerEncomenda(this.env, id);
    if (enc && ['falhou', 'em-curso'].includes(await avisarUmaVez(this.env, id, 'porMarcar', enc))) return;   // na volta seguinte tenta outra vez
    await this.#mudar(({ vendidas }) => {
      if (!vendidas[id]) return { resposta: null };
      vendidas[id].avisada = true;
      return { resposta: null, gravar: true };
    });
  }

  /* As saltadas do commit que a verificação do pagamento não tinha (por peça e motivo; todas, se ela não se fez). */
  async #avisarDasSaltadas(id, saltadas) {
    if (!Array.isArray(saltadas) || !saltadas.length) return;
    const enc = await lerEncomenda(this.env, id);
    if (!enc) return;
    const chave = (s) => `${s.peca}|${s.motivo}`;
    const vistas = new Set(((enc.verificacao && enc.verificacao.saltadas) || []).map(chave));
    const novas = saltadas.filter((s) => s && !vistas.has(chave(s)));
    if (novas.length) await avisarUmaVez(this.env, id, 'atencao', enc, { saltadas: novas });
  }
}
