import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MEIOS_DE_PAGAMENTO } from '../../../src/lib/pagamentos.mjs';
import { validarPedido, ErroDoPedido, emailCanonico, chaveDoEmail, telefonePortugues, METODO_STRIPE, redeDoIp, chaveDaRede } from '../validar.js';
import { pedidoValido, clienteValido } from './ajuda.mjs';

/* O erro (campo, linha) que a validação lança, ou falha se passar. */
function recusa(corpo) {
  try { validarPedido(corpo); } catch (e) {
    assert.ok(e instanceof ErroDoPedido, `esperava um ErroDoPedido, veio ${e}`);
    return e;
  }
  return assert.fail('o pedido devia ser recusado');
}
const ue = (cliente = {}, sobre = {}) => pedidoValido({ zona: 'ue', pagamento: 'cartao', cliente: clienteValido({ cp: '28001', pais: 'ES', ...cliente }), ...sobre });

test('um pedido válido com envio para o continente', () => {
  assert.deepEqual(validarPedido(pedidoValido({ notas: '  Para oferta.  ' })), {
    lingua: 'pt',
    linhas: [{ id: 'prato', qtd: 1, opcao: null }],
    entrega: 'envio',
    zona: 'pt',
    pagamento: 'mbway',
    cliente: {
      nome: 'Ana Maria Sousa', email: 'ana.sousa@exemplo.pt', telefone: '912 345 678', morada: 'Rua das Flores, 10, 2.º Esq.',
      cp: '2735-000', localidade: 'Agualva-Cacém', pais: 'PT', nif: '123456789',
    },
    notas: 'Para oferta.',
    totalCents: 1700,
  });
});

test('o código postal: 1000–8999 no continente, 9000–9999 nas ilhas', () => {
  assert.equal(recusa(pedidoValido({ zona: 'pt', cliente: clienteValido({ cp: '9500-100' }) })).campo, 'cp');
  assert.equal(recusa(pedidoValido({ zona: 'pt', cliente: clienteValido({ cp: '0999-100' }) })).campo, 'cp');
  assert.equal(recusa(pedidoValido({ zona: 'pt', cliente: clienteValido({ cp: '2735000' }) })).campo, 'cp');
  const ilhas = validarPedido(pedidoValido({ zona: 'ilhas', cliente: clienteValido({ cp: '9500-100', pais: 'ES' }) }));
  assert.equal(ilhas.zona, 'ilhas');
  assert.equal(ilhas.cliente.pais, 'PT', 'nas ilhas o país é sempre PT, venha o que vier');
  assert.equal(recusa(pedidoValido({ zona: 'ilhas', cliente: clienteValido({ cp: '4700-123' }) })).campo, 'cp');
});

test('na UE: um país da lista, nunca PT nem GB, e o código postal livre até 12', () => {
  assert.equal(recusa(ue({ pais: 'PT' })).campo, 'pais');
  assert.equal(recusa(ue({ pais: 'GB' })).campo, 'pais');
  assert.equal(recusa(ue({ pais: null })).campo, 'pais');
  const ok = validarPedido(ue({ pais: 'es' }));
  assert.equal(ok.cliente.pais, 'ES');
  assert.equal(ok.cliente.cp, '28001');
  assert.equal(validarPedido(ue({ cp: 'ABCD EFG-123' })).cliente.cp.length, 12, 'com 12 passa');
  assert.equal(recusa(ue({ cp: 'ABCD EFGH-123' })).campo, 'cp', 'com 13 não');
  assert.equal(recusa(ue({ cp: '28001!' })).campo, 'cp');
});

test('no atelier não se pede morada, e a que vier não fica', () => {
  const r = validarPedido(pedidoValido({ entrega: 'atelier', zona: 'pt', cliente: clienteValido({ morada: '', cp: '9999', localidade: 'x', pais: 'ES' }) }));
  assert.equal(r.entrega, 'atelier');
  assert.equal(r.zona, null);
  assert.deepEqual([r.cliente.morada, r.cliente.cp, r.cliente.localidade, r.cliente.pais], [null, null, null, null]);
  assert.equal(r.cliente.nome, 'Ana Maria Sousa');
  assert.equal(recusa(pedidoValido({ entrega: 'correio' })).campo, 'entrega');
  assert.equal(recusa(pedidoValido({ zona: 'mundo' })).campo, 'zona');
});

