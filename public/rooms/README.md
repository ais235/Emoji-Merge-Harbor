# Ассеты комнат (`public/rooms/`)

Файлы из этой папки отдаются Vite как статика по URL с корня сайта: файл `public/rooms/hall-bg.webp` → путь **`/rooms/hall-bg.webp`**. Расширение любое (`.png`, `.webp`, `.jpg`…) — в коде указываете тот же путь, что и имя файла.

## Фоны комнат

Один файл на зону (по `zoneId` из `src/story/roomData.ts` и `src/types.ts`):

| Файл | Поле в `RoomVisual` |
|------|---------------------|
| `hall-bg.webp` | `bgImage: "/rooms/hall-bg.webp"` |
| `kitchen-bg.webp` | `bgImage: "/rooms/kitchen-bg.webp"` |
| `bedroom-bg.webp` | … и т.д. |

Рекомендуемые имена: **`<zoneId>-bg.webp`**, например `hall-bg.webp`.

Обычно для фонов удобен **PNG**; при желании можно **WebP** или **JPG** — главное, чтобы путь в `bgImage` совпадал с реальным именем файла.

## Спрайты предметов

Удобная схема — папка на зону + имя файла = **`upgradeId`** из `progressionData.ts`:

```text
public/rooms/hall/chair_fix.webp
public/rooms/hall/table_fix.webp
```

В `src/story/roomData.ts` путь к спрайту **прописывается автоматически**: функция `roomLayer` задаёт  
`imageSrc = /rooms/<zoneId>/<upgradeId>.webp`. Достаточно положить файл с таким именем в `public/rooms/<zoneId>/` и обновить страницу (отдельно дописывать `imageSrc` не нужно). Другой URL можно указать полем **`imageSrc`** внутри объекта, переданного в `roomLayer` (оно перекрывает значение по умолчанию).

Альтернатива без подпапок: **`/rooms/hall-chair_fix.webp`** — тогда в коде нужно явно передать `imageSrc`.

Имя файла предмета = **`upgradeId` + расширение** (ниже полный список). Папка = **`public/rooms/<zoneId>/`**.

### Координаты и имена файлов

**Позиция и размер (`x`, `y`, `size`) живут только в `roomData.ts`** (и в редакторе, пока вы не скопировали блок в файл). Они **никак не влияют** на имя картинки: файл всегда называется по **`upgradeId`**, а не по координатам.

### Почему `table_fix`, а шторы — `hall_window`

Имена заданы один раз в **`progressionData.ts`** как id улучшения — это исторический микс стилей:

- **`chair_fix`**, **`table_fix`** — ранние апгрейды с суффиксом `_fix` (связаны с сюжетом починки зала), без префикса `hall_`.
- **`hall_window`**, **`hall_light`** и др. — апгрейды с префиксом зоны **`hall_`**.

В игре важно одно: **имя файла спрайта = этот id + `.webp`** (или другое расширение), а в слое в `roomData` прописан **`imageSrc`**. Пока нет `imageSrc`, на сцене остаётся эмодзи, даже если PNG уже лежит в `public/rooms/`.

## Каталог предметов по зонам

### Основной зал (`hall`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Стул | `public/rooms/hall/chair_fix.webp` | `/rooms/hall/chair_fix.webp` |
| Стол | `public/rooms/hall/table_fix.webp` | `/rooms/hall/table_fix.webp` |
| Шторы | `public/rooms/hall/hall_window.webp` | `/rooms/hall/hall_window.webp` |
| Свет | `public/rooms/hall/hall_light.webp` | `/rooms/hall/hall_light.webp` |
| Картина | `public/rooms/hall/hall_picture.webp` | `/rooms/hall/hall_picture.webp` |
| Ковёр | `public/rooms/hall/hall_rug.webp` | `/rooms/hall/hall_rug.webp` |
| Ваза | `public/rooms/hall/hall_vase.webp` | `/rooms/hall/hall_vase.webp` |
| Часы | `public/rooms/hall/hall_clock.webp` | `/rooms/hall/hall_clock.webp` |

Фон: `public/rooms/hall-bg.webp`

### Кухня (`kitchen`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Плита | `public/rooms/kitchen/kitchen_stove.webp` | `/rooms/kitchen/kitchen_stove.webp` |
| Полки | `public/rooms/kitchen/kitchen_shelves.webp` | `/rooms/kitchen/kitchen_shelves.webp` |
| Холодильник | `public/rooms/kitchen/kitchen_fridge.webp` | `/rooms/kitchen/kitchen_fridge.webp` |
| Кухонный стол | `public/rooms/kitchen/kitchen_table.webp` | `/rooms/kitchen/kitchen_table.webp` |
| Шторы | `public/rooms/kitchen/kitchen_curtains.webp` | `/rooms/kitchen/kitchen_curtains.webp` |
| Раковина | `public/rooms/kitchen/kitchen_sink.webp` | `/rooms/kitchen/kitchen_sink.webp` |
| Кухонный уголок | `public/rooms/kitchen/kitchen_corner.webp` | `/rooms/kitchen/kitchen_corner.webp` |
| Кухонный шкаф | `public/rooms/kitchen/kitchen_cabinet.webp` | `/rooms/kitchen/kitchen_cabinet.webp` |

