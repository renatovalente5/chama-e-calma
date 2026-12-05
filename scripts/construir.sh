#!/bin/sh
# Constrói o site em _site/: a proposta A «Vinho», que a Joyce escolheu a 4 dez 2026 (a B e a C saíram nesse dia).
#   sh scripts/construir.sh                                                pré-visualização local (http://127.0.0.1:8985)
#   sh scripts/construir.sh "" https://chamaecalma.pt                       o GitHub Pages (no domínio)
set -e
cd "$(dirname "$0")/.."
B="${1:-}"
S="${2:-http://127.0.0.1:8985}"
V="$(date +%s | tail -c 7)"
node src/build.mjs --variante=a --base="$B" --base-img="$B" --site="$S" --saida=_site --versao="$V"