test('a morada e a localidade têm limites', () => {
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ morada: 'Rua' }) })).campo, 'morada');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ morada: 'R'.repeat(201) }) })).campo, 'morada');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ localidade: 'X' }) })).campo, 'localidade');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ localidade: 'L'.repeat(81) }) })).campo, 'localidade');
});

test('o nome, o email e o telefone', () => {
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ nome: ' A ' }) })).campo, 'nome');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ nome: 'N'.repeat(81) }) })).campo, 'nome');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ email: 'ana@' }) })).campo, 'email');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ email: `${'a'.repeat(110)}@exemplo.pt` }) })).campo, 'email');
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ email: '  Ana.Sousa@Exemplo.PT ' }) })).cliente.email, 'ana.sousa@exemplo.pt');
  assert.equal(recusa(pedidoValido({ pagamento: 'cartao', cliente: clienteValido({ telefone: '91234567' }) })).campo, 'telefone');
  for (const telefone of ['912-345-678', '(+351) 912.345.678', '+49 (0)30 1234567', '(91) 2345678']) {
    assert.equal(validarPedido(pedidoValido({ pagamento: 'cartao', cliente: clienteValido({ telefone }) })).cliente.telefone, telefone, telefone);
  }
  for (const telefone of ['912 345 67a', '912/345678', '912#345678', '91+2345678', '++351912345678', '+']) {
    assert.equal(recusa(pedidoValido({ pagamento: 'cartao', cliente: clienteValido({ telefone }) })).campo, 'telefone', telefone);
  }
  assert.equal(recusa(pedidoValido({ pagamento: 'cartao', cliente: clienteValido({ telefone: '1234567890123456' }) })).campo, 'telefone');
});

test('o MB WAY só com telefone português', () => {
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ telefone: '+351 912 345 678' }) })).pagamento, 'mbway');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ telefone: '+34 612 345 678' }) })).campo, 'telefone');
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ telefone: '912-345-678' }) })).pagamento, 'mbway');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ telefone: '+34 612-345-678' }) })).campo, 'telefone');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ telefone: '922 345 6789' }) })).campo, 'telefone');
  assert.equal(validarPedido(pedidoValido({ pagamento: 'cartao', cliente: clienteValido({ telefone: '+34 612 345 678' }) })).pagamento, 'cartao');
  for (const t of ['912345678', '00351 936 000 000', '+351962222222', '923456789', '912-345-678', '+351 (912) 345 678', '(+351) 912.345.678']) assert.ok(telefonePortugues(t), t);
  for (const t of ['812345678', '+34 612 345 678', '91234567', '9123456789', '']) assert.ok(!telefonePortugues(t), t);
});

test('o pagamento é um dos meios e o METODO_STRIPE tem as mesmas chaves', () => {
  assert.deepEqual(Object.keys(METODO_STRIPE).sort(), [...MEIOS_DE_PAGAMENTO].sort());
  assert.deepEqual(METODO_STRIPE, { cartao: 'card', mbway: 'mb_way', multibanco: 'multibanco' });
  assert.equal(recusa(pedidoValido({ pagamento: 'paypal' })).campo, 'pagamento');
  assert.equal(recusa(pedidoValido({ pagamento: undefined })).campo, 'pagamento');
  assert.equal(validarPedido(pedidoValido({ pagamento: 'multibanco' })).pagamento, 'multibanco');
});

test('o NIF é opcional; em Portugal, com o algarismo de controlo certo', () => {
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ nif: '' }) })).cliente.nif, null);
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ nif: undefined }) })).cliente.nif, null);
  assert.equal(validarPedido(pedidoValido({ cliente: clienteValido({ nif: '123 456 789' }) })).cliente.nif, '123456789');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ nif: '123456780' }) })).campo, 'nif');
  assert.equal(recusa(pedidoValido({ cliente: clienteValido({ nif: '12345' }) })).campo, 'nif');
  assert.equal(recusa(pedidoValido({ entrega: 'atelier', cliente: clienteValido({ nif: '123456780' }) })).campo, 'nif');
  // na UE: 4 a 20 letras e algarismos, em maiúsculas
  assert.equal(validarPedido(ue({ nif: 'esb123' })).cliente.nif, 'ESB123');
  assert.equal(validarPedido(ue({ nif: '' })).cliente.nif, null);
  assert.equal(recusa(ue({ nif: 'AB1' })).campo, 'nif');
  assert.equal(recusa(ue({ nif: 'ES-B123' })).campo, 'nif');
});

