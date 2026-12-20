/** Словарь языка одним чанком: все *.json этой папки. Грузит src/i18n/index.ts. */
const parts = import.meta.glob<Record<string, string>>("./**/*.json", { eager: true, import: "default" });
export default Object.assign({}, ...Object.values(parts)) as Record<string, string>;
