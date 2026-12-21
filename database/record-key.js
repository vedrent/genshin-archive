export function titleKey(category, title) {
  const name = title.normalize("NFC").toLocaleLowerCase("ru").replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]+/gu, "");
  return `${category}/${name}`;
}