test('as notas: opcionais, até 500', () => {
  assert.equal(validarPedido(pedidoValido({ notas: '' })).notas, null);
  assert.equal(validarPedido(pedidoValido({ notas: undefined })).notas, null);
  assert.equal(validarPedido(pedidoValido({ notas: 'n'.repeat(500) })).notas.length, 500);
  assert.equal(recusa(pedidoValido({ notas: 'n'.repeat(501) })).campo, 'notas');
});

test('sem os termos aceites, não passa', () => {
  assert.equal(recusa(pedidoValido({ termos: false })).campo, 'termos');
  assert.equal(recusa(pedidoValido({ termos: 'true' })).campo, 'termos');
  assert.equal(recusa(pedidoValido({ termos: undefined })).campo, 'termos');
});

test('o total é um inteiro de 1 ou mais', () => {
  for (const total_cents of [0, -5, 17.5, '1700', null, undefined]) assert.equal(recusa(pedidoValido({ total_cents })).campo, 'total', String(total_cents));
  assert.equal(validarPedido(pedidoValido({ total_cents: 1 })).totalCents, 1);
});

test('a mesma peça com opções diferentes passa; o mesmo par (peça, opção) repete-se e recusa-se', () => {
  const l = (id, opcao) => ({ id, qtd: 1, opcao });
  assert.equal(validarPedido(pedidoValido({ linhas: [l('a', 'sol'), l('a', 'lua')] })).linhas.length, 2);
  const r = recusa(pedidoValido({ linhas: [l('a', 'sol'), l('b', null), l('a', ' sol ')] }));
  assert.deepEqual([r.campo, r.linha], ['linhas', 2]);
  assert.equal(recusa(pedidoValido({ linhas: [l('a', null), l('a', '  ')] })).linha, 1);
});

test('linhas: nem vazias, nem repetidas, nem mais de 30; quantidades de 1 a 999', () => {
  const l = (id, extra = {}) => ({ id, qtd: 1, opcao: null, ...extra });
  assert.equal(recusa(pedidoValido({ linhas: [] })).campo, 'linhas');
  assert.equal(recusa(pedidoValido({ linhas: undefined })).campo, 'linhas');
  const repetida = recusa(pedidoValido({ linhas: [l('a'), l('b'), l('a')] }));
  assert.deepEqual([repetida.campo, repetida.linha], ['linhas', 2]);
  assert.equal(recusa(pedidoValido({ linhas: Array.from({ length: 31 }, (_, i) => l(`p${i}`)) })).campo, 'linhas');
  assert.equal(validarPedido(pedidoValido({ linhas: Array.from({ length: 30 }, (_, i) => l(`p${i}`)) })).linhas.length, 30);
  for (const qtd of [0, 1000, 1.5, '2', -1, null]) {
    const e = recusa(pedidoValido({ linhas: [l('a'), l('b', { qtd })] }));
    assert.deepEqual([e.campo, e.linha], ['linhas', 1], String(qtd));
  }
  assert.equal(validarPedido(pedidoValido({ linhas: [l('a', { qtd: 999 })] })).linhas[0].qtd, 999);
  for (const id of ['', 'A', '-a', 'a b', 'a'.repeat(81), 7, null]) assert.equal(recusa(pedidoValido({ linhas: [l(id)] })).linha, 0, String(id));
  assert.equal(validarPedido(pedidoValido({ linhas: [l('a'.repeat(80))] })).linhas.length, 1);
  assert.equal(validarPedido(pedidoValido({ linhas: [l('a', { opcao: '  ' })] })).linhas[0].opcao, null);
  assert.equal(validarPedido(pedidoValido({ linhas: [l('a', { opcao: ' Azul ' })] })).linhas[0].opcao, 'Azul');
  assert.equal(recusa(pedidoValido({ linhas: [l('a', { opcao: 'o'.repeat(41) })] })).campo, 'linhas');
  assert.equal(recusa(pedidoValido({ linhas: [l('a', { opcao: 5 })] })).campo, 'linhas');
  assert.equal(recusa(pedidoValido({ linhas: ['a'] })).linha, 0);
});

