/* AS REGRAS DAS PEÇAS DA LIMAS'CRAFTS, NUM SÓ SÍTIO.
 *
 * Três leitores, e os três têm de ouvir o mesmo:
 *   · o gerador do site (src/build.mjs), antes de escrever as páginas;
 *   · o painel, no browser (o erro aparece por baixo do campo, antes de gravar);
 *   · o Worker do painel, ao gravar (recusa os problemas NOVOS que não sejam lembretes).
 * O painel usa uma CÓPIA BYTE A BYTE deste ficheiro (estatico/js/regras.js no repositório
 * limascrafts-painel), com um teste de SHA-256 que falha se divergirem. Por isso é um ES module puro:
 * nenhum import, nada de node:*, fs, process ou require. Corre tal e qual no browser, num Worker e
 * no Node.
 * (A forma é a das regras da ÚNICA, 29 nov 2026; o modelo é o da Limas'Crafts, 4 dez 2026: peças de
 * cerâmica feitas à mão, uma por ficheiro em content/pecas/<id>.json, em português e em inglês, com
 * três estados — à venda, esgotada, escondida. O peso, em gramas, entrou a 5 dez 2026 para os portes por
 * peso, que se calculam em src/lib/portes.mjs. A 7 dez 2026 entraram as várias categorias por peça
 * («categorias», uma lista; a «categoria» antiga, em texto, ainda se lê) e a quantidade que há de uma
 * peça que não é única: quem compra pede até essa quantidade. A 11 dez 2026 as categorias passaram a
 * editar-se no painel: entraram o enquadramento da fotografia («foco» e «zoom»), «escondida» (fora do
 * site, mas com as peças) e «apagada» (sem peças; fica só o id e o slug_en, que nunca se repetem).)
 *
 * CADA PROBLEMA TEM UMA CLASSE:
 *   · bloqueia   — a publicação pára e o site fica como estava. Só a estrutura: um JSON que não se
 *                  lê, um ficheiro sem a forma que o gerador precisa, o ficheiro das categorias
 *                  (a forma, um id ou um slug_en repetido — apagadas incluídas).
 *   · neutraliza — uma peça, só na cópia que o gerador lê (o ficheiro do repositório não muda — ver
 *                  neutralizar()): sem nome, sem fotografia, numa categoria que não existe, com um
 *                  telefone ou uma frase que a lei proíbe num texto — fica escondida do site; uma
 *                  fotografia que não existe não aparece (numa categoria também: fica sem fotografia). Um problema de UMA peça nunca pára a
 *                  publicação das outras.
 *   · avisa      — só aviso (nas categorias: textos vazios ou compridos, enquadramento fora dos limites,
 *                  telefone, frases proibidas, nomes que já não se usam, sem fotografia). No painel, os que não são lembrete são erro de campo (falta o preço, um
 *                  número fora dos limites, um texto demasiado comprido): o painel não os deixa
 *                  gravar. Os LEMBRETES (lembrete: true) não são erro de ninguém: o painel grava na
 *                  mesma.
 *
 * dados = {
 *   categorias:     texto | objeto | null,            content/categorias.json
 *   pecas:          { <id>: texto | objeto | null },  content/pecas/<id>.json
 *   ficheirosFotos: [nome],  os nomes (sem .jpg) dos ficheiros em media/fotos/
 * }
 *   texto = o conteúdo do ficheiro; null = não existe. Uma chave de topo AUSENTE não se confere (o
 *   painel pode conferir só uma peça); presente e null é «falta o ficheiro».
 *
 * problema = {
 *   classe:   'bloqueia' | 'neutraliza' | 'avisa',
 *   chave:    estável ('peca:<id>:<regra>', 'categoria:<id>:<regra>', 'categorias:<regra>'). O Worker compara as chaves do HEAD
 *             com as da gravação e recusa só as novas; por isso UMA CHAVE TEM SEMPRE A MESMA CLASSE.
 *   ficheiro: o caminho do ficheiro;
 *   mensagem: para a Clarisa, por «tu», curta, sem caminhos de JSON («Fala com o Renato» quando é ele
 *             que corrige);
 *   id?, campo?:  a peça e o campo onde o painel mostra o erro;
 *   efeito?:  só nos «neutraliza»: 'esconder' | 'sem_fotografia';
 *   foto?, lembrete?
 * }
 *
 * «NÃO FOI DITO» E NULL SÃO O MESMO. E o vazio testa-se ANTES de converter: Number(null) é 0.
 */

/* ------------------------------------------------------------------ */
/* Os ficheiros, os campos e os limites                               */
/* ------------------------------------------------------------------ */

export const FICHEIROS = Object.freeze({ categorias: 'content/categorias.json' });
export const PASTAS = Object.freeze({ pecas: 'content/pecas', fotos: 'media/fotos' });

export const ESTADOS = Object.freeze(['a-venda', 'esgotada', 'escondida']);
export const NOMES_ESTADOS = Object.freeze({ 'a-venda': 'À venda', esgotada: 'Esgotada', escondida: 'Escondida' });

/* O inglês de cada peça: 'automatico' (traduzido ao gravar, e corrigível) ou 'por-fazer' (a tradução
   falhou e o inglês ficou igual ao português até alguém o corrigir). */
export const INGLES = Object.freeze(['automatico', 'por-fazer']);

/* A ordem das chaves de uma peça nova (e onde entra uma chave nova numa peça que já existe).
   A «categoria» (em texto) é a forma antiga de «categorias»: está aqui para o painel a poder tirar. */
export const CAMPOS_PECA = Object.freeze(['id', 'nome', 'nome_en', 'categorias', 'categoria', 'preco', 'unica', 'quantidade',
  'estado', 'frase', 'frase_en', 'medidas', 'medidas_en', 'peso', 'fotos', 'data', 'slug_en', 'ingles']);
