/* O livro das reservas: o único sítio que impede duas pessoas de pagarem a mesma peça. Um só objeto durável para a loja
   inteira; cada método que muda alguma coisa lê, confere e grava dentro de um blockConcurrencyWhile, sem mais nenhum
   I/O lá dentro. Os tempos vão em ms. Tudo numa chave, 'livro':
   { reservas: { [encomenda]: { linhas, ate, validade, metodo, email, referencia, criada } },
     vendidas: { [encomenda]: { linhas, desde, tentativas, avisada } },
     gravadas: { [encomenda]: { linhas, em } } }
   As gravadas são vendas que o painel já tem: ficam 24 h só para travar quem leu o main antes de elas entrarem.
   Uma reserva só sai por libertar() (ou vender()); o `ate` nunca a liberta sozinho. */
import { DurableObject } from 'cloudflare:workers';

const CHAVE = 'livro';
const FOLGA_DA_REFERENCIA = 3600000; // 1 h depois da validade da referência Multibanco
const GUARDA_DAS_GRAVADAS = 24 * 3600000; // quanto tempo uma venda gravada fica no livro
const MARGEM_DA_LEITURA = 60000; // a replicação do GitHub e os relógios não são exatos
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

export class LivroDasReservas extends DurableObject {
  async #ler() {
    const l = (await this.ctx.storage.get(CHAVE)) || {};
    return { reservas: l.reservas || {}, vendidas: l.vendidas || {}, gravadas: l.gravadas || {} };
  }

  /* Lê, deixa `corpo` decidir e grava (se ele devolver `gravar`), tudo dentro do mesmo bloco. */
  #mudar(corpo) {
    return this.ctx.blockConcurrencyWhile(async () => {
      const livro = await this.#ler();
      const { resposta, gravar } = corpo(livro);
      if (gravar) {
        for (const [enc, g] of Object.entries(livro.gravadas)) if (g.em < Date.now() - GUARDA_DAS_GRAVADAS) delete livro.gravadas[enc];
        await this.ctx.storage.put(CHAVE, livro);
      }
      return resposta;
    });
  }

  /* `lidoEm`: a hora (ms) a que quem pede começou a ler o main; sem ela (ou se não for um número), 0. */
  async reservar({ encomenda, linhas, noMain, ate, metodo, email, lidoEm }) {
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

      for (const [peca, qtd] of porPeca(linhas)) {
        const main = noMain[peca] || 0;
        const reservadas = somar(reservas, peca);
        const vendidasPorGravar = somar(vendidas, peca) + somar(aindaContam, peca);
        if (main - reservadas - vendidasPorGravar >= qtd) continue;
        if (main < qtd) return { resposta: { ok: false, motivo: 'esgotada', peca } };
        if (main - vendidasPorGravar < qtd) return { resposta: { ok: false, motivo: 'vendida', peca } };
        return { resposta: { ok: false, motivo: 'reservada', peca, ate: this.#ateDaPeca(reservas, peca) } };
      }

      reservas[encomenda] = { linhas, ate, validade: null, metodo, email, referencia: false, criada: Date.now() };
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

  /* A reserva (ou, se já não existir, as `linhas`) passa a vendida por gravar no painel. */
  async vender(encomenda, linhas) {
    const resposta = await this.#mudar(({ reservas, vendidas, gravadas }) => {
      if (vendidas[encomenda] || gravadas[encomenda]) return { resposta: { ok: true } };
      const reserva = reservas[encomenda];
      const dela = reserva ? reserva.linhas : linhas;
      if (!linhasValidas(dela)) return { resposta: LINHAS_INVALIDAS };
      vendidas[encomenda] = { linhas: dela, desde: Date.now(), tentativas: 0, avisada: false };
      delete reservas[encomenda];
      return { resposta: { ok: true }, gravar: true };
    });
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
}
