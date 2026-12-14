// O FICHEIRO DAS PEÇAS PARA O GOOGLE (14 dez 2026): o https://limascrafts.pt/google-produtos.xml, que o Merchant Center
// da Clarisa vai buscar todos os dias para as peças aparecerem no Shopping do Google. São as peças do site com preço,
// com os mesmos dados da ficha (o Google compara-os com os dados estruturados e recusa a peça quando não batem): uma
// esgotada vai como out_of_stock, e uma escondida sai daqui (o Google tira-a na busca seguinte). Os portes são os de
// Portugal continental, como nos dados estruturados; os pesos vão também, para os portes por peso no Merchant Center.
// Só em português: o Merchant Center está só para Portugal. O formato: o RSS 2.0 com os campos g: do Google.
import { MARCA, pecas, categoriaDa, jpgDe, absoluto, esc, tx, esgotada } from './util.mjs';
import { portesDeUma } from './paginas.mjs';

/** O texto do ficheiro (feito na construção portuguesa). */
export function feedGoogle() {
  const itens = pecas.filter((p) => typeof p.preco === 'number').map((p) => {
    const nome = tx(p, 'nome');
    const frase = String(tx(p, 'frase') ?? '').trim();
    const envio = portesDeUma(p);
    const cat = categoriaDa(p);
    return [
      '<item>',
      `<g:id>${esc(p.id)}</g:id>`,
      `<title>${esc(nome.slice(0, 150))}</title>`,
      `<description>${esc((frase || nome).slice(0, 5000))}</description>`,
      `<link>${esc(absoluto(`/pecas/${p.id}/`))}</link>`,
      `<g:image_link>${esc(jpgDe(p.fotos[0]))}</g:image_link>`,
      ...p.fotos.slice(1, 11).map((f) => `<g:additional_image_link>${esc(jpgDe(f))}</g:additional_image_link>`),
      `<g:availability>${esgotada(p) ? 'out_of_stock' : 'in_stock'}</g:availability>`,
      `<g:price>${p.preco.toFixed(2)} EUR</g:price>`,
      '<g:condition>new</g:condition>',
      `<g:brand>${esc(MARCA.nome)}</g:brand>`,
      '<g:identifier_exists>no</g:identifier_exists>',
      cat ? `<g:product_type>${esc(tx(cat, 'nome'))}</g:product_type>` : '',
      typeof p.peso === 'number' && p.peso > 0 ? `<g:shipping_weight>${p.peso} g</g:shipping_weight>` : '',
      envio !== null ? `<g:shipping><g:country>PT</g:country><g:price>${envio} EUR</g:price></g:shipping>` : '',
      '</item>',
    ].filter(Boolean).join('');
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n<channel>\n<title>${esc(MARCA.nome)}</title>\n<link>${esc(absoluto('/'))}</link>\n<description>${esc(`As peças da ${MARCA.nome}`)}</description>\n${itens.join('\n')}\n</channel>\n</rss>\n`;
}
