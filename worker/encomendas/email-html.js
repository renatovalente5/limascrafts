/* O HTML DOS EMAILS (a estrutura da Chama & Calma e da Franja Kids, com as cores do site). O HTML de email não é o do
 * site: tabelas com role="presentation", uma coluna de 600 px, tudo inline (o Gmail limita o <style> e ignora-o em
 * parte), cores por extenso (não há var() em email), sem flex nem grid. Aqui não há língua nem contas: o email.js
 * entrega tudo já escrito (e a língua do documento), e este ficheiro só o põe em tabelas.
 *
 * As cores são as de assets/css/site.css (a tinta, o turquesa fundo, o céu): os contrastes medem-se nos testes
 * (email.test.mjs), também os do modo escuro. As imagens (o logótipo e as fotografias das peças) vão só por endereço
 * absoluto: a Cloudflare entrega vazios os anexos inline. O logótipo é o PNG de LOGO_URL (o Outlook não mostra WebP
 * nem SVG).
 */

export const CORES = Object.freeze({
  fundo: '#EAF7F8',        // --ceu
  cartao: '#FFFFFF',       // --fundo
  tinta: '#123F48',        // --tinta: títulos e texto
  tintaSuave: '#4B6B72',   // --suave: o texto secundário e o rodapé
  linha: '#CFE6EA',        // --linha
  marca: '#0B6B78',        // --turquesa-funda: o botão, as ligações e a caixa do Multibanco
  botaoTexto: '#FFFFFF',
  rotuloMarca: '#EAF7F8',  // --ceu: os rótulos sobre a caixa da marca
  aviso: '#FFF4D6',        // o fundo do «Atenção» no email da loja (o --sol clareado); o texto é a tinta
});
/* O modo escuro (os clientes que respeitam prefers-color-scheme, e o Outlook com data-ogsc). */
export const CORES_ESCURAS = Object.freeze({
  fundo: '#0B2429',
  cartao: '#123F48',
  tinta: '#EAF7F8',
  tintaSuave: '#B9D6DB',
  linha: '#2F5F68',
});

const FONTE = "'Signika',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const C = CORES;
const E = CORES_ESCURAS;

export function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/* Um texto de várias linhas (as notas): escapado, com as mudanças de linha. */
export const linhas = (s) => esc(s).replace(/\n/g, '<br>');
/* Um valor em dinheiro (já escrito): escapado e sem quebra de linha entre o número e o «€». */
const dinheiro = (s) => esc(s).replace(/ /g, '&nbsp;');

export const p = (html, ultimo) => `<p style="margin:0 0 ${ultimo ? '0' : '14px'} 0;">${html}</p>`;
export const pequeno = (html, ultimo) => `<p style="margin:0 0 ${ultimo ? '0' : '10px'} 0;font-size:13px;line-height:19px;color:${C.tintaSuave};">${html}</p>`;
export const ligacao = (url, txt) => `<a href="${esc(url)}" style="color:${C.marca};text-decoration:underline;">${esc(txt || url)}</a>`;
export const h2 = (txt) => `<h2 style="margin:0 0 6px 0;font-family:${FONTE};font-size:13px;line-height:18px;font-weight:700;color:${C.tinta};text-transform:uppercase;letter-spacing:.6px;">${esc(txt)}</h2>`;

/* Um bloco de texto, numa célula própria (o Outlook aplica a toda a linha o maior padding). */
export const bloco = (html, padding = '20px 40px 6px 40px') =>
  `<tr><td class="p t" style="padding:${padding};font-family:${FONTE};font-size:15px;line-height:23px;color:${C.tinta};">${html}</td></tr>`;

export const separador = () => `<tr><td class="p" style="padding:14px 40px 0 40px;"><div class="hr" style="border-top:1px solid ${C.linha};font-size:0;line-height:0;">&nbsp;</div></td></tr>`;

/* O aviso à loja («Atenção: …»): uma caixa amarela, uma linha por aviso. */
export function caixaDeAviso(frases) {
  return `<tr><td class="p" style="padding:20px 40px 0 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${C.aviso}" style="background-color:${C.aviso};border-radius:12px;">
        <tr><td style="padding:14px 18px;font-family:${FONTE};font-size:15px;line-height:22px;color:${C.tinta};">${frases.map((f, i) => `<p style="margin:0 0 ${i === frases.length - 1 ? '0' : '8px'} 0;"><strong>${esc(f)}</strong></p>`).join('')}</td></tr>
      </table>
    </td></tr>`;
}

/* A tabela das peças e dos totais. `filas`: [{ nome, detalhe, valor, foto }] (a fotografia, quando a há, é um endereço
   absoluto); `extras`: [[rótulo, valor], …] (os portes); `total`: [rótulo, valor]. */
