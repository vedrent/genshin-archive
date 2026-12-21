import { existsSync, readFileSync } from "node:fs";

const books = JSON.parse(readFileSync(new URL("../database/book-resources.json", import.meta.url), "utf8"));
const bookImages = new Set(Object.keys(books).filter(slug =>
  existsSync(new URL(`../public/images/records/books/${slug}.webp`, import.meta.url))));

let collection = { images: {} };
try {
  collection = JSON.parse(readFileSync(new URL("../public/images/records.json", import.meta.url), "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}

export function recordImage(record) {
  if (record.category === "books" && bookImages.has(record.slug)) {
    return {
      url: `/assets/images/records/books/${record.slug}.webp`,
      source: books[record.slug].illustration,
      attribution: "Teyvatica"
    };
  }
  const image = collection.images[`${record.category}/${record.slug}`];
  if (!image) return null;
  return { url: `/assets/${image.file}`, source: collection.base + image.source, attribution: "genshin.dev" };
}

export function bookText(record) {
  return record.category === "books" ? books[record.slug]?.text : undefined;
}