/* Os que nascem com a peça e nunca mais mudam: o endereço das páginas (id e slug_en) e a data (a
   ordem do site). */
export const CAMPOS_DE_NASCENCA = Object.freeze(['id', 'data', 'slug_en']);
/* Os que o painel muda. Os outros (destaque, opcoes, fonte, confirmar…) são do Renato. */
export const CAMPOS_EDITAVEIS = Object.freeze(CAMPOS_PECA.filter((c) => !CAMPOS_DE_NASCENCA.includes(c)));

export const TAMANHOS = Object.freeze({ nome: 80, frase: 600, medidas: 80, fotos: 8, nomeFoto: 100,
  nomeCategoria: 40, curtoCategoria: 20, fraseCategoria: 160 });
/* O peso em gramas: de 1 g a 30 kg (os portes da transportadora dela vão até aí). A quantidade de uma peça
   que não é única: de 1 a 999 (com nenhuma, a peça está esgotada). */
export const LIMITES = Object.freeze({ preco: [0.5, 10000], peso: [1, 30000], quantidade: [1, 999], zoom: [1, 3] });
/* Quantas se podem pedir de uma vez numa peça que não diz quantas há (as de antes de 7 dez 2026). */
export const MAXIMO_SEM_QUANTIDADE = 20;
/* O painel grava por uma API que lê até 64 KB por ficheiro; uma peça perto disso avisa. */
export const TECTOS = Object.freeze({ pecaBytes: 64 * 1024, aviso: 0.8 });

/* OS TEXTOS DE UMA PEÇA, e o que o site não pode mostrar neles: um número de telefone (o site é público)
   e as frases que a lei proíbe — as do legal-comum (src/garantia.mjs; o scripts/test-estados.mjs confere
   que são as mesmas). O scripts/testar.mjs procura o mesmo em todas as páginas, e um só pararia a
   publicação inteira; aqui esconde só essa peça, e o painel não o deixa gravar. O resto do que a Clarisa
   escreve é dela: o testar.mjs não confere os textos das peças como textos do site. */
export const CAMPOS_DE_TEXTO = Object.freeze(['nome', 'nome_en', 'frase', 'frase_en', 'medidas', 'medidas_en']);
export const RE_TELEFONE = /\b9\d{2}\s?\d{3}\s?\d{3}\b|\b351\s?9\d{8}\b/;
export const FRASES_PROIBIDAS = Object.freeze(['garantia incluída no preço', 'oferecemos garantia', 'garantia de 1 ano',
  'não aceitamos devoluções', 'fotografias meramente ilustrativas', 'imagens meramente ilustrativas',
  'não são falta de conformidade', 'alterar sem aviso prévio', 'dados carecem de confirmação']);

/* AS CATEGORIAS (content/categorias.json: uma lista, pela ordem do site). Cada uma: id, nome, curto (o da
   barra da loja), frase, foto, foco ('X% Y%'), zoom (1 a 3), escondida (true ou ausente), nome_en, curto_en,
   frase_en, slug_en, ingles; uma apagada fica só { id, slug_en, apagada: true }. */
export const CAMPOS_CATEGORIA = Object.freeze(['id', 'nome', 'curto', 'frase', 'foto', 'foco', 'zoom', 'escondida',
  'nome_en', 'curto_en', 'frase_en', 'slug_en', 'ingles', 'apagada']);
/* O id e o slug_en nascem com a categoria (estão nos endereços das páginas) e nunca mais mudam. */
export const CAMPOS_DE_NASCENCA_CATEGORIA = Object.freeze(['id', 'slug_en']);
export const PARES_CATEGORIA = Object.freeze([['nome', 'nome_en'], ['curto', 'curto_en'], ['frase', 'frase_en']]);
/* O enquadramento de sempre: ao centro e sem aproximar (o que o site faz sem foco nem zoom). */
export const FOCO_DE_SEMPRE = '50% 50%';
export const ZOOM_DE_SEMPRE = 1;
export const RE_FOCO = /^(\d{1,3})% (\d{1,3})%$/;
/* Nomes que a loja já não usa: o painel avisa se alguém os volta a escrever. */
export const NOMES_ANTIGOS = Object.freeze({ pt: Object.freeze(['Prendinhas']), en: Object.freeze(['Little gifts']) });

/* ------------------------------------------------------------------ */
/* Ajudantes que o painel e o Worker também usam                      */
/* ------------------------------------------------------------------ */

