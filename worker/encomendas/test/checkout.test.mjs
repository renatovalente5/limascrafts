/* O POST /checkout de ponta a ponta: as contas com o stock do main, o 409 dos preços, as reservas do livro, o Multibanco
   por pagar, a sessão da Stripe, as falhas (o painel, a Stripe, o objeto), o travão, o CORS e a língua dos erros. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { RE_ID, RE_CHAVE, lerEncomenda } from '../encomenda.js';
import { expiraEmDaSessao } from '../stripe.js';
import { contasDoPedido } from '../../../src/lib/portes.mjs';
import { lojaDeEnsaio, envFalso, redeFalsa, painelFalso, peca, PORTES, pedir, pedidoValido, clienteValido, livroDeEnsaio, ORIGEM } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const LINHAS = [{ id: 'prato', qtd: 1, opcao: null }];
const cenario = (pecas = { prato: peca({ preco: 12 }) }, extra = {}) => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  return envFalso({ PAINEL: painelFalso({ pecas, portes: PORTES }), ...extra });
};
const enviar = (env, sobre = {}, cabecalhos = {}) => pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(sobre), cabecalhos });
const MAIS_TARDE = () => Date.now() + 3600_000;
/* As falhas esperadas escrevem no console.error do Worker: apanham-se (e vêem-se onde interessa). */
const silenciar = (t) => t.mock.method(console, 'error', () => {});
const mensagens = (erros) => erros.mock.calls.map((c) => String(c.arguments[0]));

test('preços mudados: 409 com os valores do main, e o 2.º pedido com esse total passa', async () => {
  rede = redeFalsa({ loja: lojaDeEnsaio() });
  const env = envFalso({ PAINEL: painelFalso({ pecas: { prato: peca({ preco: 15 }) }, portes: PORTES }) });
  const linhas = [{ id: 'prato', qtd: 1, opcao: null }];
  const r1 = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ linhas, total_cents: 1700 }) });
  assert.equal(r1.status, 409);
  assert.equal(r1.json.motivo, 'precos');
  assert.match(r1.json.erro, /^Os preços mudaram entretanto\./);
  assert.deepEqual(r1.json.linhas, [{ id: 'prato', preco: 15 }]);
  assert.equal(r1.json.portes_cents, 500);
  assert.equal(r1.json.total_cents, 2000);
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato, undefined, 'um 409 dos preços não reserva nada');
  const r2 = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido({ linhas, total_cents: r1.json.total_cents }) });
  assert.equal(r2.status, 200);
});

