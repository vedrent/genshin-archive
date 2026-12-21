import { readFileSync } from "node:fs";
import { openArchive } from "../database/archive.js";

const [argument, ...rest] = process.argv.slice(2);
if (!argument || rest.length) {
  console.error("Использование: npm run db:init | npm run db:seed | npm run db:populate | npm run db:import -- путь-к-файлу.json");
  process.exitCode = 1;
} else {
  try {
    const catalog = argument === "--catalog";
    const file = catalog ? new URL("../database/catalog-data.json", import.meta.url) :
      argument === "--seed" ? new URL("../database/seed.json", import.meta.url) : argument;
    const input = argument === "--init" ? null : JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    const archive = openArchive();
    try {
      if (argument === "--init") console.log("База данных готова.");
      else {
        const { total, changed } = archive.import(input, { addOnly: catalog });
        const action = catalog ? "Добавлено" : "Добавлено или обновлено";
        console.log(`Проверено записей: ${total}. ${action}: ${changed}.`);
      }
    } finally {
      archive.close();
    }
  } catch (error) {
    console.error(`Ошибка импорта: ${error.message}`);
    process.exitCode = 1;
  }
}