const eObjeto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const ausente = (x) => x === null || x === undefined;
const vazio = (x) => ausente(x) || (typeof x === 'string' && x.trim() === '') || (Array.isArray(x) && x.length === 0);
const temTexto = (x) => typeof x === 'string' && x.trim() !== '';
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const duasCasas = (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
const bytesDe = (s) => new TextEncoder().encode(s).length;
/* Um texto como o legal-comum o compara: sem acentos, em minúsculas, com espaços simples. */
const comparavel = (s) => String(s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const terminacaoDe = (texto) => (typeof texto === 'string' && texto.endsWith('\n') ? '\n' : '');
/* Como os ficheiros estão escritos: 2 espaços e \n no fim. Abrir e gravar sem mexer deixa o ficheiro
   igual, byte a byte. */
export function serializar(obj, terminacao = '\n') { return JSON.stringify(obj, null, 2) + (terminacao || ''); }

const RE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugValido = (s) => typeof s === 'string' && s.length <= 100 && RE_SLUG.test(s);

/* O ENDEREÇO DE UMA PEÇA NOVA: gerado UMA vez, ao criar, a partir do nome, e nunca mais muda — é o
   endereço que a Clarisa partilha no Instagram. Minúsculas, sem acentos, o resto passa a hífen
   («Prato «Menina sonhadora»» → prato-menina-sonhadora). Repetido: -2, -3… Só símbolos: «peca». */
export function gerarSlug(nome, existentes = []) {
  const ja = existentes instanceof Set ? existentes : new Set(existentes);
  let base = String(ausente(nome) ? '' : nome)
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 80).replace(/-+$/, '');
  if (!base) base = 'peca';
  let slug = base;
  for (let n = 2; ja.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

/* O NOME DE UMA FOTOGRAFIA: o do ficheiro em media/fotos/, sem «.jpg». Só minúsculas, algarismos e
   hífenes (um espaço num nome parte o srcset). */
export const nomeDeFotoValido = (n) => typeof n === 'string' && n.length <= TAMANHOS.nomeFoto && RE_SLUG.test(n);

export const ficheiroDaPeca = (id) => `${PASTAS.pecas}/${id}.json`;
/* O id de um caminho de content/pecas/ (só os ficheiros .json lá dentro, sem subpastas). Um nome que
   não é endereço volta na mesma: o problemas() é que o recusa. */
export function idDoFicheiro(caminho) {
  const m = /^content\/pecas\/([^/]+)\.json$/.exec(String(caminho ?? ''));
  return m && m[1] !== '.' && m[1] !== '..' ? m[1] : null;
}

/* Lê um ficheiro: o TEXTO (string), o objeto já lido, ou null/undefined. */
export function lerJson(valor) {
  if (ausente(valor)) return { ausente: true };
  if (typeof valor !== 'string') return { obj: valor, texto: null };
  try { return { obj: JSON.parse(valor), texto: valor }; } catch (e) { return { ilegivel: String((e && e.message) || e).slice(0, 120), texto: valor }; }
}

/* Igualdade de valores lidos de JSON, com null ≡ ausente e sem ligar à ordem das chaves. */
export function mesmoValor(a, b) {
  if (ausente(a) && ausente(b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => mesmoValor(x, b[i]));
  }
  if (eObjeto(a) || eObjeto(b)) {
    if (!eObjeto(a) || !eObjeto(b)) return false;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!mesmoValor(a[k], b[k])) return false;
    return true;
  }
  return a === b;
}

/* ------------------------------------------------------------------ */
/* O estado e a ordem                                                  */
/* ------------------------------------------------------------------ */

/* Um estado que não é dos três conta como escondida: na dúvida, a peça não aparece. */
export const estadoDe = (p) => (eObjeto(p) && ESTADOS.includes(p.estado) ? p.estado : 'escondida');
export const noSite = (p) => estadoDe(p) !== 'escondida';
export const aVenda = (p) => estadoDe(p) === 'a-venda';

const textoDe = (x) => (typeof x === 'string' ? x : '');
/* 'AAAA-MM-DD' e 'AAAA-MM-DDTHH:MM' comparam-se como texto: no mesmo dia, a que tem hora vem depois
   (é a mais nova: as de hoje têm hora, as antigas só o dia). */
const porData = (a, b) => (textoDe(a.data) < textoDe(b.data) ? 1 : textoDe(a.data) > textoDe(b.data) ? -1 : 0);
const porNome = (a, b) => String(a.nome ?? '').localeCompare(String(b.nome ?? ''), 'pt') || String(a.id ?? '').localeCompare(String(b.id ?? ''));
const RANK = { 'a-venda': 0, esgotada: 1, escondida: 2 };

/* No site: as à venda primeiro, depois as esgotadas; em cada grupo as mais novas primeiro. */
export function ordemDoSite(a, b) { return RANK[estadoDe(a)] - RANK[estadoDe(b)] || porData(a, b) || porNome(a, b); }
/* No painel: só as mais novas primeiro (mudar o estado não mexe na lista debaixo do dedo). */
export function ordemDoPainel(a, b) { return porData(a, b) || porNome(a, b); }

/* O fim do endereço em inglês (/en/pieces/<slug_en>/): o que nasceu com a peça, ou, numa peça sem
   ele, o do nome em inglês. */
export const slugEnDe = (p) => (eObjeto(p) && temTexto(p.slug_en) ? p.slug_en : gerarSlug(eObjeto(p) ? (p.nome_en || p.nome) : ''));

/* AS CATEGORIAS DE UMA PEÇA, pela ordem em que estão, sem repetidas: a lista «categorias» ou, numa peça
   antiga, a «categoria» em texto. A primeira é a principal (a das migalhas e a do reencaminhamento).
   As duas juntas só as escreve um separador do painel aberto desde antes das categorias em lista (o painel
   de agora tira a «categoria» quando grava as categorias): a «categoria» é então a escolha mais nova, e ganha. */
export function categoriasDe(p) {
  if (!eObjeto(p)) return [];
  const l = temTexto(p.categoria) ? [p.categoria] : Array.isArray(p.categorias) ? p.categorias : [];
  return [...new Set(l.filter(temTexto))];
}

/* QUANTAS SE PODEM PEDIR DE UMA VEZ: 1 numa peça única; a quantidade que ela disse; sem quantidade (ou
   com uma que não vale), as de sempre. */
export function maximoDe(p) {
  if (eObjeto(p) && p.unica === true) return 1;
  const q = eObjeto(p) ? p.quantidade : null;
  return typeof q === 'number' && Number.isInteger(q) && q >= LIMITES.quantidade[0] ? Math.min(q, LIMITES.quantidade[1]) : MAXIMO_SEM_QUANTIDADE;
}

const nomeDaPeca = (p, id) => (eObjeto(p) && temTexto(p.nome) ? p.nome.trim() : id);
const RE_DATA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T([01]\d|2[0-3]):[0-5]\d)?$/;

/* ------------------------------------------------------------------ */
/* Uma peça                                                            */
/* ------------------------------------------------------------------ */

/* Os problemas de UMA peça. O painel usa-o campo a campo.
   ctx = { id, categorias?: [id] | null, fotos?: [nome] | Set | null (as que existem),
           slugsEn?: { <slug_en>: <id da peça que fica com ele> } | null }
   O que falta no ctx não se confere. */
export function problemasDaPeca(p, ctx = {}) {
  const id = typeof ctx.id === 'string' ? ctx.id : (eObjeto(p) && typeof p.id === 'string' ? p.id : '');
  const categorias = Array.isArray(ctx.categorias) ? ctx.categorias : null;
  const existem = ctx.fotos instanceof Set ? ctx.fotos : Array.isArray(ctx.fotos) ? new Set(ctx.fotos) : null;
  const donos = eObjeto(ctx.slugsEn) ? ctx.slugsEn : null;
  const out = [];
  if (!eObjeto(p)) return out;   // a forma do ficheiro é do problemas(): bloqueia
  const base = { ficheiro: ficheiroDaPeca(id), id };
  const chave = (regra) => `peca:${id}:${regra}`;
  const esconde = (regra, campo, mensagem) => out.push({ classe: 'neutraliza', chave: chave(regra), campo, efeito: 'esconder', mensagem, ...base });
  const avisa = (regra, campo, mensagem) => out.push({ classe: 'avisa', chave: chave(regra), campo, mensagem, ...base });

  // --- neutraliza: o que o site não pode mostrar --------------------------
  if (!temTexto(p.nome)) esconde('nome', 'nome', 'Falta o nome: a peça fica escondida do site.');
  if (!temTexto(p.nome_en)) esconde('nome_en', 'nome_en', 'Falta o nome em inglês: a peça fica escondida do site.');
  if (temTexto(p.frase) && !temTexto(p.frase_en)) esconde('frase_en', 'frase_en', 'Falta a descrição em inglês: a peça fica escondida do site.');
  const cats = categoriasDe(p);
  const naoExiste = categorias ? cats.find((c) => !categorias.includes(c)) : undefined;
  if (!cats.length) esconde('categoria', 'categorias', 'Escolhe pelo menos uma categoria: sem ela, a peça fica escondida do site.');
  else if (naoExiste !== undefined) esconde('categoria', 'categorias', `A categoria «${naoExiste}» não existe: a peça fica escondida do site. Fala com o Renato.`);
  if (!ESTADOS.includes(p.estado)) esconde('estado', 'estado', 'O estado da peça não é válido: fica escondida do site. Fala com o Renato.');

  if (!Array.isArray(p.fotos) || p.fotos.length === 0) esconde('fotos', 'fotos', 'Falta uma fotografia: a peça fica escondida do site.');
  else {
    const vistas = new Set();
    let boas = 0;
    for (const f of p.fotos) {
      const nome = String(f);
      if (nomeDeFotoValido(f) && (!existem || existem.has(f))) { boas++; continue; }
      if (vistas.has(nome)) continue;
      vistas.add(nome);
      out.push({ classe: 'neutraliza', chave: chave(`foto-em-falta:${nome}`), campo: 'fotos', efeito: 'sem_fotografia', foto: nome, mensagem: 'Uma fotografia desta peça já não existe: não aparece no site.', ...base });
    }
    if (boas === 0) esconde('fotos:nenhuma', 'fotos', 'Nenhuma das fotografias desta peça existe: fica escondida do site.');
    if (p.fotos.length > TAMANHOS.fotos) avisa('fotos:muitas', 'fotos', `São fotografias a mais (até ${TAMANHOS.fotos}).`);
  }

  if (!ausente(p.slug_en) && !slugValido(p.slug_en)) esconde('slug_en', 'slug_en', 'O endereço em inglês não é válido: a peça fica escondida do site. Fala com o Renato.');
  else if (donos) {
    const s = slugEnDe(p);
    if (tem(donos, s) && donos[s] !== id) esconde('slug_en:repetido', 'slug_en', 'Outra peça já tem este endereço em inglês: esta fica escondida do site. Fala com o Renato.');
  }

  /* Um telefone ou uma frase que a lei proíbe, num texto. Num inglês igual ao português (a cópia «por
     fazer») conta só o português. */
  for (const campo of CAMPOS_DE_TEXTO) {
    const t = p[campo];
    if (!temTexto(t) || (campo.endsWith('_en') && t === p[campo.slice(0, -3)])) continue;
    if (RE_TELEFONE.test(t.replace(/\s+/g, ' '))) esconde(`telefone:${campo}`, campo, 'Tira o número de telefone (o site é público): a peça fica escondida do site.');
    const c = comparavel(t);
    for (const f of FRASES_PROIBIDAS) {
      if (c.includes(comparavel(f))) esconde(`frase-proibida:${campo}:${gerarSlug(f)}`, campo, `Tira «${f}» (a lei não deixa): a peça fica escondida do site.`);
    }
  }

  // --- avisa: erros de campo ----------------------------------------------
  if (vazio(p.preco)) avisa('preco', 'preco', 'Falta o preço.');
  else if (typeof p.preco !== 'number' || !Number.isFinite(p.preco)) avisa('preco:numero', 'preco', 'O preço tem de ser um número, com até 2 casas decimais.');
  else {
    if (!duasCasas(p.preco)) avisa('preco:numero', 'preco', 'O preço tem de ser um número, com até 2 casas decimais.');
    if (p.preco < LIMITES.preco[0] || p.preco > LIMITES.preco[1]) avisa('preco:limites', 'preco', 'O preço tem de estar entre 0,50 € e 10 000 €.');
  }
  if (vazio(p.frase)) avisa('frase', 'frase', 'Falta a descrição.');

  if (typeof p.nome === 'string' && p.nome.trim().length > TAMANHOS.nome) avisa('nome:comprido', 'nome', `O nome é demasiado comprido (até ${TAMANHOS.nome} letras).`);
  if (typeof p.frase === 'string' && p.frase.trim().length > TAMANHOS.frase) avisa('frase:comprida', 'frase', `A descrição é demasiado comprida (até ${TAMANHOS.frase} letras).`);
  if (typeof p.medidas === 'string' && p.medidas.trim().length > TAMANHOS.medidas) avisa('medidas:comprida', 'medidas', `As medidas são demasiado compridas (até ${TAMANHOS.medidas} letras).`);
  if (temTexto(p.medidas) && !temTexto(p.medidas_en)) avisa('medidas_en', 'medidas_en', 'Faltam as medidas em inglês: o site em inglês não as mostra.');
  /* O peso é opcional: sem ele, o pedido diz que os portes se confirmam na resposta. Dito, tem de ser certo. */
  if (!vazio(p.peso)) {
    if (typeof p.peso !== 'number' || !Number.isInteger(p.peso)) avisa('peso:numero', 'peso', 'O peso tem de ser um número inteiro, em gramas.');
    else if (p.peso < LIMITES.peso[0] || p.peso > LIMITES.peso[1]) avisa('peso:limites', 'peso', 'O peso tem de estar entre 1 g e 30 kg (30 000 g).');
  }

  /* A quantidade: numa peça que não é única, quantas há (quem compra pede até essa quantidade). */
  if (!vazio(p.quantidade)) {
    if (typeof p.quantidade !== 'number' || !Number.isInteger(p.quantidade)) avisa('quantidade:numero', 'quantidade', 'A quantidade tem de ser um número inteiro.');
    else if (p.quantidade < LIMITES.quantidade[0]) avisa('quantidade:limites', 'quantidade', 'Se já não tens nenhuma, marca a peça como esgotada.');
    else if (p.quantidade > LIMITES.quantidade[1]) avisa('quantidade:limites', 'quantidade', `A quantidade vai até ${LIMITES.quantidade[1]}.`);
  } else if (p.unica !== true) avisa('quantidade', 'quantidade', 'Diz quantas tens.');

  if (!ausente(p.unica) && typeof p.unica !== 'boolean') avisa('unica', 'unica', '«Peça única» tem de ser sim ou não. Fala com o Renato.');
  if (!ausente(p.ingles) && !INGLES.includes(p.ingles)) avisa('ingles', 'ingles', 'O estado do inglês não é válido. Fala com o Renato.');
  if (typeof p.data !== 'string' || !RE_DATA.test(p.data)) avisa('data', 'data', 'A data da peça não é válida. Fala com o Renato.');
  return out;
}

/* ------------------------------------------------------------------ */
/* Todos                                                               */
/* ------------------------------------------------------------------ */

/* Os ids das categorias de content/categorias.json que existem (as apagadas não), ou null se o ficheiro não tem a forma certa. */
function idsDasCategorias(obj) {
  if (!Array.isArray(obj) || !obj.every((c) => eObjeto(c) && slugValido(c.id))) return null;
  return obj.filter((c) => !categoriaApagada(c)).map((c) => c.id);
}

/* ------------------------------------------------------------------ */
/* As categorias                                                       */
/* ------------------------------------------------------------------ */

export const categoriaApagada = (c) => eObjeto(c) && c.apagada === true;
export const categoriaEscondida = (c) => eObjeto(c) && c.escondida === true;
/* Ativa = à vista no site: nem apagada nem escondida. */
export const categoriaAtiva = (c) => eObjeto(c) && !categoriaApagada(c) && !categoriaEscondida(c);
export const categoriasAtivas = (lista) => new Set((Array.isArray(lista) ? lista : []).filter(categoriaAtiva).map((c) => c.id));
/* Uma peça só aparece no site se tiver pelo menos uma categoria ativa. */
export const pecaNumaCategoriaAtiva = (p, ativas) => categoriasDe(p).some((c) => ativas instanceof Set && ativas.has(c));

const limitar = (n, [min, max]) => Math.min(max, Math.max(min, n));
/* O foco em números: «45% 0%» → [45, 0]; o centro quando não se lê (acima de 100 fica 100). */
export function focoEmNumeros(foco) {
  const m = typeof foco === 'string' ? RE_FOCO.exec(foco) : null;
  if (!m) return [50, 50];
  return [limitar(Number(m[1]), [0, 100]), limitar(Number(m[2]), [0, 100])];
}
/* Dois números em % → «X% Y%», arredondados às unidades e de 0 a 100: (45.4, -3) → «45% 0%». */
export function focoEmTexto(x, y) {
  const n = (v) => limitar(Math.round(Number.isFinite(Number(v)) && !ausente(v) ? Number(v) : 50), [0, 100]);
  return `${n(x)}% ${n(y)}%`;
}
/* O zoom com duas casas, de 1 a 3 (o que não é um número fica 1). */
export const arredondarZoom = (z) => limitar(Math.round((typeof z === 'number' && Number.isFinite(z) ? z : ZOOM_DE_SEMPRE) * 100) / 100, LIMITES.zoom);
/* O enquadramento de uma categoria: { foco, zoom }, com o de sempre quando falta ou não vale. */
export function enquadramentoDe(c) {
  const x = eObjeto(c) ? c : {};
  const foco = typeof x.foco === 'string' && RE_FOCO.test(x.foco) ? focoEmTexto(...focoEmNumeros(x.foco)) : FOCO_DE_SEMPRE;
  const zoom = typeof x.zoom === 'number' && Number.isFinite(x.zoom) ? arredondarZoom(x.zoom) : ZOOM_DE_SEMPRE;
  return { foco, zoom };
}

const slugEnDaCategoria = (c) => (temTexto(c.slug_en) ? c.slug_en : c.id);

/* problemasDasCategorias(lista, { fotos? }) → [problema]
   Os problemas das categorias de uma lista (a de content/categorias.json). As apagadas não têm campos a conferir,
   mas contam para os ids e os slug_en repetidos. fotos = as que existem (Set ou lista); sem ela não se confere. */
export function problemasDasCategorias(lista, ctx = {}) {
  const out = [];
  if (!Array.isArray(lista)) return out;
  const existem = ctx.fotos instanceof Set ? ctx.fotos : Array.isArray(ctx.fotos) ? new Set(ctx.fotos) : null;
  const ficheiro = FICHEIROS.categorias;
  const cats = lista.filter((c) => eObjeto(c) && typeof c.id === 'string');

  if (new Set(cats.map((c) => c.id)).size < cats.length) out.push({ classe: 'bloqueia', chave: 'categorias:id-repetido', ficheiro, mensagem: 'Há duas categorias com o mesmo id. Fala com o Renato.' });
  if (cats.some((c) => !ausente(c.slug_en) && !slugValido(c.slug_en))) out.push({ classe: 'bloqueia', chave: 'categorias:forma', ficheiro, mensagem: 'O ficheiro das categorias não tem a forma certa. Fala com o Renato.' });
  if (new Set(cats.map(slugEnDaCategoria)).size < cats.length) out.push({ classe: 'bloqueia', chave: 'categorias:slug-en-repetido', ficheiro, mensagem: 'Há duas categorias com o mesmo endereço em inglês. Fala com o Renato.' });

  for (const c of cats) {
    if (categoriaApagada(c)) continue;
    const id = c.id;
    const base = { ficheiro, id };
    const chave = (regra) => `categoria:${id}:${regra}`;
    const avisa = (regra, campo, mensagem) => out.push({ classe: 'avisa', chave: chave(regra), campo, mensagem, ...base });

    // --- textos: vazios, compridos, telefone, frases proibidas, nomes antigos ---
    const nomes = { nome: 'O nome', curto: 'O nome curto', frase: 'A frase' };
    const limites = { nome: TAMANHOS.nomeCategoria, curto: TAMANHOS.curtoCategoria, frase: TAMANHOS.fraseCategoria };
    for (const [pt, en] of PARES_CATEGORIA) {
      for (const campo of [pt, en]) {
        const t = c[campo];
        const eEn = campo === en;
        if (!temTexto(t)) { avisa(campo, campo, eEn ? `Falta ${pt === 'frase' ? 'a frase' : pt === 'nome' ? 'o nome' : 'o nome curto'} em inglês.` : `Falta ${pt === 'frase' ? 'a frase' : pt === 'nome' ? 'o nome' : 'o nome curto'}.`); continue; }
        if (eEn && t === c[pt]) continue;   // a cópia «por fazer»: conta só o português
        if (!eEn && t.trim().length > limites[pt]) avisa(`${pt}:${pt === 'frase' ? 'comprida' : 'comprido'}`, pt, `${nomes[pt]} é demasiado ${pt === 'frase' ? 'comprida' : 'comprido'} (até ${limites[pt]} letras).`);
        if (RE_TELEFONE.test(t.replace(/\s+/g, ' '))) avisa(`telefone:${campo}`, campo, 'Tira o número de telefone (o site é público).');
        const comp = comparavel(t);
        for (const f of FRASES_PROIBIDAS) {
          if (comp.includes(comparavel(f))) avisa(`frase-proibida:${campo}:${gerarSlug(f)}`, campo, `Tira «${f}» (a lei não deixa).`);
        }
        if ((eEn ? NOMES_ANTIGOS.en : NOMES_ANTIGOS.pt).some((n) => comparavel(n) === comp)) avisa(`nome-antigo:${campo}`, campo, 'Este nome já não se usa: escolhe outro.');
      }
    }

    // --- a fotografia ---
    if (!temTexto(c.foto)) avisa('foto', 'foto', 'Falta a fotografia.');
    else if (!nomeDeFotoValido(c.foto) || (existem && !existem.has(c.foto))) {
      out.push({ classe: 'neutraliza', chave: chave('foto-em-falta'), campo: 'foto', efeito: 'sem_fotografia', foto: String(c.foto), mensagem: 'A fotografia desta categoria já não existe: não aparece no site.', ...base });
    }

    // --- o enquadramento, «escondida» e o inglês ---
    if (!ausente(c.foco)) {
      const m = typeof c.foco === 'string' ? RE_FOCO.exec(c.foco) : null;
      if (!m || Number(m[1]) > 100 || Number(m[2]) > 100) avisa('foco', 'foco', 'O enquadramento da fotografia não é válido.');
    }
    if (!ausente(c.zoom)) {
      if (typeof c.zoom !== 'number' || !Number.isFinite(c.zoom) || c.zoom < LIMITES.zoom[0] || c.zoom > LIMITES.zoom[1] || !duasCasas(c.zoom)) avisa('zoom', 'zoom', 'A aproximação tem de estar entre 1 e 3.');
    }
    if (!ausente(c.escondida) && c.escondida !== true) avisa('escondida', 'escondida', '«Fora do site» tem de ser sim ou não. Fala com o Renato.');
    if (!ausente(c.ingles) && !INGLES.includes(c.ingles)) avisa('ingles', 'ingles', 'O estado do inglês não é válido. Fala com o Renato.');
  }
  return out;
}

/* mudancasNasCategorias(antes, depois, { pecas }) → [{ id, motivo }]   ([] = pode gravar)
   O que o painel não pode fazer à lista das categorias, casando-as pelo id:
     · saiu      — um id que estava e já não está (para tirar uma categoria, marca-se «apagada»);
     · nascenca  — o slug_en de uma que já existia mudou;
     · voltou    — uma apagada deixou de o estar;
     · com-pecas — passou a apagada e ainda há uma peça nela (em qualquer estado);
     · repetido  — uma nova com um id ou um slug_en que já é de outra (apagadas incluídas);
     · campo     — uma chave que o painel não conhece apareceu, saiu ou mudou.
   pecas = os objetos das peças. */
export function mudancasNasCategorias(antes, depois, ctx = {}) {
  const a = (Array.isArray(antes) ? antes : []).filter(eObjeto);
  const d = (Array.isArray(depois) ? depois : []).filter(eObjeto);
  const pecas = Array.isArray(ctx.pecas) ? ctx.pecas : [];
  const antesPorId = new Map(a.map((c) => [c.id, c]));
  const depoisIds = new Set(d.map((c) => c.id));
  const out = [];
  for (const c of a) if (!depoisIds.has(c.id)) out.push({ id: c.id, motivo: 'saiu' });

  const usados = new Set(a.map(slugEnDaCategoria));
  for (const c of d) if (antesPorId.has(c.id)) usados.add(slugEnDaCategoria(c));
  for (const c of d) {
    const velha = antesPorId.get(c.id);
    if (!velha) {
      const s = slugEnDaCategoria(c);
      if (usados.has(s)) out.push({ id: c.id, motivo: 'repetido' });
      usados.add(s);
      continue;
    }
    if (slugEnDaCategoria(velha) !== slugEnDaCategoria(c)) out.push({ id: c.id, motivo: 'nascenca' });
    if (categoriaApagada(velha) && !categoriaApagada(c)) out.push({ id: c.id, motivo: 'voltou' });
    if (!categoriaApagada(velha) && categoriaApagada(c) && pecas.some((p) => categoriasDe(p).includes(c.id))) out.push({ id: c.id, motivo: 'com-pecas' });
    if (!categoriaApagada(c) && [...new Set([...Object.keys(velha), ...Object.keys(c)])].some((k) => !CAMPOS_CATEGORIA.includes(k) && !mesmoValor(velha[k], c[k]))) out.push({ id: c.id, motivo: 'campo' });
  }
  return out;
}

/* problemas(dados, opcoes) → [problema]   (opcoes: reservado; hoje nenhuma) */
export function problemas(dados = {}, opcoes = {}) {
  const lista = [];
  const d = eObjeto(dados) ? dados : {};
  const fotos = Array.isArray(d.ficheirosFotos) ? new Set(d.ficheirosFotos) : null;

  let categorias = null;
  if (tem(d, 'categorias')) {
    const ficheiro = FICHEIROS.categorias;
    const l = lerJson(d.categorias);
    if (l.ausente) lista.push({ classe: 'bloqueia', chave: 'categorias:ausente', ficheiro, mensagem: 'Falta o ficheiro das categorias: o site não se consegue gerar. Fala com o Renato.' });
    else if (l.ilegivel) lista.push({ classe: 'bloqueia', chave: 'categorias:ilegivel', ficheiro, mensagem: 'O ficheiro das categorias não se consegue ler. Fala com o Renato.' });
    else if (!(categorias = idsDasCategorias(l.obj))) lista.push({ classe: 'bloqueia', chave: 'categorias:forma', ficheiro, mensagem: 'O ficheiro das categorias não tem a forma certa. Fala com o Renato.' });
    else lista.push(...problemasDasCategorias(l.obj, { fotos }));
  }

  if (eObjeto(d.pecas)) {
    const ids = Object.keys(d.pecas).sort();
    const lidas = new Map();
    for (const id of ids) {
      const valor = d.pecas[id];
      if (ausente(valor)) continue;
      const ficheiro = ficheiroDaPeca(id);
      const base = { ficheiro, id };
      const l = lerJson(valor);
      if (l.ilegivel) { lista.push({ classe: 'bloqueia', chave: `peca:${id}:ilegivel`, ...base, mensagem: 'Este ficheiro não se consegue ler. Fala com o Renato.' }); continue; }
      if (!eObjeto(l.obj)) { lista.push({ classe: 'bloqueia', chave: `peca:${id}:forma`, ...base, mensagem: 'Este ficheiro não tem a forma certa. Fala com o Renato.' }); continue; }
      if (!slugValido(id)) { lista.push({ classe: 'bloqueia', chave: `peca:${id}:endereco`, ...base, mensagem: `O nome do ficheiro («${id}») não é um endereço válido. Fala com o Renato.` }); continue; }
      if (l.obj.id !== id) { lista.push({ classe: 'bloqueia', chave: `peca:${id}:id`, ...base, mensagem: 'O «id» desta peça não é o nome do ficheiro. Fala com o Renato.' }); continue; }
      lidas.set(id, l);
    }
    /* Um endereço em inglês para cada peça: fica com ele a primeira pelo id (as escondidas também,
       porque o endereço delas reencaminha para a categoria). */
    const slugsEn = {};
    for (const [id, l] of lidas) { const s = slugEnDe(l.obj); if (slugValido(s) && !tem(slugsEn, s)) slugsEn[s] = id; }
    for (const [id, l] of lidas) {
      lista.push(...problemasDaPeca(l.obj, { id, categorias, fotos, slugsEn }));
      const bytes = l.texto !== null ? bytesDe(l.texto) : bytesDe(serializar(l.obj));
      if (bytes > TECTOS.pecaBytes * TECTOS.aviso) lista.push({ classe: 'avisa', lembrete: true, chave: `peca:${id}:tecto`, ficheiro: ficheiroDaPeca(id), id, mensagem: 'Esta peça está a chegar ao limite do painel: encurta os textos.' });
    }
  }
  return lista;
}

/* ------------------------------------------------------------------ */
/* A cópia que o gerador lê                                            */
/* ------------------------------------------------------------------ */

/* neutralizar(dados, lista) → { pecas: { <id>: objeto }, efeitos: [{ id, nome, efeitos, motivos }] }
 *   Os problemas «neutraliza» aplicados a uma CÓPIA das peças (o repositório não muda):
 *     · esconder       — estado: 'escondida' (sai do site);
 *     · sem_fotografia — a fotografia sai da lista.
 *   efeitos: o que muda NO SITE, por peça. */
export function neutralizar(dados = {}, lista = []) {
  const d = eObjeto(dados) ? dados : {};
  const porPeca = new Map();
  for (const p of Array.isArray(lista) ? lista : []) {
    if (p && p.classe === 'neutraliza' && typeof p.id === 'string' && String(p.chave).startsWith('peca:')) porPeca.set(p.id, [...(porPeca.get(p.id) || []), p]);
  }
  const efeitos = [];
  const pecas = {};
  const mapa = eObjeto(d.pecas) ? d.pecas : {};
  for (const id of Object.keys(mapa).sort()) {
    const l = lerJson(mapa[id]);
    if (!eObjeto(l.obj)) continue;
    const p = JSON.parse(JSON.stringify(l.obj));
    const prs = porPeca.get(id) || [];
    const feitos = []; const motivos = [];
    const esconder = prs.filter((x) => x.efeito === 'esconder');
    if (esconder.length) {
      if (p.estado !== 'escondida') { p.estado = 'escondida'; feitos.push('esconder'); motivos.push(...esconder.map((x) => x.mensagem)); }
    }
    const tirar = new Set(prs.filter((x) => x.efeito === 'sem_fotografia').map((x) => String(x.foto)));
    if (tirar.size && Array.isArray(p.fotos)) {
      p.fotos = p.fotos.filter((f) => !tirar.has(String(f)));
      if (!feitos.includes('esconder') && p.estado !== 'escondida') { feitos.push('sem_fotografia'); motivos.push(...prs.filter((x) => x.efeito === 'sem_fotografia').map((x) => x.mensagem)); }
    }
    pecas[id] = p;
    if (feitos.length) efeitos.push({ id, nome: nomeDaPeca(l.obj, id), efeitos: feitos, motivos });
  }
  return { pecas, efeitos };
}

/* ------------------------------------------------------------------ */
/* O que o painel não pode mudar ao gravar                             */
/* ------------------------------------------------------------------ */

/* mudancasBloqueadas(antes, depois) → [{ caminho, motivo }] ([] = pode gravar), para UMA peça
 * (`antes` é {} numa peça nova):
 *   · as chaves fora de CAMPOS_EDITAVEIS (destaque, opcoes, fonte, confirmar, qualquer outra) não
 *     mudam, não aparecem e não saem;
 *   · os CAMPOS_DE_NASCENCA só podem nascer (antes ausentes), e depois nunca mudam. */
export function mudancasBloqueadas(antes, depois) {
  const a = eObjeto(antes) ? antes : {}; const d = eObjeto(depois) ? depois : {};
  const out = [];
  for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
    if (mesmoValor(a[k], d[k])) continue;
    const motivo = ausente(a[k]) ? 'chave_nova' : ausente(d[k]) ? 'saiu' : 'mudou';
    if (CAMPOS_DE_NASCENCA.includes(k)) { if (!ausente(a[k])) out.push({ caminho: k, motivo }); continue; }
    if (CAMPOS_EDITAVEIS.includes(k)) continue;
    out.push({ caminho: k, motivo });
  }
  return out;
}