test('a resposta: o número, a chave, o endereço da Stripe e o total', async () => {
  const env = cenario();
  const r = await enviar(env);
  assert.equal(r.status, 200, r.texto);
  assert.deepEqual(Object.keys(r.json).sort(), ['chave', 'encomenda', 'total_cents', 'url']);
  assert.match(r.json.encomenda, RE_ID);
  assert.match(r.json.chave, RE_CHAVE);
  assert.equal(r.json.total_cents, 1700);
  assert.match(r.json.url, /^https:\/\/checkout\.stripe\.com\//);
  // a encomenda ficou gravada, pendente, com a sessão; o KV leva o índice da sessão; o livro tem a reserva
  const enc = await lerEncomenda(env, r.json.encomenda);
  assert.equal(enc.estado, 'pendente');
  assert.equal(enc.total, 1700);
  assert.equal(enc.chave, r.json.chave);
  const sessao = enc.stripe.session_id;
  assert.ok(rede.stripe.sessoes.has(sessao));
  assert.equal(await env.ORDERS.get(`session:${sessao}`), r.json.encomenda);
  // a reserva acaba 5 min depois do expires_at que a Stripe recebeu (o que se pagou nos últimos segundos ainda tem a peça)
  const pedidoDaSessao = rede.stripe.pedidos.find((p) => p.caminho === '/checkout/sessions');
  const expiraEm = Number(pedidoDaSessao.params.get('expires_at'));
  assert.equal(expiraEm, expiraEmDaSessao(enc), 'o criarSessao usa a função exportada');
  const estado = await livroDeEnsaio(env).estado(['prato']);
  assert.deepEqual(estado, { prato: { reservadas: 1, vendidas: 0, ate: expiraEm * 1000 + 300_000, multibanco: false } });
  assert.deepEqual(env.PAINEL.chamadas.map((c) => c.metodo), ['lerStock']);
  assert.deepEqual(env.PAINEL.chamadas[0].args, [['prato'], { ramo: 'main' }]);
});

test('o total do servidor é o contasDoPedido com os preços e os pesos do main, não os do site', async () => {
  const env = cenario({ prato: peca({ preco: 20, peso: 1500, maximo: 2 }) });
  const esperado = contasDoPedido(PORTES, [{ preco: 20, peso: 1500, qtd: 2 }], 'envio', 'pt');
  assert.equal(esperado.total, 4900);
  const linhas = [{ id: 'prato', qtd: 2, opcao: null }];
  const errado = await enviar(env, { linhas, total_cents: 1700 });
  assert.equal(errado.status, 409);
  assert.equal(errado.json.total_cents, esperado.total);
  const r = await enviar(env, { linhas, total_cents: esperado.total });
  assert.equal(r.status, 200, r.texto);
  const enc = await lerEncomenda(env, r.json.encomenda);
  assert.deepEqual([enc.subtotal, enc.portes, enc.total], [esperado.subtotal, esperado.portes, esperado.total]);
  assert.deepEqual(enc.linhas.map((l) => [l.preco, l.peso, l.qtd]), [[2000, 1500, 2]]);
  // no ateliê não há portes
  const env2 = cenario({ prato: peca({ preco: 20, peso: 1500 }) });
  const at = await enviar(env2, { entrega: 'atelier', zona: null, total_cents: 2000 });
  assert.equal(at.status, 200, at.texto);
  assert.equal((await lerEncomenda(env2, at.json.encomenda)).portes, 0);
});

test('uma peça que o main já não tem à venda, ou apagada (null): 409 fora-de-venda com a linha', async () => {
  for (const pecas of [{ prato: peca({ estado: 'esgotada' }), copo: peca({ nome: 'Copo' }) }, { copo: peca({ nome: 'Copo' }) }]) {
    const env = cenario(pecas);
    const linhas = [{ id: 'copo', qtd: 1, opcao: null }, { id: 'prato', qtd: 1, opcao: null }];
    const r = await enviar(env, { linhas });
    assert.equal(r.status, 409);
    assert.equal(r.json.motivo, 'fora-de-venda');
    assert.equal(r.json.linha, 1);
    assert.equal(r.json.erro, pecas.prato ? 'Prato já não está à venda.' : 'Esta peça já não está à venda.');
    assert.deepEqual(await livroDeEnsaio(env).estado(['prato', 'copo']), {}, 'nada fica reservado');
    assert.equal(rede.stripe.pedidos.length, 0);
    rede.repor();
  }
});

test('uma quantidade acima do máximo: 409 quantidade; uma opção que a peça não tem: 400 linhas', async () => {
  const env = cenario({ prato: peca({ maximo: 2, opcoes: { rotulo: 'Forma', valores: [{ id: 'redondo' }, { id: 'estrela' }] } }) });
  const q = await enviar(env, { linhas: [{ id: 'prato', qtd: 3, opcao: 'redondo' }] });
  assert.equal(q.status, 409);
  assert.equal(q.json.motivo, 'quantidade');
  assert.equal(q.json.linha, 0);
  const o = await enviar(env, { linhas: [{ id: 'prato', qtd: 1, opcao: 'quadrado' }] });
  assert.equal(o.status, 400);
  assert.equal(o.json.campo, 'linhas');
  assert.equal(o.json.linha, 0);
  assert.equal(o.json.erro, 'A opção escolhida para Prato não existe.');
  const sem = await enviar(env, { linhas: [{ id: 'prato', qtd: 1, opcao: 'estrela' }], total_cents: 1700 });
  assert.equal(sem.status, 200, sem.texto);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']).then((e) => e.prato.reservadas), 1);
});

const OPCOES = { rotulo: 'Forma', valores: [{ id: 'sol' }, { id: 'lua' }] };

test('opção: a peça com opções exige uma delas; a peça sem opções exige opcao null (400 linhas)', async () => {
  const env = cenario({ prato: peca({ opcoes: OPCOES }), copo: peca({ nome: 'Copo' }) });
  const sem = await enviar(env, { linhas: [{ id: 'prato', qtd: 1, opcao: null }] });
  assert.deepEqual([sem.status, sem.json.campo, sem.json.linha], [400, 'linhas', 0]);
  assert.equal(sem.json.erro, 'Escolha uma opção para Prato.');
  const en = await enviar(env, { lingua: 'en', linhas: [{ id: 'prato', qtd: 1, opcao: null }] });
  assert.equal(en.json.erro, 'Choose an option for Plate.');
  const dela = await enviar(env, { linhas: [{ id: 'copo', qtd: 1, opcao: null }, { id: 'prato', qtd: 1, opcao: 'sol' }], total_cents: 3100 });
  assert.equal(dela.status, 200, dela.texto);
  const env2 = cenario({ copo: peca({ nome: 'Copo' }) });
  const a = await enviar(env2, { linhas: [{ id: 'copo', qtd: 1, opcao: 'sol' }] });
  assert.deepEqual([a.status, a.json.campo, a.json.linha], [400, 'linhas', 0]);
  assert.deepEqual(await livroDeEnsaio(env2).estado(['copo']), {});
});

test('a mesma peça em duas linhas (opções diferentes): o total da peça conta contra o máximo', async () => {
  const duas = (a, b) => [{ id: 'prato', qtd: a, opcao: 'sol' }, { id: 'prato', qtd: b, opcao: 'lua' }];
  const env = cenario({ prato: peca({ maximo: 2, opcoes: OPCOES }) });
  const demais = await enviar(env, { linhas: duas(2, 1) });
  assert.equal(demais.status, 409);
  assert.equal(demais.json.motivo, 'quantidade');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  const cabe = await enviar(env, { linhas: duas(1, 1), total_cents: 3100 });
  assert.equal(cabe.status, 200, cabe.texto);
  assert.equal((await livroDeEnsaio(env).estado(['prato'])).prato.reservadas, 2);
  assert.deepEqual(env.PAINEL.chamadas.at(-1).args[0], ['prato'], 'o lerStock recebe cada peça uma só vez');
});

test('não dá para pagar (sem peso, e o envio não se calcula): 409 portes', async () => {
  const env = cenario({ prato: peca({ peso: null }) });
  const r = await enviar(env);
  assert.equal(r.status, 409);
  assert.equal(r.json.motivo, 'portes');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
});

test('o painel não responde: 503 «Não consegui confirmar as peças. Tente daqui a pouco.» e o livro fica vazio', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  env.PAINEL.falhas.lerStock = true;
  const r = await enviar(env);
  assert.equal(r.status, 503);
  assert.deepEqual(r.json, { erro: 'Não consegui confirmar as peças. Tente daqui a pouco.' });
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(rede.stripe.pedidos.length, 0);
  assert.match(mensagens(erros)[0], /^stock por ler/);
});

