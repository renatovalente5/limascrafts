/* OS PORTES DA LIMAS'CRAFTS, PELO PESO DA ENCOMENDA (combinados com a Clarisa a 4 dez 2026).
 *
 * Cada peça tem o seu peso, em gramas (o campo «peso» de content/pecas/<id>.json; as regras dele estão em
 * src/lib/regras.mjs). O pedido soma o peso das peças, com as quantidades, mais o da embalagem, e o peso total escolhe
 * o escalão da zona em content/portes.json: Portugal continental, Açores e Madeira, ou outro país da União Europeia.
 * Fora da UE o site não envia (ela pensa em «sob consulta»), e o Reino Unido ficou de fora a 3 dez, por causa da
 * alfândega.
 *
 * PORTES GRÁTIS (a Clarisa, 5 dez 2026: «Portes grátis para compras superiores a 60€, envios para portugal
 * continental»): uma zona com «gratis_a_partir» não cobra portes quando as peças, com as quantidades, somam esse valor
 * ou mais. Conta só o que tem preço: se as peças com preço já lá chegam, o resto não muda nada. Os portes grátis valem
 * mesmo sem o peso das peças e acima do último escalão. A soma faz-se em cêntimos.
 *
 * É um ES module puro (nenhum import, nada de node:*), porque corre em três sítios:
 *   · o gerador do site (src/build.mjs), que confere a tabela e pára se ela não tiver a forma certa;
 *   · o browser: o build.mjs escreve uma cópia sem «export» em assets/js/portes.js (window.LimasPortes), e a página do
 *     pedido usa-a para mostrar os portes antes de o pedido seguir;
 *   · mais tarde, o Worker dos pagamentos, que tem de fazer a mesma conta do lado do servidor.
 *
 * content/portes.json = {
 *   embalagem: os gramas que se somam a cada encomenda (0 enquanto não se decidir),
 *   zonas: [{ id, nome, nome_en, para, para_en, gratis_a_partir?: euros | null,
 *             escaloes: [{ ate: gramas, preco: euros | null }] }]
 * }
 *   nome  = o que aparece na escolha do pedido («Portugal continental», «Outro país da União Europeia»);
 *   para  = o que vem depois de «Portes» na conta («para Portugal continental», «para a União Europeia»).
 * Os escalões vão por ordem, e um peso cai no primeiro com «ate» maior ou igual. Um preço null quer dizer que a Clarisa
 * ainda não o deu: aí o pedido diz que os portes se confirmam na resposta, como antes.
 */

export const FICHEIRO_PORTES = 'content/portes.json';
/** O maior escalão que a tabela aceita, em gramas. */
export const LIMITE_ESCALAO = 100000;

const eObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const temTexto = (x) => typeof x === 'string' && x.trim() !== '';
const inteiroPositivo = (n) => typeof n === 'number' && Number.isInteger(n) && n > 0;
const duasCasas = (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
const RE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** O que está errado na forma da tabela (o texto do ficheiro, o objeto já lido, ou null se não existe). O gerador
 * pára em qualquer um. → [{ classe: 'bloqueia', chave, ficheiro, mensagem }] */
export function problemasDosPortes(valor) {
  const p = (chave, mensagem) => ({ classe: 'bloqueia', chave: 'portes:' + chave, ficheiro: FICHEIRO_PORTES, mensagem: mensagem });
  if (valor === null || valor === undefined) return [p('ausente', 'Falta o ficheiro dos portes.')];
  let tabela = valor;
  if (typeof valor === 'string') {
    try { tabela = JSON.parse(valor); } catch (e) { return [p('ilegivel', 'O ficheiro dos portes não se consegue ler.')]; }
  }
  if (!eObjeto(tabela)) return [p('forma', 'O ficheiro dos portes não tem a forma certa.')];
  const out = [];
  const e = tabela.embalagem;
  if (!(typeof e === 'number' && Number.isInteger(e) && e >= 0 && e <= LIMITE_ESCALAO)) {
    out.push(p('embalagem', 'O peso da embalagem tem de ser um número inteiro de gramas (0 se não conta).'));
  }
  if (!Array.isArray(tabela.zonas) || tabela.zonas.length === 0) { out.push(p('zonas', 'Faltam as zonas dos portes.')); return out; }
  const ids = new Set();
  tabela.zonas.forEach(function (z, n) {
    if (!eObjeto(z) || typeof z.id !== 'string' || !RE_ID.test(z.id)) { out.push(p('zona:' + n, 'A ' + (n + 1) + '.ª zona dos portes não tem um id válido.')); return; }
    if (ids.has(z.id)) out.push(p('zona:' + z.id + ':repetida', 'A zona «' + z.id + '» aparece duas vezes.'));
    ids.add(z.id);
    ['nome', 'nome_en', 'para', 'para_en'].forEach(function (c) {
      if (!temTexto(z[c])) out.push(p('zona:' + z.id + ':' + c, 'Falta o «' + c + '» da zona «' + z.id + '».'));
    });
    const g = z.gratis_a_partir;
    if (g !== undefined && g !== null && !(typeof g === 'number' && Number.isFinite(g) && g >= 0 && duasCasas(g))) {
      out.push(p('zona:' + z.id + ':gratis', 'O valor dos portes grátis da zona «' + z.id + '» tem de ser um número com até 2 casas decimais, ou null.'));
    }
    if (!Array.isArray(z.escaloes) || z.escaloes.length === 0) { out.push(p('zona:' + z.id + ':escaloes', 'A zona «' + z.id + '» não tem escalões.')); return; }
    let antes = 0;
    z.escaloes.forEach(function (x, i) {
      if (!eObjeto(x) || !inteiroPositivo(x.ate) || x.ate <= antes || x.ate > LIMITE_ESCALAO) {
        out.push(p('zona:' + z.id + ':escalao:' + i, 'O ' + (i + 1) + '.º escalão da zona «' + z.id + '» tem de ter um peso em gramas maior do que o do anterior.'));
        return;
      }
      antes = x.ate;
      if (x.preco !== null && !(typeof x.preco === 'number' && Number.isFinite(x.preco) && x.preco >= 0 && duasCasas(x.preco))) {
        out.push(p('zona:' + z.id + ':preco:' + i, 'O preço do ' + (i + 1) + '.º escalão da zona «' + z.id + '» tem de ser um número com até 2 casas decimais, ou null.'));
      }
    });
  });
  return out;
}

/** O peso de um pedido, em gramas: a soma de peso × quantidade, mais a embalagem. null quando alguma peça não tem
 * peso (aí os portes não se calculam). itens = [{ peso, qtd }] */
export function pesoDoPedido(itens, embalagem) {
  if (!Array.isArray(itens) || itens.length === 0) return null;
  let soma = 0;
  for (let k = 0; k < itens.length; k++) {
    const i = itens[k];
    if (!eObjeto(i) || !inteiroPositivo(i.peso) || !inteiroPositivo(i.qtd)) return null;
    soma += i.peso * i.qtd;
  }
  return soma + (Number.isInteger(embalagem) && embalagem > 0 ? embalagem : 0);
}

/** O valor das peças de um pedido, em euros: preço × quantidade das que têm preço (as outras não contam), somado em
 * cêntimos. itens = [{ preco, qtd }] */
export function somaDoPedido(itens) {
  return centimosDoPedido(itens) / 100;
}
function centimosDoPedido(itens) {
  if (!Array.isArray(itens)) return 0;
  let centimos = 0;
  for (let k = 0; k < itens.length; k++) {
    const i = itens[k];
    if (eObjeto(i) && typeof i.preco === 'number' && Number.isFinite(i.preco) && i.preco >= 0 && inteiroPositivo(i.qtd)) {
      centimos += Math.round(i.preco * 100) * i.qtd;
    }
  }
  return centimos;
}

/** Os portes de um pedido para uma zona. Os estados 'ok' e 'gratis' trazem o preço (0 nos grátis); nos outros, o
 * pedido diz que os portes se confirmam na resposta. itens = [{ peso, qtd, preco }]
 * → { estado: 'ok', preco, peso, ate } | { estado: 'gratis', preco: 0, a_partir } | { estado: 'sem-zona' }
 *   | { estado: 'sem-peso' } | { estado: 'acima', peso, maximo } | { estado: 'sem-preco', peso, ate } */
export function calcularPortes(tabela, itens, zona) {
  const zonas = eObjeto(tabela) && Array.isArray(tabela.zonas) ? tabela.zonas : [];
  const z = zonas.find(function (x) { return eObjeto(x) && x.id === zona; });
  if (!z || !Array.isArray(z.escaloes) || z.escaloes.length === 0) return { estado: 'sem-zona' };
  const g = z.gratis_a_partir;
  if (typeof g === 'number' && Number.isFinite(g) && g >= 0 && Array.isArray(itens) && itens.length > 0 &&
      centimosDoPedido(itens) >= Math.round(g * 100)) {
    return { estado: 'gratis', preco: 0, a_partir: g };
  }
  const peso = pesoDoPedido(itens, tabela.embalagem);
  if (peso === null) return { estado: 'sem-peso' };
  const x = z.escaloes.find(function (e) { return eObjeto(e) && peso <= e.ate; });
  if (!x) return { estado: 'acima', peso: peso, maximo: z.escaloes[z.escaloes.length - 1].ate };
  if (typeof x.preco !== 'number') return { estado: 'sem-preco', peso: peso, ate: x.ate };
  return { estado: 'ok', preco: x.preco, peso: peso, ate: x.ate };
}

/** A tabela tem os preços todos? */
export function tabelaCompleta(tabela) {
  return eObjeto(tabela) && Array.isArray(tabela.zonas) && tabela.zonas.length > 0 && tabela.zonas.every(function (z) {
    return eObjeto(z) && Array.isArray(z.escaloes) && z.escaloes.length > 0 && z.escaloes.every(function (e) { return eObjeto(e) && typeof e.preco === 'number'; });
  });
}

/** A conta de um pedido, em cêntimos: as peças, os portes e o total. É a mesma no browser (que a mostra) e no Worker
 * (que cobra), por isso o servidor nunca se fia no total que o browser lhe diz.
 * itens = [{ preco (euros), peso (gramas), qtd }]; entrega = 'envio' | 'atelier'; zona = o id da zona dos portes
 * (ignorada no atelier, onde não há portes).
 * → { pagavel: true, subtotal, portes, total, portesInfo } (portesInfo = o que o calcularPortes devolve, ou null no atelier)
 *   | { pagavel: false, motivo, subtotal }, com motivo = 'vazio' | 'peca-sem-preco' | 'sem-zona' | 'sem-peso' | 'acima' | 'sem-preco' */
export function contasDoPedido(tabela, itens, entrega, zona) {
  // Só contam as linhas com uma quantidade inteira de 1 para cima; as outras ignoram-se, e sem nenhuma o pedido é vazio.
  itens = Array.isArray(itens) ? itens.filter(function (i) { return eObjeto(i) && inteiroPositivo(i.qtd); }) : [];
  if (itens.length === 0) return { pagavel: false, motivo: 'vazio', subtotal: 0 };
  const subtotal = centimosDoPedido(itens);
  const semPreco = itens.some(function (i) { return !eObjeto(i) || typeof i.preco !== 'number' || !Number.isFinite(i.preco) || i.preco < 0; });
  if (semPreco) return { pagavel: false, motivo: 'peca-sem-preco', subtotal: subtotal };
  if (entrega === 'atelier') return { pagavel: true, subtotal: subtotal, portes: 0, total: subtotal, portesInfo: null };
  const info = calcularPortes(tabela, itens, zona);
  if (info.estado !== 'ok' && info.estado !== 'gratis') return { pagavel: false, motivo: info.estado, subtotal: subtotal };
  const portes = info.estado === 'gratis' ? 0 : Math.round(info.preco * 100);
  return { pagavel: true, subtotal: subtotal, portes: portes, total: subtotal + portes, portesInfo: info };
}
