#!/bin/sh
# Constrói as três propostas num só site: A na raiz, B e C em /propostas/b/ e /propostas/c/
# (os ficheiros partilhados — letras, imagens, CSS e JS — ficam só na A; a B e a C usam-nos de lá).
#   sh scripts/construir.sh                                                pré-visualização local (http://127.0.0.1:8981)
#   sh scripts/construir.sh /limascrafts https://renatovalente5.github.io  o GitHub Pages
set -e
cd "$(dirname "$0")/.."
B="${1:-}"
S="${2:-http://127.0.0.1:8981}"
V="$(date +%s | tail -c 7)"
# a barrinha para trocar de proposta mostra as que existem
P="{\"a\":\"$B\""
for v in b c; do [ -f "src/$v.mjs" ] && P="$P,\"$v\":\"$B/propostas/$v\""; done
P="$P}"
node src/build.mjs --variante=a --base="$B" --base-img="$B" --site="$S" --propostas="$P" --saida=_site --versao="$V"
for v in b c; do
  if [ -f "src/$v.mjs" ]; then
    node src/build.mjs --variante=$v --base="$B/propostas/$v" --base-img="$B" --site="$S" --propostas="$P" --saida=_site/propostas/$v --versao="$V"
  fi
done