test('o painel que não responde nunca: ao fim de 3 s, 503', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let chamado = false;
  let respondeu = false;
  env.PAINEL.lerStock = () => { chamado = true; return new Promise(() => {}); };
  const pedido = enviar(env).then((r) => { respondeu = true; return r; });
  while (!chamado) await new Promise((r) => setImmediate(r));
  t.mock.timers.tick(2999);
  await new Promise((r) => setImmediate(r));
  assert.equal(respondeu, false, 'ainda dentro dos 3 s');
  t.mock.timers.tick(1);
  const r = await pedido;
  assert.equal(r.status, 503);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.ok(mensagens(erros).some((m) => /^stock por ler/.test(m)));
});

test('sem a chave da Stripe, ou sem o loja.json: 503, sem ler o stock', async (t) => {
  const erros = silenciar(t);
  const env = cenario({}, { STRIPE_SECRET_KEY: '' });
  assert.equal((await enviar(env)).status, 503);
  rede.repor();
  rede = redeFalsa({ loja: null });
  const env2 = envFalso({ PAINEL: painelFalso({ pecas: { prato: peca() } }) });
  assert.equal((await enviar(env2)).status, 503);
  assert.equal(env2.PAINEL.chamadas.length, 0);
  assert.match(mensagens(erros)[0], /^loja\.json por ler/);
});