/* A ORDEM DAS CHAVES AO GRAVAR: as que já estavam no ficheiro ficam onde estavam; uma nova entra
   antes da primeira que, na ordem do formulário, vem depois dela (e no fim, se nenhuma vier); as que
   o formulário não conhece vão para o fim. As que saíram, saem. */
export function ordenarComo(antes, depois, ordem = CAMPOS_PECA) {
  if (!eObjeto(depois)) return depois;
  const a = eObjeto(antes) ? antes : {};
  const chaves = Object.keys(a).filter((k) => tem(depois, k));
  const novas = Object.keys(depois).filter((k) => !chaves.includes(k));
  for (const k of novas.filter((x) => ordem.includes(x))) {
    const i = ordem.indexOf(k);
    const j = chaves.findIndex((x) => ordem.includes(x) && ordem.indexOf(x) > i);
    if (j < 0) chaves.push(k); else chaves.splice(j, 0, k);
  }
  chaves.push(...novas.filter((x) => !ordem.includes(x)));
  const out = {};
  for (const k of chaves) out[k] = depois[k];
  return out;
}

/* AS FOTOGRAFIAS EM USO: as das peças e as das categorias (e as `extra`). Uma fotografia só sai de
   media/fotos/ se não estiver aqui. → Set */
export function fotosEmUso(dados = {}, extra = []) {
  const d = eObjeto(dados) ? dados : {};
  const usadas = new Set();
  /* Um nome com espaços à volta (escrito à mão) não aparece no site, mas conta como usado: na dúvida,
     uma fotografia nunca sai. */
  const juntar = (f) => { if (typeof f === 'string') { usadas.add(f); usadas.add(f.trim()); } };
  (Array.isArray(extra) ? extra : []).forEach(juntar);
  if (eObjeto(d.pecas)) for (const v of Object.values(d.pecas)) { const p = lerJson(v).obj; if (eObjeto(p) && Array.isArray(p.fotos)) p.fotos.forEach(juntar); }
  const cs = lerJson(d.categorias).obj;
  if (Array.isArray(cs)) for (const c of cs) if (eObjeto(c)) juntar(c.foto);
  return usadas;
}
