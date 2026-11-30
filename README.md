# Limas'Crafts — site

Site da **Limas'Crafts** (@limascrafts): cerâmica artística feita à mão por Clarisa Lima, no atelier em Paderne
(Albufeira, Algarve) — pratos, peixes, máscaras, espanta-espíritos, jarras e presépios. Escolhem-se as peças, juntam-se
ao pedido e o pedido segue já escrito por email (ou é copiado para a conversa do Instagram); a Clarisa responde com o
total, os portes e a forma de pagamento.

- Pré-visualização: https://renatovalente5.github.io/limascrafts/ (noindex). Três sites para a marca escolher, cada um
  com o seu logótipo, cabeçalho, rodapé, início, loja e ficha (o conteúdo, o pedido e os textos legais são os mesmos):
  - A «Azulejo» na raiz — branco de barro e azul-cobalto, o peixe-esqueleto da travessa dela; Aleo + Atkinson Hyperlegible Next;
  - B «Assinatura» em `/propostas/b/` — o nome manuscrito com um coração, verde-oliva e terracota; Epilogue;
  - C «Marafada» em `/propostas/c/` — a cara das «meninas sonhadoras», turquesa e coral; Shantell Sans + Inclusive Sans.
- Conteúdo: `content/marca.json` e `content/pecas.json` (41 peças em 5 categorias, com as publicações de origem). O que
  a Clarisa ainda não disse aparece «[por confirmar: …]» e o `testar.mjs --final` não deixa ir para o ar assim.
- Imagens: `media/fotos/` (recortes 4:5 das fotografias dela, sem os preços escritos por cima) → `scripts/imagens.py` →
  `assets/img/`. Logótipos: `assets/marca/` (desenhados para ela; ela não tinha logótipo).

```sh
python3 scripts/imagens.py      # versões web das fotografias (só quando media/ muda)
sh scripts/construir.sh          # gera _site/ (local: node scripts/servir.mjs → http://127.0.0.1:8981)
node scripts/testar.mjs          # ligações, imagens, partilhas, noindex, o pedido e as frases que a lei proíbe
```