test('duas compras da mesma peça única: a segunda leva 409 reservada, com o ate', async () => {
  const env = cenario();
  const a = await enviar(env, { cliente: clienteValido({ email: 'ana@exemplo.pt' }) });
  assert.equal(a.status, 200);
  const reservada = (await livroDeEnsaio(env).estado(['prato'])).prato.ate;
  const b = await enviar(env, { cliente: clienteValido({ email: 'rui@exemplo.pt' }) });
  assert.equal(b.status, 409);
  assert.equal(b.json.motivo, 'reservada');
  assert.equal(b.json.ate, new Date(reservada).toISOString());
  assert.equal(b.json.linha, 0);
  assert.equal(b.json.erro, 'Prato: esta peça está reservada neste momento.');
  assert.equal(rede.stripe.sessoes.size, 1, 'a segunda não abre sessão');
});

test('o livro recebe as linhas, o noMain do main e o lidoEm de ANTES de ler o stock', async () => {
  const env = cenario({ prato: peca({ maximo: 2 }) });
  const livro = livroDeEnsaio(env);
  const instancia = env.STOCK.instancias.get('loja');
  const recebidas = [];
  const reservar = instancia.reservar.bind(instancia);
  instancia.reservar = (args) => { recebidas.push(args); return reservar(args); };
  let leuStockEm = 0;
  const lerStock = env.PAINEL.lerStock.bind(env.PAINEL);
  env.PAINEL.lerStock = async (...a) => { leuStockEm = Date.now(); await new Promise((r) => setTimeout(r, 25)); return lerStock(...a); };
  const antes = Date.now();
  const r = await enviar(env, { linhas: [{ id: 'prato', qtd: 2, opcao: null }], total_cents: 3100, pagamento: 'cartao' });
  assert.equal(r.status, 200, r.texto);
  assert.equal(recebidas.length, 1);
  const [a] = recebidas;
  assert.deepEqual(a.linhas, [{ peca: 'prato', qtd: 2 }]);
  assert.deepEqual(a.noMain, { prato: 2 });
  assert.equal(a.encomenda, r.json.encomenda);
  assert.equal(a.metodo, 'cartao');
  assert.match(a.email, /^[0-9a-f]{64}$/);
  assert.ok(a.lidoEm >= antes && a.lidoEm <= leuStockEm, 'o lidoEm é anterior à leitura do stock');
  const expiraEm = Number(rede.stripe.pedidos.find((p) => p.caminho === '/checkout/sessions').params.get('expires_at'));
  assert.equal(a.ate, (expiraEm + 300) * 1000, 'cinco minutos depois do fim da sessão');
  assert.equal((await livro.estado(['prato'])).prato.reservadas, 2);
});

