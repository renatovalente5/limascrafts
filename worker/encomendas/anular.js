/* ANULAR UMA ENCOMENDA POR PAGAR: o que o `anularPendentesDe` (a peça vendida fora do site) e o botão «Anular» do ecrã
 * «Encomendas» fazem às pendentes. Só se anula com a certeza de que a Stripe fechou a página de pagamento; se a Stripe
 * deixa isso por saber, atira-se o erro e não se grava nada. Uma encomenda paga nunca se anula por aqui. */
import { livroDe } from './objecto.js';
import { lerEncomenda, alterarEncomenda, mudarEstado, foiPaga } from './encomenda.js';
import { fecharPagamento } from './stripe.js';
import { avisarUmaVez } from './webhook.js';

/* → 'anulada' | 'paga' (a Stripe ou o histórico dizem que foi paga: fica) | 'ja-nao-pendente' (estava noutro estado:
   só se liberta a reserva) | 'sem-pagina' (o /checkout ainda vai a meio: nada a fechar, a reserva fica) | 'nao-existe'.
   `saida`, se vier, recebe `email` com o que o avisarUmaVez devolveu (o ecrã mostra-o). */
export async function anularPendente(env, id, { por, nota = '', origem, saida } = {}) {
  const livro = livroDe(env);
  const enc = await lerEncomenda(env, id);
  if (!enc) return 'nao-existe';   // um /checkout a meio: fica a contar, e o alarme do livro liberta-a à hora dela
  if (foiPaga(enc)) return 'paga';
  if (enc.estado !== 'pendente') { await livro.libertar(id); return 'ja-nao-pendente'; }
  const sessao = enc.stripe && enc.stripe.session_id;
  if (!sessao) return 'sem-pagina';
  if ((await fecharPagamento(env, sessao)) === 'paga') return 'paga';
  const r = await alterarEncomenda(env, id, (x) => {
    if (x.estado !== 'pendente') return { parar: true };
    mudarEstado(x, 'anulada', { por, nota });
    return { anulada: true };
  });
  if (!r.anulada) {
    // Mudou entretanto: paga (fica) ou outro estado final (a reserva sai).
    if (foiPaga(r.enc)) return 'paga';
    await livro.libertar(id);
    return 'ja-nao-pendente';
  }
  await livro.libertar(id);
  try {
    const email = await avisarUmaVez(env, id, 'anulada', r.enc, { origem, nota });
    if (saida) saida.email = email;
  } catch (e) {
    console.error('EMAIL «ANULADA» POR ENVIAR', id, e && e.message);
    if (saida) saida.email = 'falhou';
  }
  return 'anulada';
}
