/**
 * Путь к файлу из `public/` с учётом `base` из vite.config.
 *
 * Абсолютный путь вида `/avatars/lena_neutral.webp` ведёт в корень домена, а в
 * подпапке (itch.io, GitHub Pages) игра живёт по адресу вроде `/game/` — и такие
 * картинки отдают 404. Половина путей в данных записана абсолютными, поэтому
 * каждый, кто подставляет их в `src`, обязан прогнать путь через эту функцию.
 */
export function publicAssetUrl(path: string): string {
  const trimmed = path.trim();
  if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith("data:")) return trimmed;
  const rel = trimmed.replace(/^\/+/, "");
  return `${import.meta.env.BASE_URL}${rel}`.replace(/\/{2,}/g, "/");
}
