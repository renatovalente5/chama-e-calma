#!/usr/bin/env python3
"""Os vídeos da capa: de media/videos/<nome>.mp4 para assets/video/<nome>.mp4 + <nome>-poster.webp e content/videos.json.

O poster é o primeiro fotograma (o vídeo começa nele, sem salto). A ordem em content/videos.json é a ordem dos nomes.
<nome>-paisagem.mp4 é a versão deitada do mesmo vídeo, para os ecrãs largos (fica em «paisagem» no <nome>).

    python3 scripts/videos.py
"""
import json, os, shutil, site, subprocess, sys, tempfile
sys.path.append(site.getusersitepackages())
from PIL import Image

RAIZ = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
ORIGEM, DESTINO = os.path.join(RAIZ, 'media', 'videos'), os.path.join(RAIZ, 'assets', 'video')
os.makedirs(DESTINO, exist_ok=True)
nomes = sorted(f[:-4] for f in os.listdir(ORIGEM) if f.endswith('.mp4'))
for f in os.listdir(DESTINO):
    if f.split('.')[0].removesuffix('-poster') not in nomes:
        os.remove(os.path.join(DESTINO, f))
def medidas(src):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                          '-of', 'csv=p=0', src], capture_output=True, text=True, check=True).stdout
    return tuple(map(int, out.strip().split(',')[:2]))
saida = {}
for n in nomes:
    src = os.path.join(ORIGEM, n + '.mp4')
    w, h = medidas(src)
    shutil.copyfile(src, os.path.join(DESTINO, n + '.mp4'))
    with tempfile.TemporaryDirectory() as t:
        png = os.path.join(t, 'p.png')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-frames:v', '1', png], check=True)
        Image.open(png).convert('RGB').save(os.path.join(DESTINO, n + '-poster.webp'), 'WEBP', quality=82, method=6)
    print(f'{n}: {w}×{h}, {os.path.getsize(src) / 1e6:.1f} MB')
    if n.endswith('-paisagem'):
        continue
    saida[n] = {'w': w, 'h': h}
for n in nomes:
    if n.endswith('-paisagem') and n.removesuffix('-paisagem') in saida:
        w, h = medidas(os.path.join(ORIGEM, n + '.mp4'))
        saida[n.removesuffix('-paisagem')]['paisagem'] = {'w': w, 'h': h}
json.dump(saida, open(os.path.join(RAIZ, 'content', 'videos.json'), 'w'), indent=1)
print(len(saida), 'vídeos em assets/video/')
