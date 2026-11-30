# Аватары полевых диалогов (`FieldDialogPanel`)

URL в игре: `/avatars/{npc}_{emotion}.webp`, где `npc` из кода — **`lena`** или **`tom`**.

## Текущие файлы в репозитории

**Лена (`lena`):**

| Файл | Эмоция в коде (`emotion`) |
|------|---------------------------|
| `lena_neutral.webp` | `neutral` (по умолчанию) |
| `lena_happy.webp` | `happy` |
| `lena_worried.webp` | `worried` |
| `lena_surprised.webp` | `surprised` |

**Том (`tom`):**

| Файл | Эмоция в коде (`emotion`) |
|------|---------------------------|
| `tom_neutral.webp` | `neutral` |
| `tom_proud.webp` | `proud` |
| `tom_sheepish.webp` | `sheepish` |

Допустимые эмоции в типе `NPCEmotion`: `neutral` | `happy` | `worried` | `surprised` | `proud` | `sheepish`. Если для пары npc+эмоции файла ещё нет, показывается эмодзи (fallback в компоненте).

Рекомендуемый кадр: бюст, достаточное разрешение под **object-fit: cover**, **object-position: top**.