/* Um livro que guarda a reserva e depois atira (a resposta perdeu-se, o objeto reiniciou): `quais` diz quais chamadas atiram. */
function livroQueAtira(env, quais) {
  const instancia = env.STOCK.instancias.get('loja');
  const original = instancia.reservar.bind(instancia);
  let n = 0;
  instancia.reservar = async (args) => {
    const r = await original(args);
    if (quais.includes(++n)) throw new Error('a resposta perdeu-se');
    return r;
  };
}

test('o reservar atira depois de guardar: a reserva desta encomenda sai e a pessoa pode tentar outra vez', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  livroDeEnsaio(env);
  livroQueAtira(env, [1]);
  const r = await enviar(env, { cliente: clienteValido({ email: 'ana@exemplo.pt' }) });
  assert.equal(r.status, 500);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {}, 'nenhuma reserva fantasma');
  assert.equal(rede.stripe.pedidos.length, 0);
  assert.match(mensagens(erros).join('\n'), /erro não previsto/);
  assert.equal((await enviar(env, { cliente: clienteValido({ email: 'ana@exemplo.pt' }) })).status, 200, 'a repetição passa');
});

test('o 2.º reservar (depois de desistir do Multibanco sem referência) atira: também se liberta', async (t) => {
  silenciar(t);
  const env = cenario({ prato: peca(), copo: peca({ nome: 'Copo' }) });
  livroDeEnsaio(env);
  const mb = (id) => enviar(env, { pagamento: 'multibanco', linhas: [{ id, qtd: 1, opcao: null }] });
  assert.equal((await mb('prato')).status, 200);
  livroQueAtira(env, [2]);   // contam-se daqui: a 1.ª é a do copo (recusada: Multibanco aberto), a 2.ª a repetida, que guarda e atira
  const r = await mb('copo');
  assert.equal(r.status, 500);
  assert.equal((await livroDeEnsaio(env).estado(['copo'])).copo, undefined);
});

test('uma peça já vendida (por gravar no painel): 409 vendida', async () => {
  const env = cenario();
  const livro = livroDeEnsaio(env);
  await livro.vender('LC-20261201-ZZZZZZ', [{ peca: 'prato', qtd: 1 }]);
  const r = await enviar(env);
  assert.equal(r.status, 409);
  assert.equal(r.json.motivo, 'vendida');
  assert.equal(r.json.linha, 0);
  assert.equal(r.json.erro, 'Prato: esta peça acabou de ser vendida.');
  assert.ok('ate' in r.json && r.json.ate === null, 'a vendida leva ate: null');
  assert.equal(rede.stripe.pedidos.length, 0);
});

test('Multibanco com uma referência por pagar no mesmo email: 409 multibanco; com cartão, passa', async () => {
  const env = cenario({ prato: peca(), copo: peca({ nome: 'Copo' }) });
  const mb = (id, sobre = {}) => enviar(env, { pagamento: 'multibanco', linhas: [{ id, qtd: 1, opcao: null }], cliente: clienteValido({ email: 'Ana.Sousa+x@exemplo.pt' }), ...sobre });
  const a = await mb('prato');
  assert.equal(a.status, 200, a.texto);
  await livroDeEnsaio(env).estender(a.json.encomenda, MAIS_TARDE());
  const b = await mb('copo');
  assert.equal(b.status, 409);
  assert.equal(b.json.motivo, 'multibanco');
  assert.equal(b.json.erro, 'Já tem uma referência Multibanco por pagar. Pague essa primeiro, ou escolha outro meio.');
  assert.equal((await livroDeEnsaio(env).estado(['copo'])).copo, undefined);
  const c = await mb('copo', { pagamento: 'cartao' });
  assert.equal(c.status, 200, c.texto);
});

