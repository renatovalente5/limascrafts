# Limas'Crafts — site

Site da **Limas'Crafts** (@limascrafts): cerâmica artística feita à mão por Clarisa Lima, no atelier em Paderne
(Albufeira, Algarve) — pratos, peixes, máscaras, espanta-espíritos, jarras e presépios. Escolhem-se as peças, juntam-se
ao pedido e o pedido segue já escrito por email (ou é copiado para a conversa do Instagram); a Clarisa responde com o
total, os portes e a forma de pagamento.

- Site: https://limascrafts.pt, em português, e em inglês em `/en/`; aberto ao Google desde 11 dez 2026. Desde 14 dez
  2026 é um Worker da Cloudflare só de ficheiros (`limascrafts-site`, na rota `limascrafts.pt/*`), publicado pelo
  `.github/workflows/publicar.yml` (o `scripts/preparar-cloudflare.sh` faz o `_redirects` e o `_headers`); antes era o
  GitHub Pages, que uma loja não pode usar. O Worker das encomendas lê o `loja.json` por uma ligação de serviço a ele.
  É a proposta C «Marafada», a que a Clarisa escolheu (2 dez 2026), com o logótipo DELA (o sol com o coração e a
  espiral, das etiquetas e do carimbo) melhorado; Shantell Sans + Signika. Os links das propostas B e C que ela
  recebeu (`/propostas/b/…`, `/propostas/c/…`) levam à mesma página do site (`src/reencaminhar.mjs`).
- Conteúdo: `content/marca.json`, `content/categorias.json` (5 categorias) e uma peça por ficheiro em
  `content/pecas/<id>.json` (o `<id>` é o endereço da ficha, `/pecas/<id>/`), com os campos em inglês ao lado
  («nome_en», «frase_en», «slug_en»…). Cada peça tem um `estado`: `a-venda`, `esgotada` (fica no site, no fim, sem
  «Juntar ao pedido») ou `escondida` (sai do site). As regras do conteúdo estão em `src/lib/regras.mjs` (as mesmas do
  painel da Clarisa, que as copia byte a byte): o gerador pára num problema que «bloqueia» e esconde uma peça que não
  se pode mostrar (`node scripts/test-regras.mjs`). As frases do site em inglês: `src/textos-en.mjs`; as páginas legais
  em inglês: `src/legal-en.mjs` (prevalece o português). Uma frase sem tradução para a construção.
- As 41 primeiras peças foram tiradas das publicações de @limascrafts (as fontes estão em cada uma, em `fonte`). Os
  preços são os que ela escreveu nas legendas ou nas fotografias (Black Friday 2025: «com desconto (ou sem
  desconto)»); onde não há preço fica «[por confirmar]». `confirmar` diz o que ainda é preciso perguntar.
- O que a Clarisa ainda não disse aparece «[por confirmar: …]» e o `testar.mjs --final` não deixa ir para o ar assim.
- Imagens: `media/fotos/` (recortes 4:5 das fotografias dela, sem os preços escritos por cima; as novas vêm do painel)
  → `scripts/imagens.py`, que corre na publicação (e no `construir.sh`), com cache em `.cache/imagens/` → `assets/img/`
  no site (`<nome>-<resumo>-<largura>.webp`, e `miniatura-<nome>.webp` para o painel). Logótipo: `assets/marca/` (de
  `_cliente/ferramentas/logo-dela.py` → `marca-site.mjs`).

```sh
sh scripts/construir.sh          # as fotografias (scripts/imagens.py) e _site/ nas duas línguas (local: node scripts/servir.mjs → http://127.0.0.1:8981)
node scripts/testar.mjs          # páginas e reencaminhamentos (contra a lista), ligações, línguas, o pedido, a lei
node scripts/test-pagamento.mjs  # no browser: o pedido que se paga no site e a página da encomenda, com um Worker a fingir
node scripts/test-voltar.mjs     # no browser: quem volta da página do pagamento sem pagar
```
