"""Сборка и упаковка под порталы: release/<площадка>/
  build/            — сборка (в .gitignore)
  lenas-cafe.zip    — архив для кабинета, index.html в корне (в .gitignore).
                      Без точек в имени: GameMonetize отвергает «-0.13.0.zip».

  python scripts/pack-release.py [crazygames,gamepix,gamemonetize,y8]

Проверяет: index.html в корне архива, внешние адреса в сборке — только SDK своей
площадки, номера игры из release/ids.json заполнены, размер архива.
Медиа (иконки, обложки, скриншоты, ролик) — в promo/, см. docs/vypusk-portaly.md.
"""
import json, re, subprocess, sys, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VER = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
IDS = json.loads((ROOT / 'release/ids.json').read_text(encoding='utf-8'))
LOCAL = ROOT / 'release/ids.local.json'  # ключ ByteBrew, не в git
if LOCAL.exists(): IDS |= json.loads(LOCAL.read_text(encoding='utf-8'))
SDK_HOST = {'crazygames': 'sdk.crazygames.com', 'gamepix': 'integration.gamepix.com', 'y8': 'cdn.y8.com', 'gamemonetize': 'api.gamemonetize.com'}
NEED_IDS = {'y8': ['y8App', 'y8Game'], 'gamemonetize': ['gamemonetizeGame'], 'gamepix': [], 'crazygames': ['bytebrewApp', 'bytebrewKey', 'privacyContact']}
# Адреса из строк лицензий, пространств имён SVG и документации React ссылками не являются.
NOT_LINKS = {'www.w3.org', 'react.dev', 'reactjs.org', 'fb.me', 'github.com', 'motion.dev'}

problems = []
for p in (sys.argv[1].split(',') if len(sys.argv) > 1 else ['crazygames', 'gamepix', 'gamemonetize', 'y8']):
    d = ROOT / 'release' / p
    subprocess.run(f'npx vite build --mode {p} --logLevel error', shell=True, check=True, cwd=ROOT)
    build = d / 'build'
    html = (build / 'index.html').read_text(encoding='utf-8')
    hosts = set(re.findall(r'https?://([^/"\'\s)]+)', html))
    for js in (build / 'assets').glob('*.js'):
        hosts |= set(re.findall(r'https?://([a-z0-9.-]+\.[a-z]{2,})', js.read_text(encoding='utf-8', errors='ignore')))
    foreign = sorted(h for h in hosts if h != SDK_HOST[p] and h not in NOT_LINKS)
    if foreign: problems.append(f'{p}: внешние адреса в сборке: {", ".join(foreign)}')
    if 'debugcheck' in html or 'sdk-stub' in html: problems.append(f'{p}: в сборке тестовый скрипт')
    for k in NEED_IDS[p]:
        if not IDS.get(k): problems.append(f'{p}: release/ids.json или ids.local.json — пусто «{k}» (см. docs/analitika.md, пересобрать)')
    for z in d.glob('*.zip'): z.unlink()
    zp = d / 'lenas-cafe.zip'
    with zipfile.ZipFile(zp, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted(build.rglob('*')):
            if f.is_file(): z.write(f, f.relative_to(build).as_posix())
    names = zipfile.ZipFile(zp).namelist()
    if 'index.html' not in names: problems.append(f'{p}: в корне архива нет index.html')
    mb = zp.stat().st_size / 1e6
    print(f'{p} {VER}: {zp.relative_to(ROOT)}  {mb:.2f} МБ, файлов {len(names)}')

print('\n'.join(['', 'замечания:'] + ['  - ' + x for x in problems]) if problems else '\nзамечаний нет')