test('Multibanco aberto sem referência noutro separador: a sessão antiga expira, a encomenda antiga fica expirou e a nova passa', async () => {
  const env = cenario({ prato: peca(), copo: peca({ nome: 'Copo' }) });
  const mb = (id) => enviar(env, { pagamento: 'multibanco', linhas: [{ id, qtd: 1, opcao: null }], cliente: clienteValido({ email: 'ana@exemplo.pt' }) });
  const a = await mb('prato');
  const antiga = (await lerEncomenda(env, a.json.encomenda)).stripe.session_id;
  const b = await mb('copo');
  assert.equal(b.status, 200, b.texto);
  assert.equal(rede.stripe.sessoes.get(antiga).status, 'expired');
  const velha = await lerEncomenda(env, a.json.encomenda);
  assert.equal(velha.estado, 'expirou');
  assert.equal(velha.historico.at(-1).por, 'cliente');
  assert.deepEqual(Object.keys(await livroDeEnsaio(env).estado(['prato', 'copo'])), ['copo']);
  assert.equal(env.EMAIL.enviados.length, 0);
});

test('Multibanco aberto sem referência, mas a outra encomenda ainda não está gravada: nada se liberta e a resposta é 409 multibanco', async () => {
  const env = cenario();
  await livroDeEnsaio(env).reservar({ encomenda: 'LC-20261201-AAAAAA', linhas: [{ peca: 'copo', qtd: 1 }], noMain: { copo: 1 }, ate: MAIS_TARDE(), metodo: 'multibanco', email: await (await import('../validar.js')).chaveDoEmail('ana.sousa@exemplo.pt'), lidoEm: Date.now() });
  const r = await enviar(env, { pagamento: 'multibanco' });
  assert.equal(r.status, 409);
  assert.equal(r.json.motivo, 'multibanco');
  assert.deepEqual(Object.keys(await livroDeEnsaio(env).estado(['copo', 'prato'])), ['copo'], 'a reserva da outra continua');
  assert.equal(rede.stripe.pedidos.length, 0);
});

test('a sessão da Stripe falha: 502, e a reserva sai', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  rede.stripe.falhas.sessao = () => Response.json({ error: { message: 'em baixo' } }, { status: 500 });
  const r = await enviar(env);
  assert.equal(r.status, 502);
  assert.equal(typeof r.json.erro, 'string');
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.equal(rede.stripe.pedidos.filter((p) => p.caminho === '/checkout/sessions').length, 1, 'sem repetir');
  assert.deepEqual([...env.ORDERS.dados.keys()].filter((k) => k.startsWith('order:')), []);
  assert.match(mensagens(erros)[0], /^a Stripe não abriu a sessão/);
  // com a Stripe de volta, a mesma peça já se compra
  rede.stripe.falhas.sessao = null;
  assert.equal((await enviar(env)).status, 200);
});

test('gravar a encomenda falha: 503, a sessão expira e a reserva sai', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  env.ENCOMENDA.antes = (nome, corpo) => { if (corpo.op === 'gravar') throw new Error('o objeto está em baixo'); };
  const r = await enviar(env);
  assert.equal(r.status, 503);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  const [sessao] = [...rede.stripe.sessoes.values()];
  assert.equal(sessao.status, 'expired');
  assert.match(mensagens(erros)[0], /^ENCOMENDA NÃO GRAVADA/);
});