export function tabelaArtigos({ filas, extras = [], total }) {
  const algumaFoto = filas.some((f) => f.foto);
  const colunas = algumaFoto ? ' colspan="2"' : '';
  const celulaDaFoto = (f) => {
    if (!algumaFoto) return '';
    const miolo = f.foto ? `<img src="${esc(f.foto)}" width="56" alt="" style="display:block;width:56px;height:auto;border:0;border-radius:8px;">` : '&nbsp;';
    return `<td valign="top" width="64" style="width:64px;padding:9px 12px 9px 0;border-bottom:1px solid ${C.linha};">${miolo}</td>`;
  };
  const linha = (f) => `
        <tr>
          ${celulaDaFoto(f)}
          <td class="t" style="padding:9px 0;border-bottom:1px solid ${C.linha};font-family:${FONTE};font-size:15px;line-height:22px;color:${C.tinta};"><strong>${esc(f.nome)}</strong>${f.detalhe ? `<br><span class="t2" style="font-size:13px;line-height:19px;color:${C.tintaSuave};">${esc(f.detalhe)}</span>` : ''}</td>
          <td align="right" valign="top" class="t" style="padding:9px 0 9px 12px;border-bottom:1px solid ${C.linha};font-family:${FONTE};font-size:15px;line-height:22px;color:${C.tinta};white-space:nowrap;">${dinheiro(f.valor)}</td>
        </tr>`;
  const extra = ([rotulo, valor]) => `
        <tr>
          <td${colunas} class="t2" style="padding:7px 0 0 0;font-family:${FONTE};font-size:14px;line-height:20px;color:${C.tintaSuave};">${esc(rotulo)}</td>
          <td align="right" class="t2" style="padding:7px 0 0 12px;font-family:${FONTE};font-size:14px;line-height:20px;color:${C.tintaSuave};white-space:nowrap;">${dinheiro(valor)}</td>
        </tr>`;
  return `<tr><td class="p" style="padding:6px 40px 0 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${filas.map(linha).join('')}${extras.map(extra).join('')}
        <tr>
          <td${colunas} class="t" style="padding:12px 0 0 0;font-family:${FONTE};font-size:17px;line-height:24px;font-weight:700;color:${C.tinta};">${esc(total[0])}</td>
          <td align="right" class="t" style="padding:12px 0 0 12px;font-family:${FONTE};font-size:17px;line-height:24px;font-weight:700;color:${C.tinta};white-space:nowrap;">${dinheiro(total[1])}</td>
        </tr>
      </table>
    </td></tr>`;
}

/* Uma lista de pares rótulo/valor (os dados do cliente, no email à loja). O valor já vem em HTML. */
export function ficha(pares) {
  const filas = pares.map(([rotulo, valor]) => `
        <tr>
          <td valign="top" width="110" class="t2" style="width:110px;padding:4px 12px 4px 0;font-family:${FONTE};font-size:14px;line-height:21px;color:${C.tintaSuave};white-space:nowrap;">${esc(rotulo)}:</td>
          <td valign="top" class="t" style="padding:4px 0;font-family:${FONTE};font-size:15px;line-height:21px;color:${C.tinta};">${valor}</td>
        </tr>`).join('');
  return `<tr><td class="p" style="padding:6px 40px 0 40px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${filas}
      </table></td></tr>`;
}

/* A referência Multibanco: texto vivo e monoespaçado, nunca imagem (o Outlook bloqueia imagens e a pessoa tem de a
   poder copiar). A caixa é da cor da marca, como o botão, com os números a branco e os rótulos a céu. `campos`:
   [[rótulo, valor, grande], …]. */
export function caixaMultibanco(campos) {
  const campo = (rotulo, valor, grande) => `
          <p style="margin:0 0 4px 0;font-family:${FONTE};font-size:12px;line-height:16px;color:${C.rotuloMarca};text-transform:uppercase;letter-spacing:1px;">${esc(rotulo)}</p>
          <p style="margin:0 0 ${grande ? '16' : '12'}px 0;font-family:'Courier New',Courier,monospace;font-size:${grande ? '28' : '20'}px;line-height:${grande ? '34' : '26'}px;font-weight:bold;color:${C.botaoTexto};letter-spacing:${grande ? '3' : '1'}px;white-space:nowrap;">${esc(valor)}</p>`;
  return `<tr><td class="p" style="padding:14px 40px 6px 40px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${C.marca}" style="background-color:${C.marca};border-radius:12px;">
        <tr><td align="center" style="padding:22px 24px 10px 24px;">
          ${campos.map(([r, v, g]) => campo(r, v, g)).join('')}
        </td></tr>
      </table>
    </td></tr>`;
}

