#!/usr/bin/env python3
"""As versões web das fotografias do site da Limas'Crafts (corre na publicação, no GitHub Actions, antes do
src/build.mjs; e no scripts/construir.sh).

Lê:
  media/fotos/<nome>.jpg   as fotografias (recortes 4:5; o painel da Clarisa carrega lá as novas)

Escreve em .cache/imagens/ (fica entre publicações: cada ficheiro leva no nome um resumo do original, por isso só se
refaz o que mudou), e o src/build.mjs copia-as para _site/assets/img/:
  <nome>-<resumo>-<largura>.webp   nas larguras que a fotografia aguenta (nunca se aumenta)
  <nome>-<resumo>-<grande>.webp    a «grande» (até 1440 px), quando o original passa da maior largura: só a capa do
                                   início a usa (a ecrã inteiro no computador); o srcset das outras páginas fica igual
  <nome>-<resumo>-<largura>.jpg    a maior das larguras, para os cartões de partilha (WhatsApp, Facebook)
  miniatura-<nome>.webp            320 px, a lista do PAINEL (https://limascrafts.pt/assets/img/miniatura-<nome>.webp)
  manifesto.json                   {fotos: {nome: {resumo, larguras, largura, altura, grande, ficheiros}}}

    python3 scripts/imagens.py
(No Mac, o Pillow está no python3 do sistema, nas bibliotecas do utilizador: sem o -I.)"""
import hashlib
import json
import os
import site
import sys

sys.path.append(site.getusersitepackages())

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
FOTOS = os.path.join(RAIZ, 'media', 'fotos')
CACHE = os.path.join(RAIZ, '.cache', 'imagens')

LARGURAS = [360, 720, 1080]
GRANDE = 1440   # fora do VERSAO de propósito: juntá-la não muda o nome das versões que já estão no ar
QUALIDADE_WEBP = 80
QUALIDADE_JPG = 84
MINIATURA = 320
VERSAO = f'v1-{LARGURAS}-{QUALIDADE_WEBP}-{QUALIDADE_JPG}-{MINIATURA}'


def resumo(caminho):
    h = hashlib.sha256(VERSAO.encode())
    with open(caminho, 'rb') as f:
        h.update(f.read())
    return h.hexdigest()[:10]


def guardar(im, destino, formato):
    if os.path.exists(destino):
        return
    tmp = destino + '.tmp'
    if formato == 'webp':
        im.save(tmp, 'WEBP', quality=QUALIDADE_WEBP, method=6)
    else:
        im.save(tmp, 'JPEG', quality=QUALIDADE_JPG, optimize=True, progressive=True)
    os.replace(tmp, destino)


def versoes(nome, origem, Image, ImageOps):
    h = resumo(origem)
    marca = os.path.join(CACHE, f'{nome}-{h}.json')
    if os.path.exists(marca):
        dados = json.load(open(marca))
        # (as da cache de antes da «grande» não têm a chave: refazem-se, e o guardar() só escreve o que falta)
        if 'grande' in dados and all(os.path.exists(os.path.join(CACHE, f)) for f in dados['ficheiros']):
            return dados
    # exif_transpose: uma fotografia do telemóvel deitada no ficheiro fica de pé (como o telemóvel a mostra)
    im = ImageOps.exif_transpose(Image.open(origem)).convert('RGB')
    larguras = sorted(set([w for w in LARGURAS if w < im.width] + [min(im.width, LARGURAS[-1])]))
    ficheiros = []
    for w in larguras:
        alto = round(im.height * w / im.width)
        reduzida = im if w == im.width else im.resize((w, alto), Image.LANCZOS)
        f = f'{nome}-{h}-{w}.webp'
        guardar(reduzida, os.path.join(CACHE, f), 'webp')
        ficheiros.append(f)
    grande = min(im.width, GRANDE) if im.width > larguras[-1] else None
    if grande:
        f = f'{nome}-{h}-{grande}.webp'
        guardar(im if grande == im.width else im.resize((grande, round(im.height * grande / im.width)), Image.LANCZOS),
                os.path.join(CACHE, f), 'webp')
        ficheiros.append(f)
    maior = larguras[-1]
    alto = round(im.height * maior / im.width)
    f = f'{nome}-{h}-{maior}.jpg'
    guardar(im if maior == im.width else im.resize((maior, alto), Image.LANCZOS), os.path.join(CACHE, f), 'jpg')
    ficheiros.append(f)
    # a do painel: nome fixo de propósito (o painel só sabe o nome da fotografia, e uma fotografia nova tem sempre um
    # nome novo: o conteúdo de um nome nunca muda). Refaz-se se o original mudar.
    f = f'miniatura-{nome}.webp'
    destino = os.path.join(CACHE, f)
    if os.path.exists(destino):
        os.remove(destino)
    p = im.copy()
    p.thumbnail((MINIATURA, MINIATURA), Image.LANCZOS)
    guardar(p, destino, 'webp')
    ficheiros.append(f)
    dados = {'resumo': h, 'larguras': larguras, 'largura': maior, 'altura': alto, 'grande': grande, 'ficheiros': ficheiros}
    with open(marca, 'w') as fh:
        json.dump(dados, fh)
    return dados


def principal():
    from PIL import Image, ImageOps
    os.makedirs(CACHE, exist_ok=True)
    manifesto = {'fotos': {}}
    for f in sorted(os.listdir(FOTOS)):
        nome, ext = os.path.splitext(f)
        if ext.lower() != '.jpg':
            continue
        manifesto['fotos'][nome] = versoes(nome, os.path.join(FOTOS, f), Image, ImageOps)
    # tira da cache o que já não é de nenhuma fotografia de agora (trocadas ou apagadas)
    vivos = {'manifesto.json'}
    for nome, d in manifesto['fotos'].items():
        vivos.update(d['ficheiros'])
        vivos.add(f'{nome}-{d["resumo"]}.json')
    for f in os.listdir(CACHE):
        if f not in vivos:
            os.remove(os.path.join(CACHE, f))
    with open(os.path.join(CACHE, 'manifesto.json'), 'w', encoding='utf-8') as fh:
        json.dump(manifesto, fh, ensure_ascii=False, indent=1)
    print(f'imagens: {len(manifesto["fotos"])} fotografias')


if __name__ == '__main__':
    principal()
