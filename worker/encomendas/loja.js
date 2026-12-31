/* A ENTRADA `Loja`, a que o painel chama (ligação de serviço, RPC): o painel pergunta que peças estão reservadas por
 * quem paga no site, lê a lista e a ficha das encomendas, muda o estado de uma, pede o reembolso à Stripe, lê as visitas
 * do site e, quando a Clarisa vende uma peça por outro lado, anula as encomendas pendentes que já não cabem.
 *
 *   reservasDe(ids)                      { [peca]: { qtd, ate } } só das peças com reservas pendentes (as vendidas não
 *                                        contam); até 50 ids, os inválidos e os repetidos saem.
 *   anularPendentesDe(peca, cabem, por)  { anuladas, pagas }: das reservas mais recentes para as mais antigas, até o
 *                                        reservado caber em `cabem`. `por` é quem está no painel (vai ao histórico da
 *                                        encomenda; nunca se escreve no registo).
 *   listarEncomendas(filtro)             { encomendas, pagina, paginas, total }: o filtro é { estados, q, pagina }; 100
 *                                        por página, das mais recentes (painel.js; só dos metadados do KV).
 *   mudarEstado(id, pedido)              { ok: true, encomenda, email } ou { ok: false, motivo, estado?, erro? }: o pedido é
 *                                        { estado, de, nota, por } (painel.js; o `de` é o estado que o ecrã mostrou).
 *   reembolsar(id, pedido)               { ok: true, encomenda } ou { ok: false, motivo, erro? }: o pedido é { por };
 *                                        pede à Stripe tudo o que falta devolver (painel.js; o estado só muda no webhook).
 *   verEncomenda(id)                    a encomenda de agora, sem a `chave`; null se o id é inválido ou não existe.
 *   exportarEncomendas(cursor)           { encomendas, cursor }: todas, como no verEncomenda, 40 de cada vez; a primeira
 *                                        vez sem cursor, e as outras com o que veio, até vir null (painel.js).
 *   visitas(dias)                        as visitas do site nos últimos 7, 30 ou 90 dias (outro valor → null): { dias,
 *                                        desde, ate, inicio, total, porDia, paginas, origens, paises } (visitas.js). Sem
 *                                        a D1 VISITAS, ou se ela falha, atira (o painel diz que não estão disponíveis).
 *
 * Cada encomenda só se anula com a certeza de que a Stripe fechou a página de pagamento (a sessão expirada, ou o
 * PaymentIntent do Multibanco cancelado). Se a Stripe deixa isso por saber, atira-se o erro (o painel diz «tenta outra
 * vez» e não grava); o que já se anulou fica anulado, e a repetição salta-o. Uma encomenda paga nunca se anula. */
import { WorkerEntrypoint } from 'cloudflare:workers';
import { livroDe } from './objecto.js';
import { anularPendente } from './anular.js';
import { RE_PECA } from './validar.js';
import { listarEncomendas, verEncomenda, exportarEncomendas, mudarNoPainel, reembolsarNoPainel } from './painel.js';
import { lerVisitas } from './visitas.js';

const MAX_IDS = 50;
const limpar = (por) => (typeof por === 'string' ? por.trim().slice(0, 160) : '') || 'painel';
const NOTA = 'Anulada no painel: a peça foi vendida fora do site.';

export class Loja extends WorkerEntrypoint {
  async reservasDe(ids) {
    const validos = [...new Set((Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && RE_PECA.test(id)))].slice(0, MAX_IDS);
    if (!validos.length) return {};
    const estado = await livroDe(this.env).estado(validos);
    const resposta = {};
    for (const [peca, e] of Object.entries(estado)) {
      if (e.reservadas > 0) resposta[peca] = { qtd: e.reservadas, ate: Number.isFinite(e.ate) ? new Date(e.ate).toISOString() : null };
    }
    return resposta;
  }

  async listarEncomendas(filtro) {
    return listarEncomendas(this.env, filtro || {});
  }

  async verEncomenda(id) {
    return verEncomenda(this.env, id);
  }

  async exportarEncomendas(cursor) {
    return exportarEncomendas(this.env, cursor);
  }

  async mudarEstado(id, pedido) {
    return mudarNoPainel(this.env, id, pedido || {});
  }

  async reembolsar(id, pedido) {
    return reembolsarNoPainel(this.env, id, pedido || {});
  }

  async visitas(dias) {
    return lerVisitas(this.env, dias);
  }

  async anularPendentesDe(peca, cabem, por) {
    const livro = livroDe(this.env);
    const pendentes = await livro.pendentesDe(peca);
    const anuladas = [];
    const pagas = [];
    let resto = pendentes.reduce((n, p) => n + p.qtd, 0);   // o que ainda conta como reservado ou vendido
    for (const { encomenda, qtd } of pendentes) {
      if (resto <= cabem) break;
      const r = await anularPendente(this.env, encomenda, { por: limpar(por), nota: NOTA });
      if (r === 'paga') pagas.push(encomenda);
      else if (r === 'anulada') { resto -= qtd; anuladas.push(encomenda); }
      else if (r === 'ja-nao-pendente') resto -= qtd;
      // 'nao-existe' e 'sem-pagina': um /checkout a meio, fica a contar
    }
    return { anuladas, pagas };
  }
}