test('o corpo do erro: erro, campo e linha', () => {
  const e = new ErroDoPedido('x', { campo: 'linhas', linha: 0 });
  assert.deepEqual(e.corpo, { erro: 'x', campo: 'linhas', linha: 0 });
  assert.equal(e.status, 400);
  assert.deepEqual(new ErroDoPedido('y', { status: 409 }).corpo, { erro: 'y' });
  assert.equal(new ErroDoPedido('y', { status: 409 }).status, 409);
});

test('um corpo que nem é um objeto é recusado, não rebenta', () => {
  for (const corpo of [null, undefined, 'x', 5, []]) assert.ok(recusa(corpo) instanceof ErroDoPedido);
});

test('em inglês, as frases dos erros vêm em inglês', () => {
  const pt = recusa(pedidoValido({ termos: false }));
  const en = recusa(pedidoValido({ lingua: 'en', termos: false }));
  assert.equal(pt.message, 'Aceite os termos para continuar.');
  assert.equal(en.message, 'Please accept the terms to continue.');
  assert.equal(en.campo, 'termos');
  assert.equal(recusa(pedidoValido({ lingua: 'en', cliente: clienteValido({ cp: '9500-100' }) })).message, 'Enter a mainland postcode, like 2735-000.');
  assert.equal(validarPedido(pedidoValido({ lingua: 'en' })).lingua, 'en');
  assert.equal(validarPedido(pedidoValido({ lingua: 'fr' })).lingua, 'pt');
});

test('emailCanonico e chaveDoEmail: o mesmo para Ana.Silva+loja@gmail.com e anasilva@gmail.com', async () => {
  assert.equal(emailCanonico('Ana.Silva+loja@gmail.com'), 'anasilva@gmail.com');
  assert.equal(emailCanonico('ana.silva+x@googlemail.com'), 'anasilva@gmail.com');
  assert.equal(emailCanonico('Ana.Silva+loja@exemplo.pt'), 'ana.silva@exemplo.pt', 'fora do Gmail os pontos ficam');
  const a = await chaveDoEmail('Ana.Silva+loja@gmail.com');
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, await chaveDoEmail('anasilva@gmail.com'));
  assert.notEqual(a, await chaveDoEmail('ana.silva@exemplo.pt'));
});

test('redeDoIp: o IPv4 inteiro; o IPv6 pela rede /64, escrito de qualquer forma; o resto, null', () => {
  assert.equal(redeDoIp('198.51.100.7'), '198.51.100.7');
  assert.equal(redeDoIp('::ffff:198.51.100.7'), '198.51.100.7');
  assert.equal(redeDoIp('2001:DB8:1:2:3:4:5:6'), '2001:db8:1:2::/64');
  // a mesma rede com os zeros encolhidos («::») de formas diferentes
  assert.equal(redeDoIp('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(redeDoIp('2001:0db8:0000:0000:ffff::2'), '2001:db8:0:0::/64');
  assert.equal(redeDoIp('2001:db8:0:0:1::'), '2001:db8:0:0::/64');
  for (const mau of ['desconhecido', '', null, '1:2:3::4::5', '1:2:3:4:5:6:7:8:9', '2001:db8::zz']) assert.equal(redeDoIp(mau), null, String(mau));
});

test('chaveDaRede: um resumo da rede (o IP não se guarda); a mesma rede, a mesma chave; sem rede, null', async () => {
  const a = await chaveDaRede('2001:db8:5:6::1');
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(await chaveDaRede('2001:db8:5:6:ffff::9'), a);
  assert.notEqual(await chaveDaRede('2001:db8:5:7::1'), a);
  assert.notEqual(await chaveDaRede('198.51.100.7'), await chaveDaRede('198.51.100.8'));
  assert.equal(await chaveDaRede('desconhecido'), null);
});
