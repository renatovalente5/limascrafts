/* O resumo para o painel da R-Digital: totais por dia, tirados de encomendas a sério, e nada de quem comprou. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { Resumo } from '../index.js';
import { alterarEncomenda, lerEncomenda } from '../encomenda.js';
import { aplicarEvento } from '../stripe.js';
import { encomendar, envFalso, painelFalso, peca, redeFalsa } from './ajuda.mjs';
import { d1Falsa } from './d1-falsa.mjs';

const evento = (type, object) => ({ type, data: { object } });
const JULHO = { desde: '2026-07-01', ate: '2026-07-31' };

test('o resumo conta o que a Stripe cobrou e devolveu, cada valor no seu dia de Lisboa', async () => {
  const rede = redeFalsa();
  try {
    const env = envFalso({ PAINEL: painelFalso({ pecas: { prato: peca() } }), VISITAS: d1Falsa() });
    env.VISITAS.semear([{ dia: '2026-07-11', caminho: '/', origem: 'direto', pais: 'PT', paginas: 5, visitas: 3 }, { dia: '2026-07-11', caminho: '/pecas/', origem: 'google.com', pais: 'PT', paginas: 1, visitas: 1 }]);
    const { encomenda: id } = await encomendar(worker, env);
    const mudar = (em, tipo, objeto) => alterarEncomenda(env, id, (x) => { aplicarEvento(x, evento(tipo, objeto), em); return {}; }, { em });
    await mudar('2026-07-10T23:30:00.000Z', 'checkout.session.completed', { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1' });
    const enc = await lerEncomenda(env, id);
    const total = enc.total;
    await mudar('2026-07-20T10:00:00.000Z', 'charge.refunded', { payment_intent: 'pi_1', amount: total, amount_refunded: 300 });

    const r = await Resumo.totais(JULHO, env, {});
    assert.deepEqual(r.dias, [
      { dia: '2026-07-11', vendas: 1, vendido_cents: total, devolvido_cents: 0, taxas_cents: null },
      { dia: '2026-07-20', vendas: 0, vendido_cents: 0, devolvido_cents: 300, taxas_cents: 0 },
    ]);
    assert.deepEqual(r.por_tratar, [{ dia: '2026-07-11', n: 1, cents: total - 300 }]);
    assert.deepEqual(r.visitas, [{ dia: '2026-07-11', visitas: 4 }]);
    const texto = JSON.stringify(r);
    for (const x of [id, enc.cliente.nome, enc.cliente.email, enc.cliente.telefone]) assert.ok(x && !texto.includes(x), 'o resumo diz quem comprou');

    env.ENCOMENDAS_DE_TESTE = id;
    assert.deepEqual((await Resumo.totais(JULHO, env, {})).dias, [], 'uma encomenda de teste não é uma venda');
    assert.equal(Resumo.totais.length, 3, 'sem os três argumentos o Worker não dá o env');
  } finally { rede.repor(); }
});