test('o travão: 5 por minuto por IP (a Cloudflare), e o de memória trava ao 11.º pedido do mesmo IP', async (t) => {
  const erros = silenciar(t);
  rede = redeFalsa();
  const env = envFalso({ TRAVAO_CHECKOUT: { limit: async () => ({ success: false }) } });
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido() });
  assert.equal(r.status, 429);
  assert.deepEqual(r.json, { erro: 'Foram muitos pedidos seguidos. Espere um minuto e tente outra vez.' });
  assert.equal(rede.stripe.pedidos.length, 0);
  assert.equal(env.PAINEL.chamadas.length, 0);

  const avariado = envFalso({ TRAVAO_CHECKOUT: { limit: async () => { throw new Error('em baixo'); } } });
  const estados = [];
  for (let i = 0; i < 11; i++) {
    estados.push((await pedir(worker, avariado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '2001:db8:1:2:3:4:5:6' } })).status);
  }
  assert.deepEqual(estados, [...Array(10).fill(400), 429]);
  assert.equal((await pedir(worker, avariado, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { 'CF-Connecting-IP': '2001:db8:1:2:ffff::1' } })).status, 429, 'a rede /64 conta junta');
  const chaves = [];
  const contado = envFalso({ TRAVAO_CHECKOUT: { limit: async ({ key }) => { chaves.push(key); return { success: true }; } } });
  await pedir(worker, contado, 'POST', '/checkout', { corpo: {}, cabecalhos: { 'CF-Connecting-IP': '2001:DB8:1:2:3:4:5:6' } });
  await pedir(worker, contado, 'POST', '/checkout', { corpo: {}, cabecalhos: { 'CF-Connecting-IP': '198.51.100.7' } });
  assert.deepEqual(chaves, ['checkout:2001:db8:1:2::/64', 'checkout:198.51.100.7']);
  assert.ok(erros.mock.callCount() > 0 && mensagens(erros).every((m) => /^travão da Cloudflare falhou/.test(m)));
});

test('o corpo: demasiado grande 413, JSON inválido 400, e a validação 400 com o campo', async () => {
  const env = cenario();
  assert.equal((await pedir(worker, env, 'POST', '/checkout', { corpo: 'x'.repeat(70_000) })).status, 413);
  assert.equal((await pedir(worker, env, 'POST', '/checkout', { corpo: '{não é json' })).status, 400);
  const r = await enviar(env, { termos: false });
  assert.equal(r.status, 400);
  assert.equal(r.json.campo, 'termos');
  assert.equal(env.PAINEL.chamadas.length, 0, 'um pedido inválido não lê o stock');
});

test('CORS: só a origem do site; OPTIONS nas rotas públicas; outra origem 403; sem Origin segue sem cabeçalhos', async () => {
  const env = cenario({}, { ALLOWED_ORIGINS: `${ORIGEM}, http://127.0.0.1:8957` });
  for (const rota of ['/checkout', '/disponivel', '/encomenda', '/encomenda/desistir']) {
    const o = await pedir(worker, env, 'OPTIONS', rota, { cabecalhos: { Origin: ORIGEM } });
    assert.equal(o.status, 204, rota);
    assert.equal(o.headers.get('Access-Control-Allow-Origin'), ORIGEM);
    assert.equal(o.headers.get('Access-Control-Allow-Methods'), 'GET, POST, OPTIONS');
    assert.equal(o.headers.get('Vary'), 'Origin');
  }
  const local = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: 'http://127.0.0.1:8957' } });
  assert.equal(local.headers.get('Access-Control-Allow-Origin'), 'http://127.0.0.1:8957');
  const fora = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: 'https://outro.exemplo' } });
  assert.equal(fora.status, 403);
  assert.equal(fora.headers.get('Access-Control-Allow-Origin'), null);
  const semOrigem = await pedir(worker, env, 'GET', '/');
  assert.deepEqual(semOrigem.json, { ok: true, servico: 'limascrafts-encomendas' });
  assert.equal(semOrigem.headers.get('Access-Control-Allow-Origin'), null);
  const erro = await pedir(worker, env, 'POST', '/checkout', { corpo: { linhas: [] }, cabecalhos: { Origin: ORIGEM } });
  assert.equal(erro.headers.get('Access-Control-Allow-Origin'), ORIGEM, 'os erros também levam o CORS');
  assert.equal((await pedir(worker, env, 'GET', '/checkout')).status, 405);
  assert.equal((await pedir(worker, env, 'GET', '/nada')).status, 404);
});

test('um erro não previsto: 500 com a frase e o CORS, sem rebentar', async (t) => {
  const erros = silenciar(t);
  const env = cenario();
  env.ENCOMENDA.antes = () => { throw new Error('rebentou'); };
  const r = await pedir(worker, env, 'POST', '/checkout', { corpo: pedidoValido(), cabecalhos: { Origin: ORIGEM } });
  assert.equal(r.status, 500);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGEM);
  assert.deepEqual(await livroDeEnsaio(env).estado(['prato']), {});
  assert.match(mensagens(erros)[0], /^erro não previsto/);
});

