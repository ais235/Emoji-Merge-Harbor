# Исходники арта комнат, хаба и поля

Не путать с `art/sheets`: те листы режет `npm run icons` в иконки предметов.

| Файл | Куда ушло |
|------|-----------|
| `lounge-sheet.png`, `secret-sheet.png`, `garden-sheet.png` | мебель `public/rooms/<зона>/<upgradeId>.png` (slice.py, ≤300 px) |
| `field-sheet.png` | `public/field/crate.webp`, `crate_hint.webp`, `cobweb.webp` (128 px) |
| — | фоны `public/rooms/<зона>-bg.webp`, фасад `public/hub/facade-old.webp` / `facade-new.webp` (1280×720) |

| `facade-s1.png`, `facade-s3.png` | этапы фасада 25% и 75% (`public/hub/facade-s1|s3.webp`) |
| `facade-s2-gen.png` | этап 50%: генератор сдвигал плющ и фонари, поэтому `facade-s2.webp` собран из этапа 75% с подменой только ящиков (без цветов) и тёмной витрины из этой картинки |

Генератор — Codex через `gen.py` из скилла gamedev-pipeline, библия стиля —
`art/style_bible.txt`, задания — `prompts/JOBS*.json`. Фасад-new — правка
фасада-old с ним же в референсе: окна и дома совпадают по пикселям, поэтому хаб
плавно смешивает их по прогрессу ремонта.