/* O botão: VML para o Outlook clássico, tabela para os outros. 48 px de altura. */
export function botao(url, txt) {
  return `<tr><td align="center" class="p" style="padding:18px 40px 8px 40px;">
      <!--[if mso]>
      <v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${esc(url)}" style="height:48px;v-text-anchor:middle;width:260px;" arcsize="50%" strokecolor="${C.marca}" fillcolor="${C.marca}">
        <w:anchorlock/><center style="color:${C.botaoTexto};font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${esc(txt)}</center>
      </v:roundrect>
      <![endif]-->
      <!--[if !mso]><!-- -->
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        <tr><td align="center" bgcolor="${C.marca}" style="background-color:${C.marca};border-radius:999px;">
          <a href="${esc(url)}" style="display:block;min-width:180px;padding:14px 28px;font-family:${FONTE};font-size:15px;line-height:20px;font-weight:700;color:${C.botaoTexto};text-decoration:none;border-radius:999px;">${esc(txt)}</a>
        </td></tr>
      </table>
      <!--<![endif]-->
    </td></tr>`;
}

/* O documento inteiro: o logótipo, o título, o subtítulo (o número e a data), o corpo e o rodapé. `preheader` é a
   linha que a lista de mensagens mostra; `lingua` ('pt' | 'en') é a do documento. */
export function documento({ lingua = 'pt', assunto, preheader, titulo, subtitulo, corpo, logo, marca, rodape }) {
  return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html lang="${lingua === 'en' ? 'en-GB' : 'pt-PT'}" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<meta name="format-detection" content="telephone=no,date=no,address=no,email=no,url=no">
<title>${esc(assunto)}</title>
<!--[if mso]>
<xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml>
<style>table,td,div,p,a,h1,h2{font-family:Arial,sans-serif !important;}</style>
<![endif]-->
<style>
  html,body{margin:0 !important;padding:0 !important;width:100% !important;}
  body{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;}
  table{border-collapse:collapse;mso-table-lspace:0pt;mso-table-rspace:0pt;}
  img{border:0;outline:none;text-decoration:none;-ms-interpolation-mode:bicubic;display:block;}
  a[x-apple-data-detectors]{color:inherit !important;text-decoration:none !important;}
  @media only screen and (max-width:620px){
    .w{width:100% !important;}
    .p{padding-left:20px !important;padding-right:20px !important;}
    .h1{font-size:24px !important;line-height:30px !important;}
  }
  @media (prefers-color-scheme:dark){
    .bg:not([class^="x_"]){background-color:${E.fundo} !important;}
    .card:not([class^="x_"]){background-color:${E.cartao} !important;}
    .t:not([class^="x_"]),.t:not([class^="x_"]) *{color:${E.tinta} !important;}
    .t2:not([class^="x_"]),.t2:not([class^="x_"]) *{color:${E.tintaSuave} !important;}
    .hr:not([class^="x_"]){border-color:${E.linha} !important;}
  }
  [data-ogsb] .bg{background-color:${E.fundo} !important;}
  [data-ogsb] .card{background-color:${E.cartao} !important;}
  [data-ogsc] .t,[data-ogsc] .t *{color:${E.tinta} !important;}
  [data-ogsc] .t2,[data-ogsc] .t2 *{color:${E.tintaSuave} !important;}
</style>
</head>
<body class="bg" style="margin:0;padding:0;background-color:${C.fundo};">
<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${esc(preheader)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" class="bg" style="background-color:${C.fundo};">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" class="w card" style="width:600px;max-width:600px;background-color:${C.cartao};border-radius:24px;">
    <tr><td align="center" class="card" style="background-color:${C.cartao};padding:28px 40px 4px 40px;border-radius:24px 24px 0 0;">
      <img src="${esc(logo)}" width="200" alt="${esc(marca)}" style="display:block;width:200px;max-width:100%;height:auto;border:0;">
    </td></tr>
    <tr><td class="p" style="padding:16px 40px 2px 40px;">
      <h1 class="h1 t" style="margin:0 0 6px 0;font-family:${FONTE};font-size:26px;line-height:32px;font-weight:600;color:${C.tinta};">${esc(titulo)}</h1>
      <p class="t2" style="margin:0;font-family:${FONTE};font-size:14px;line-height:20px;color:${C.tintaSuave};">${esc(subtitulo)}</p>
    </td></tr>
${corpo}
    <tr><td style="padding:0 0 22px 0;font-size:0;line-height:0;">&nbsp;</td></tr>
  </table>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" class="w" style="width:600px;max-width:600px;">
    <tr><td align="center" class="t2" style="padding:18px 24px;font-family:${FONTE};font-size:12px;line-height:18px;color:${C.tintaSuave};">
      ${esc(rodape)}
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`;
}