test('em inglês: as frases dos erros em inglês', async (t) => {
  silenciar(t);
  const dePeca = (sobre) => ({ lingua: 'en', ...sobre });
  let env = cenario({ prato: peca({ estado: 'esgotada' }) });
  let r = await enviar(env, dePeca({}));
  assert.equal(r.json.erro, 'Plate is no longer for sale.');

  env = cenario({ prato: peca({ preco: 15 }) });
  r = await enviar(env, dePeca({}));
  assert.match(r.json.erro, /^Prices have changed in the meantime\./);

  env = cenario();
  env.PAINEL.falhas.lerStock = true;
  r = await enviar(env, dePeca({}));
  assert.equal(r.json.erro, 'I could not confirm the items. Please try again shortly.');

  env = cenario();
  await enviar(env, dePeca({ cliente: clienteValido({ email: 'ana@exemplo.pt' }) }));
  r = await enviar(env, dePeca({ cliente: clienteValido({ email: 'rui@exemplo.pt' }) }));
  assert.equal(r.json.motivo, 'reservada');
  assert.equal(r.json.erro, 'Plate: this item is reserved at the moment.');

  env = cenario();
  r = await enviar(env, dePeca({ linhas: [] }));
  assert.equal(r.json.erro, 'Your basket is empty.');
});

test('a mesma rede com 3 encomendas por pagar: a 4.ª leva 409 limite, sem abrir página na Stripe; o mesmo /64 conta junto; outra rede passa', async () => {
  const env = cenario({ a: peca(), b: peca(), c: peca(), d: peca() });
  const de = (ip, id, sobre = {}) => enviar(env, { linhas: [{ id, qtd: 1, opcao: null }], ...sobre }, { 'CF-Connecting-IP': ip });
  assert.equal((await de('2001:db8:5:6::1', 'a')).status, 200);
  assert.equal((await de('2001:db8:5:6::2', 'b')).status, 200);
  assert.equal((await de('2001:db8:5:6:ffff::3', 'c')).status, 200);
  const r = await de('2001:db8:5:6::4', 'd');
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, { erro: 'Já tem várias encomendas por pagar. Pague uma delas primeiro, ou escreva-me.', motivo: 'limite' });
  assert.equal(rede.stripe.sessoes.size, 3, 'a 4.ª nem abre página na Stripe');
  assert.equal((await de('2001:db8:5:6::4', 'd', { lingua: 'en' })).json.erro, 'You already have several orders waiting to be paid. Please pay one of them first, or write to me.');
  assert.equal((await de('198.51.100.9', 'd')).status, 200, 'outra rede');
});

test('21 peças diferentes de uma vez: 409 limite com a frase das peças a mais (PT e EN)', async () => {
  const pecas = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`p${i}`, peca()]));
  const env = cenario(pecas);
  const pedido = (lingua) => ({ lingua, entrega: 'atelier', zona: null, linhas: Object.keys(pecas).map((id) => ({ id, qtd: 1, opcao: null })), total_cents: 21 * 1200 });
  let r = await enviar(env, pedido('pt'), { 'CF-Connecting-IP': '198.51.100.20' });
  assert.equal(r.status, 409, r.texto);
  assert.deepEqual(r.json, { erro: 'São peças a mais para pagar no site de uma só vez. Escreva-me e eu ajudo.', motivo: 'limite' });
  r = await enviar(env, pedido('en'), { 'CF-Connecting-IP': '198.51.100.21' });
  assert.equal(r.json.erro, 'That’s too many pieces to pay for on the site at once. Write to me and I’ll help.');
  assert.equal(rede.stripe.sessoes.size, 0);
});
