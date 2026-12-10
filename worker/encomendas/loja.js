/* A ENTRADA `Loja`, a que o painel chama (ligação de serviço, RPC): o painel pergunta que peças estão reservadas por
 * quem paga no site, e, quando a Clarisa vende uma peça por outro lado, anula as encomendas pendentes que já não cabem.
 *
 *   reservasDe(ids)                      { [peca]: { qtd, ate } } só das peças com reservas pendentes (as vendidas não
 *                                        contam); até 50 ids, os inválidos e os repetidos saem.
 *   anularPendentesDe(peca, cabem, por)  { anuladas, pagas }: das reservas mais recentes para as mais antigas, até o
 *                                        reservado caber em `cabem`. `por` é quem está no painel (vai ao histórico da
 *                                        encomenda; nunca se escreve no registo).
 *
 * Cada encomenda só se anula com a certeza de que a Stripe fechou a página de pagamento (a sessão expirada, ou o
 * PaymentIntent do Multibanco cancelado). Se a Stripe deixa isso por saber, atira-se o erro (o painel diz «tenta outra
 * vez» e não grava); o que já se anulou fica anulado, e a repetição salta-o. Uma encomenda paga nunca se anula. */
import { WorkerEntrypoint } from 'cloudflare:workers';
import { livroDe } from './objecto.js';
import { lerEncomenda, alterarEncomenda, mudarEstado, foiPaga } from './encomenda.js';
import { expirarSessao, lerSessao, cancelarPi, lerPi } from './stripe.js';
import { avisarUmaVez } from './webhook.js';
import { RE_PECA } from './validar.js';

const MAX_IDS = 50;
const limpar = (por) => (typeof por === 'string' ? por.trim().slice(0, 160) : '') || 'painel';
const NOTA = 'Anulada no painel: a peça foi vendida fora do site.';

/* Fecha a página de pagamento da encomenda e diz como ficou: 'fechada' (a Stripe confirmou) ou 'paga' (o dinheiro
   entrou). Se a Stripe deixa por saber, atira. */
async function fecharNaStripe(env, sessao) {
  try {
    await expirarSessao(env, sessao);
    return 'fechada';
  } catch (e) {
    console.error('A SESSÃO NÃO EXPIROU (vai ler-se)', sessao, e && e.status, e && e.message);
  }
  const s = await lerSessao(env, sessao);   // se também falha, o erro sobe: não se sabe
  if (s.payment_status && s.payment_status !== 'unpaid') return 'paga';
  if (s.status === 'expired') return 'fechada';
  if (s.status !== 'complete') throw new Error('a página da Stripe continua aberta');
  // Completa por pagar: o Multibanco, à espera no banco. Cancela-se a referência.
  const pi = s.payment_intent;
  const piId = typeof pi === 'string' ? pi : pi && pi.id;
  if (!piId) throw new Error('a sessão completa não traz o PaymentIntent');
  try {
    await cancelarPi(env, piId);
    return 'fechada';
  } catch (e) {
    console.error('O PAGAMENTO NÃO SE CANCELOU (vai ler-se)', piId, e && e.status, e && e.message);
  }
  const lido = await lerPi(env, piId);
  if (lido.status === 'succeeded') return 'paga';
  if (lido.status === 'canceled') return 'fechada';
  throw new Error('o pagamento na Stripe não se cancelou');
}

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

  async anularPendentesDe(peca, cabem, por) {
    const livro = livroDe(this.env);
    const pendentes = await livro.pendentesDe(peca);
    const anuladas = [];
    const pagas = [];
    let resto = pendentes.reduce((n, p) => n + p.qtd, 0);   // o que ainda conta como reservado ou vendido
    for (const { encomenda, qtd } of pendentes) {
      if (resto <= cabem) break;
      const enc = await lerEncomenda(this.env, encomenda);
      if (!enc) continue;   // um /checkout a meio: fica a contar, e o alarme do livro liberta-a à hora dela
      if (foiPaga(enc)) { pagas.push(encomenda); continue; }
      if (enc.estado !== 'pendente') { await livro.libertar(encomenda); resto -= qtd; continue; }
      const sessao = enc.stripe && enc.stripe.session_id;
      if (!sessao) continue;   // ainda sem página da Stripe (um /checkout a meio): não há nada a fechar, fica a contar
      if ((await fecharNaStripe(this.env, sessao)) === 'paga') { pagas.push(encomenda); continue; }
      const r = await alterarEncomenda(this.env, encomenda, (x) => {
        if (x.estado !== 'pendente') return { parar: true };
        mudarEstado(x, 'anulada', { por: limpar(por), nota: NOTA });
        return { anulada: true };
      });
      if (!r.anulada) {
        // Mudou entretanto: paga (fica) ou outro estado final (a reserva sai).
        if (foiPaga(r.enc)) { pagas.push(encomenda); continue; }
        await livro.libertar(encomenda);
        resto -= qtd;
        continue;
      }
      await livro.libertar(encomenda);
      resto -= qtd;
      anuladas.push(encomenda);
      try {
        await avisarUmaVez(this.env, encomenda, 'anulada', r.enc);
      } catch (e) {
        console.error('EMAIL «ANULADA» POR ENVIAR', encomenda, e && e.message);
      }
    }
    return { anuladas, pagas };
  }
}
