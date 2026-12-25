"""Подписанный AAB для Google Play: release/android/lenas-cafe-<версия>.aab (в .gitignore).

  npm run release:android        (docs/vypusk-google-play.md)

Собирает веб-часть, кладёт её в обёртку, собирает AAB и проверяет: внешних адресов и
кода рекламы и аналитики в сборке нет, архив подписан ключом загрузки, внутри —
только что собранная веб-часть.
"""
import hashlib, json, os, re, subprocess, sys, zipfile, shutil
from pathlib import Path

sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parent.parent
VER = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))['version']
WEB, OUT = ROOT / 'release/android/build', ROOT / 'release/android' / f'lenas-cafe-{VER}.aab'
KEYS = Path(os.environ.get('LENAS_CAFE_KEYS') or Path.home() / '.android-keys/lenas-cafe')
NOT_LINKS = {'www.w3.org', 'react.dev', 'reactjs.org', 'fb.me', 'github.com', 'motion.dev', 'capacitorjs.com', 'tailwindcss.com'}

if not (KEYS / 'keystore.properties').exists() or not (KEYS / 'upload.jks').exists():
    sys.exit(f'нет ключа загрузки в {KEYS} — без него AAB не подписать (docs/vypusk-google-play.md)')
run = lambda cmd, cwd=ROOT: subprocess.run(cmd, shell=True, check=True, cwd=cwd)
run('npm run --silent build:android')
gradlew = '.\\gradlew.bat' if os.name == 'nt' else './gradlew'
run(f'{gradlew} bundleRelease assembleRelease --console=plain -q', ROOT / 'android')
run(f'{gradlew} --stop -q', ROOT / 'android')  # демон Gradle держит память ещё три часа

problems = []
for f in WEB.rglob('*'):
    if f.suffix not in ('.js', '.html', '.css'): continue
    s = f.read_text(encoding='utf-8', errors='ignore')
    foreign = {h for h in re.findall(r'https?://([a-z0-9.-]+\.[a-z]{2,})', s) if h not in NOT_LINKS}
    if foreign: problems.append(f'внешние адреса в {f.name}: {", ".join(sorted(foreign))}')
    if 'ByteBrewSDK' in s: problems.append(f'код ByteBrew в {f.name}')

built = ROOT / 'android/app/build/outputs/bundle/release/app-release.aab'
with zipfile.ZipFile(built) as z:
    names = z.namelist()
    if not any(re.fullmatch(r'META-INF/.+\.RSA', n) for n in names): problems.append('AAB не подписан')
    for f in WEB.rglob('*'):
        if not f.is_file(): continue
        n = 'base/assets/public/' + f.relative_to(WEB).as_posix()
        if n not in names or hashlib.md5(z.read(n)).digest() != hashlib.md5(f.read_bytes()).digest():
            problems.append(f'в AAB нет файла из веб-сборки или он другой: {n}'); break
if problems: sys.exit('НЕ ГОТОВО:\n' + '\n'.join('  - ' + p for p in problems))
shutil.copy2(built, OUT)
a, b, c = map(int, VER.split('.'))
print(f'готово: {OUT.relative_to(ROOT)}  {OUT.stat().st_size / 1e6:.1f} МБ, версия {VER}, versionCode {a * 10000 + b * 100 + c}')
