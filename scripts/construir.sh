#!/bin/sh
# Constrói o site da Limas'Crafts em _site/: o português na raiz e o inglês em /en/. Primeiro as versões web das
# fotografias (scripts/imagens.py, com cache em .cache/imagens/); a construção portuguesa limpa a pasta, copia os
# ficheiros partilhados (letras, imagens, CSS e JS) e escreve os reencaminhamentos de /propostas/b/ e
# /propostas/c/ (os links das propostas que a Clarisa recebeu a 1 dez 2026) para as mesmas páginas na raiz.
#   sh scripts/construir.sh                                                pré-visualização local (http://127.0.0.1:8981)
#   sh scripts/construir.sh /limascrafts https://renatovalente5.github.io  o GitHub Pages
#   sh scripts/construir.sh "" https://limascrafts.pt sim                  o site no ar, aberto ao Google (--final=sim)
#   LC_API=http://127.0.0.1:8958 sh scripts/construir.sh                   com o endereço do Worker das encomendas (data-api)
set -e
cd "$(dirname "$0")/.."
B="${1:-}"
S="${2:-http://127.0.0.1:8981}"
F="${3:-}"
V="$(date +%s | tail -c 7)"
"${PYTHON:-python3}" scripts/imagens.py
node src/build.mjs --lingua=pt --limpar --base="$B" --site="$S" --saida=_site --versao="$V" ${F:+--final=$F} ${LC_API:+--api=$LC_API}
node src/build.mjs --lingua=en --base="$B" --site="$S" --saida=_site --versao="$V" ${F:+--final=$F} ${LC_API:+--api=$LC_API}