Фон: `public/rooms/kitchen-bg.webp`

### Спальня (`bedroom`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Кровать | `public/rooms/bedroom/bedroom_bed.webp` | `/rooms/bedroom/bedroom_bed.webp` |
| Шкаф | `public/rooms/bedroom/bedroom_wardrobe.webp` | `/rooms/bedroom/bedroom_wardrobe.webp` |
| Лампа | `public/rooms/bedroom/bedroom_lamp.webp` | `/rooms/bedroom/bedroom_lamp.webp` |
| Зеркало | `public/rooms/bedroom/bedroom_mirror.webp` | `/rooms/bedroom/bedroom_mirror.webp` |
| Ковёр | `public/rooms/bedroom/bedroom_rug.webp` | `/rooms/bedroom/bedroom_rug.webp` |
| Тумба | `public/rooms/bedroom/bedroom_nightstand.webp` | `/rooms/bedroom/bedroom_nightstand.webp` |
| Шторы | `public/rooms/bedroom/bedroom_curtains.webp` | `/rooms/bedroom/bedroom_curtains.webp` |
| Картина | `public/rooms/bedroom/bedroom_painting.webp` | `/rooms/bedroom/bedroom_painting.webp` |

Фон: `public/rooms/bedroom-bg.webp`

### Ванная (`bathroom`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Ванна | `public/rooms/bathroom/bathroom_bath.webp` | `/rooms/bathroom/bathroom_bath.webp` |
| Раковина | `public/rooms/bathroom/bathroom_sink.webp` | `/rooms/bathroom/bathroom_sink.webp` |
| Туалет | `public/rooms/bathroom/bathroom_toilet.webp` | `/rooms/bathroom/bathroom_toilet.webp` |
| Зеркало | `public/rooms/bathroom/bathroom_mirror.webp` | `/rooms/bathroom/bathroom_mirror.webp` |
| Полка | `public/rooms/bathroom/bathroom_rack.webp` | `/rooms/bathroom/bathroom_rack.webp` |
| Коврик | `public/rooms/bathroom/bathroom_mat.webp` | `/rooms/bathroom/bathroom_mat.webp` |
| Стиральная машина | `public/rooms/bathroom/bathroom_washer.webp` | `/rooms/bathroom/bathroom_washer.webp` |
| Занавески | `public/rooms/bathroom/bathroom_curtain.webp` | `/rooms/bathroom/bathroom_curtain.webp` |
| Растения | `public/rooms/bathroom/bathroom_plants.webp` | `/rooms/bathroom/bathroom_plants.webp` |
| Корзина для белья | `public/rooms/bathroom/bathroom_laundry_basket.webp` | `/rooms/bathroom/bathroom_laundry_basket.webp` |
| Свет | `public/rooms/bathroom/bathroom_light.webp` | `/rooms/bathroom/bathroom_light.webp` |

Фон: `public/rooms/bathroom-bg.webp`

### Терраса (`terrace`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Зонт | `public/rooms/terrace/terrace_umbrella.webp` | `/rooms/terrace/terrace_umbrella.webp` |
| Растения | `public/rooms/terrace/terrace_plants.webp` | `/rooms/terrace/terrace_plants.webp` |
| Стулья | `public/rooms/terrace/terrace_chairs.webp` | `/rooms/terrace/terrace_chairs.webp` |
| Стол | `public/rooms/terrace/terrace_table.webp` | `/rooms/terrace/terrace_table.webp` |
| Столик | `public/rooms/terrace/terrace_side_table.webp` | `/rooms/terrace/terrace_side_table.webp` |
| Барбекю гриль | `public/rooms/terrace/terrace_bbq.webp` | `/rooms/terrace/terrace_bbq.webp` |
| Кушетка | `public/rooms/terrace/terrace_chaise.webp` | `/rooms/terrace/terrace_chaise.webp` |
| Шезлонг | `public/rooms/terrace/terrace_sunlounger.webp` | `/rooms/terrace/terrace_sunlounger.webp` |
| Кормушка | `public/rooms/terrace/terrace_feeder.webp` | `/rooms/terrace/terrace_feeder.webp` |

Фон: `public/rooms/terrace-bg.webp`

### Офис (`office`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Ковёр | `public/rooms/office/office_rug.webp` | `/rooms/office/office_rug.webp` |
| Шкаф | `public/rooms/office/office_cabinet.webp` | `/rooms/office/office_cabinet.webp` |
| Картина | `public/rooms/office/office_painting.webp` | `/rooms/office/office_painting.webp` |
| Часы | `public/rooms/office/office_clock.webp` | `/rooms/office/office_clock.webp` |
| Стол | `public/rooms/office/office_desk.webp` | `/rooms/office/office_desk.webp` |
| Компьютер | `public/rooms/office/office_computer.webp` | `/rooms/office/office_computer.webp` |
| Глобус | `public/rooms/office/office_globe.webp` | `/rooms/office/office_globe.webp` |
| Кресло офисное | `public/rooms/office/office_task_chair.webp` | `/rooms/office/office_task_chair.webp` |
| Диван | `public/rooms/office/office_sofa.webp` | `/rooms/office/office_sofa.webp` |
| Кофейный столик | `public/rooms/office/office_coffee_table.webp` | `/rooms/office/office_coffee_table.webp` |
| Кресло обычное | `public/rooms/office/office_chair.webp` | `/rooms/office/office_chair.webp` |

