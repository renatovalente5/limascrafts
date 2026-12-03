# Limas'Crafts — site

Pedido do Renato (30 nov 2026): site para a marca Limas'Crafts (@limascrafts, Clarisa Lima, cerâmica artística em
Paderne, Albufeira), alojado no GitHub Pages para mostrar à cliente. Foram três propostas (A, B, C); à Clarisa só
foram a B e a C (1 dez). Ela escolheu a C «Marafada» («mais fun»), quer o site em português e inglês e pagamentos no
site, e TEM logótipo (nas etiquetas, no cartão e no carimbo de barro; não aparece no Instagram) — 3 dez: «Sim, avança».

## O que se sabe (fontes em content/*.json e _cliente/notas/)
- Instagram: 1381 publicações (2014–2026), sem afixadas nem destaques. Facebook «Limas'Crafts»: email
  limascrafts@gmail.com, 43 recomendações. Sem site.
- Vende «venda e revenda»: lojas no Algarve e no Buçaco, encomendas personalizadas, envios para Portugal e Europa.
- Ela não gosta de imagens feitas por IA (publicação de 10 abr 2026): só fotografias verdadeiras dela.
- Conversas de 1 a 3 dez (Instagram e WhatsApp): `_cliente/notas/conversa-1-a-3-dez.md`.

## Como está feito
- Gerador Node sem dependências (`src/`): `site.mjs` (o desenho), `layout.mjs`, `paginas.mjs`, `partes.mjs`,
  `conteudo.mjs` (textos + legal-comum), `util.mjs`; `assets/js/site.js`, `assets/css/site.css` + `comum.css`.
- Duas línguas: o `build.mjs` corre uma vez por língua (`--lingua=pt|en`). Os modelos usam sempre o caminho
  português ('/loja/pratos/') e o `url()` traduz ('/en/shop/plates/'); `t('frase')` → `src/textos-en.mjs`;
  `tx(o, 'campo')` → os campos «_en» do JSON. hreflang em cada página e o botão PT/EN na cápsula.
- Pedido = cesto no localStorage (o mesmo nas duas línguas) → email (mailto) ou Instagram (copia o texto e abre
  ig.me/m/limascrafts). O site.js escreve-o na língua da página.
- Reencaminhamentos: os links antigos `/propostas/b|c/…` (a lista é história: `src/reencaminhar.mjs`).
- Domínio: limascrafts.pt (comprado pelo Renato na Hostinger a 3 dez 2026). Os nameservers são os da Cloudflare
  (kelly/toby, zona no plano Free), com os registos do GitHub Pages em «DNS only»: A/AAAA e www → github.io. O
  backoffice e os pagamentos vão depois para um Worker na mesma zona.

## Por confirmar com a Clarisa
- Preços (a maioria), portes, prazo, pagamentos (quer pagar no site), nome/NIF/morada para as páginas legais.
- O logótipo: o dela decalcado («fiel») ou com a geometria limpa («melhorado», o que está no site).
- A revisão do inglês. A fotografia do atelier (o original) e uma dela (opcional). Se dá workshops.
- Quando for para o ar a sério: tirar o noindex (`--final=sim`) e fazer o sitemap com as duas línguas.
