"""Нарезка промо под кабинеты: promo/media-<версия>/ из арта, скриншотов и роликов.

  python scripts/promo-media.py      (после npm run promo)

crazygames/ — обложки 1920×1080, 800×1200, 800×800 и ролики, которые начинаются с
обложки (так просит площадка: миниатюра плавно переходит в ролик), без звука, до 20 с.
Арт не меняется от версии к версии, поэтому берётся из последней папки promo/art-*.
"""
import json, subprocess
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
VER = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
P = ROOT / 'promo'
ART = sorted(P.glob('art-*'))[-1]
SHOTS, VID, OUT = P / f'shots-{VER}', P / f'video-{VER}', P / f'media-{VER}'
CG = OUT / 'crazygames'
CG.mkdir(parents=True, exist_ok=True)

def cut(src, size, name, cy=0.5, cx=0.5):
    """Вписать с обрезкой: cx, cy — какая часть кадра важна (0 — лево/верх, 1 — право/низ)."""
    im = Image.open(src).convert('RGB')
    w, h = size
    k = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = round((im.width - w) * cx), round((im.height - h) * cy)
    im = im.crop((x, y, x + w, y + h))
    out = OUT / name
    im.save(out, **({'quality': 92} if out.suffix == '.jpg' else {}))
    return out

for c in 'ab':
    for s in [(1920, 1080), (1280, 720), (1360, 850), (760, 570), (512, 384), (512, 340)]:
        cut(ART / f'cover-{c}.png', s, f'cover-{c}-{s[0]}x{s[1]}.jpg', cx=0.8)
    for s in (512, 256):
        cut(ART / f'icon-{c}.png', (s, s), f'icon-{c}-{s}x{s}.png')
    cut(ART / f'icon-{c}.png', (512, 512), f'icon-{c}-512x512.jpg')
cut(ART / 'portrait-key.png', (1080, 1920), 'portrait-1080x1920.jpg')
for f in sorted(SHOTS.glob('landscape-*.png')):
    cut(f, (1280, 720), f'shot-1280x720-{f.stem[len("landscape-"):]}.jpg')

covers = {'landscape-1920x1080': cut(ART / 'cover-b.png', (1920, 1080), 'crazygames/cover-landscape-1920x1080.png'),
          'tall23-1080x1620': cut(ART / 'portrait-key.png', (1080, 1620), 'crazygames/_tall.png', cy=0.87)}
cut(ART / 'portrait-key.png', (800, 1200), 'crazygames/cover-portrait-800x1200.png', cy=0.87)
cut(ART / 'icon-a.png', (800, 800), 'crazygames/cover-square-800x800.png')

ff = lambda *a: subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *map(str, a)], check=True)
land = VID / 'landscape-1920x1080.mp4'
ff('-i', land, '-vf', 'scale=1280:720', '-c:v', 'libx264', '-crf', '23', '-an', '-movflags', '+faststart', OUT / 'gameplay-1280x720.mp4')
ff('-ss', '3', '-t', '6', '-i', land, '-vf', 'fps=12,scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', OUT / 'gameplay-640x360.gif')
for stem, cover in covers.items():
    ff('-loop', '1', '-t', '1.0', '-framerate', '30', '-i', cover, '-i', VID / f'{stem}.mp4', '-filter_complex',
       '[0:v]format=yuv420p,setsar=1,fps=30,settb=AVTB[c];[1:v]format=yuv420p,setsar=1,fps=30,settb=AVTB[v];[c][v]xfade=transition=fade:duration=0.4:offset=0.6',
       '-t', '19.8', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-movflags', '+faststart', CG / f'video-{stem.split("-")[1]}.mp4')
(OUT / 'crazygames/_tall.png').unlink()
for f in sorted(OUT.rglob('*')):
    if f.is_file(): print(f'{f.relative_to(P)}  {f.stat().st_size / 1e6:.2f} МБ')