Фон: `public/rooms/office-bg.webp`

### Лаунж (`lounge`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Бар | `public/rooms/lounge/lounge_bar.webp` | `/rooms/lounge/lounge_bar.webp` |
| Бутылки | `public/rooms/lounge/lounge_bottles.webp` | `/rooms/lounge/lounge_bottles.webp` |
| Музыка | `public/rooms/lounge/lounge_music.webp` | `/rooms/lounge/lounge_music.webp` |
| Диван | `public/rooms/lounge/lounge_sofa.webp` | `/rooms/lounge/lounge_sofa.webp` |
| Свет | `public/rooms/lounge/lounge_lights.webp` | `/rooms/lounge/lounge_lights.webp` |
| Табуреты | `public/rooms/lounge/lounge_stools.webp` | `/rooms/lounge/lounge_stools.webp` |
| Вывеска | `public/rooms/lounge/lounge_sign.webp` | `/rooms/lounge/lounge_sign.webp` |
| Столик | `public/rooms/lounge/lounge_table.webp` | `/rooms/lounge/lounge_table.webp` |

Фон: `public/rooms/lounge-bg.webp`

### Тайная комната (`secret`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Сейф | `public/rooms/secret/secret_safe.webp` | `/rooms/secret/secret_safe.webp` |
| Документы | `public/rooms/secret/secret_documents.webp` | `/rooms/secret/secret_documents.webp` |
| Карта | `public/rooms/secret/secret_map.webp` | `/rooms/secret/secret_map.webp` |
| Часы | `public/rooms/secret/secret_clock.webp` | `/rooms/secret/secret_clock.webp` |
| Странное | `public/rooms/secret/secret_curios.webp` | `/rooms/secret/secret_curios.webp` |
| Лампа | `public/rooms/secret/secret_desk_lamp.webp` | `/rooms/secret/secret_desk_lamp.webp` |
| Сундук | `public/rooms/secret/secret_chest.webp` | `/rooms/secret/secret_chest.webp` |
| Гобелен | `public/rooms/secret/secret_tapestry.webp` | `/rooms/secret/secret_tapestry.webp` |

Фон: `public/rooms/secret-bg.webp`

### Сад (`garden`)

| Предмет | Файл | `imageSrc` |
|---------|------|------------|
| Деревья | `public/rooms/garden/garden_trees.webp` | `/rooms/garden/garden_trees.webp` |
| Дорожки | `public/rooms/garden/garden_paths.webp` | `/rooms/garden/garden_paths.webp` |
| Фонтан | `public/rooms/garden/garden_fountain.webp` | `/rooms/garden/garden_fountain.webp` |
| Скамейка | `public/rooms/garden/garden_bench.webp` | `/rooms/garden/garden_bench.webp` |
| Цветы | `public/rooms/garden/garden_flowers.webp` | `/rooms/garden/garden_flowers.webp` |
| Калитка | `public/rooms/garden/garden_gate.webp` | `/rooms/garden/garden_gate.webp` |
| Статуя | `public/rooms/garden/garden_statue.webp` | `/rooms/garden/garden_statue.webp` |
| Пруд | `public/rooms/garden/garden_pond.webp` | `/rooms/garden/garden_pond.webp` |

Фон: `public/rooms/garden-bg.webp`

Путь **`imageSrc`** для слоя уже задаётся в коде через `roomLayer`; в таблице он показан для справки. Достаточно добавить файл по пути из колонки «Файл». Раскладку (`x`, `y`, `size`) по-прежнему можно править в «Редактор раскладки» и вставлять блок в `roomData.ts`.

## Когда виден редактор в UI

В режиме разработки (`npm run dev`) на экране комнаты есть кнопка «Редактор раскладки». В production-сборке тот же режим можно включить, открыв игру с параметром **`?roomEditor=1`** в адресной строке.

**Координаты и размеры после правок не живут сами по себе:** кнопка копирования только кладёт текст в буфер. Нужно вставить его в `src/story/roomData.ts` (заменить весь объект зоны в `ROOM_VISUALS`) и **сохранить файл (Ctrl+S)** — иначе F5 снова загрузит старые значения из кода.

## Подсказка по размеру

Блок сцены комнаты в UI сейчас **фиксированной высоты ~220px**, ширина — как у колонки приложения (до ~360px). Картинку фона обычно делают с запасом и под то же соотношение сторон, что и макет, чтобы `object-cover` не «съедал» важные края.
