# Limas'Crafts — site (protótipo para mostrar à Clarisa)

Pedido do Renato (30 nov 2026): site para a marca Limas'Crafts (@limascrafts, Clarisa Lima, cerâmica artística em
Paderne, Albufeira), com um logótipo (ela não tem), alojado no GitHub Pages para mostrar à cliente.

## O que se sabe (fontes em content/*.json e _cliente/notas/)
- Instagram: 1381 publicações (2014–2026), sem afixadas nem destaques. Facebook «Limas'Crafts»: email
  limascrafts@gmail.com, 43 recomendações. Sem site, sem WhatsApp público.
- Direct (30 nov): perguntou «Faz com shopify?» → pensa numa loja; ainda não aceitou o site sem compromisso.
- Vende «venda e revenda»: lojas no Algarve e no Buçaco, encomendas personalizadas, envios para Portugal e Europa.
- Ela não gosta de imagens feitas por IA (publicação de 10 abr 2026): só fotografias verdadeiras dela.

## Como está feito
- Gerador Node sem dependências (`src/`), três propostas COMPLETAS e diferentes (regra do Renato):
  A «Azulejo» (raiz), B «Assinatura» (/propostas/b/), C «Marafada» (/propostas/c/). Cada uma com o seu logótipo.
- Partilhado: `src/util.mjs`, `conteudo.mjs` (textos + legal-comum 1.1.3), `partes.mjs` (cartão, ficha, pedido,
  encomenda), `paginas.mjs`, `layout.mjs`, `assets/js/site.js`, `assets/css/comum.css`.
- Próprio de cada proposta: `src/<v>.mjs` e `assets/css/<v>.css`.
- Pedido = cesto no localStorage → email (mailto) ou Instagram (copia o texto e abre ig.me/m/limascrafts).
- Por confirmar com a Clarisa: preços (a maioria), portes, prazo, pagamentos, nome/NIF/morada; o logótipo.
