#!/usr/bin/env python3
"""As fotografias do site da Limas'Crafts em versões para a web (correr à mão quando mudar alguma coisa em media/).

Lê   media/fotos/*.jpg (recortes 4:5 das publicações dela: _cliente/ferramentas/fotos.py)
Escreve assets/img/<nome>-<largura>.webp (+ <nome>-<maior>.jpg, para as partilhas) e content/imagens.json

    python3 scripts/imagens.py
"""
import json, os, site, sys
sys.path.append(site.getusersitepackages())
from PIL import Image, ImageOps

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SAIDA = os.path.join(RAIZ, 'assets', 'img')
LARGURAS = [360, 720, 1080]
os.makedirs(SAIDA, exist_ok=True)
for f in os.listdir(SAIDA):
    os.remove(os.path.join(SAIDA, f))
manifesto = {}
d = os.path.join(RAIZ, 'media', 'fotos')
for f in sorted(os.listdir(d)):
    if not f.lower().endswith('.jpg'):
        continue
    nome = f[:-4]
    im = ImageOps.exif_transpose(Image.open(os.path.join(d, f))).convert('RGB')
    ws = [w for w in LARGURAS if w < im.width] + [min(im.width, LARGURAS[-1])]
    ws = sorted(set(ws))
    for w in ws:
        h = round(im.height * w / im.width)
        r = im if w == im.width else im.resize((w, h), Image.LANCZOS)
        r.save(os.path.join(SAIDA, f'{nome}-{w}.webp'), 'WEBP', quality=80, method=6)
    r.save(os.path.join(SAIDA, f'{nome}-{ws[-1]}.jpg'), 'JPEG', quality=84, optimize=True, progressive=True)
    manifesto[nome] = {'w': ws[-1], 'h': round(im.height * ws[-1] / im.width), 'larguras': ws}
json.dump(manifesto, open(os.path.join(RAIZ, 'content', 'imagens.json'), 'w'), indent=1, ensure_ascii=False)
print(len(manifesto), 'imagens')
