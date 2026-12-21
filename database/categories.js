export const categories = {
  characters: { label: "Персонажи", description: "Способности, характеристики и истории.", fields: {
    element: "Стихия", weapon: "Оружие", region: "Регион", rarity: "Редкость"
  }, filters: ["element", "weapon", "rarity"], tabs: true },
  weapons: { label: "Оружие", description: "Типы, свойства и происхождение.", fields: {
    weapon: "Тип", rarity: "Редкость", stat: "Дополнительная характеристика"
  }, filters: ["weapon", "rarity"], tabs: true },
  materials: { label: "Материалы", description: "Способы получения и применение.", fields: {
    kind: "Категория", region: "Регион"
  }, filters: ["kind", "region"], content: "Получение и применение" },
  artifacts: { label: "Артефакты", description: "Наборы, бонусы и история.", fields: {
    rarity: "Максимальная редкость"
  }, filters: ["rarity"], content: "Бонусы набора и история" },
  books: { label: "Книги", description: "Тома и краткие пересказы.", fields: {
    volume: "Том", region: "Регион"
  }, filters: ["region"], content: "Краткий пересказ" },
  story: { label: "Сюжет", description: "Задания и ключевые события.", fields: {
    region: "Регион", kind: "Тип задания"
  }, filters: ["region", "kind"], content: "Краткий пересказ" },
  world: { label: "Мир", description: "Регионы и организации Тейвата.", fields: {
    kind: "Тип записи", region: "Регион"
  }, filters: ["kind", "region"], content: "Сведения" }
};

export function getCategory(key) {
  return Object.hasOwn(categories, key) ? categories[key] : undefined;
}

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readText(value, label, max, required = true) {
  if (!required && value == null) return "";
  if (typeof value !== "string") throw new InputError(`Поле «${label}» должно быть текстом.`);
  const text = value.normalize("NFC").trim();
  if (text.length > max || (required && !text) || text.includes("\0")) {
    throw new InputError(`Некорректное поле «${label}». Допустимо до ${max} символов${required ? ", поле обязательно" : ""}.`);
  }
  return text;
}

export function validateRecord(input) {
  if (!isObject(input)) throw new InputError("Ожидается объект записи.");
  const category = readText(input.category, "Раздел", 30);
  const config = getCategory(category);
  if (!config) throw new InputError("Выберите раздел архива.");
  const slug = readText(input.slug, "Идентификатор", 64);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new InputError("Идентификатор должен содержать латинские строчные буквы, цифры и дефисы между словами.");
  }
  if (!isObject(input.facts) || Object.keys(input.facts).some(key => !Object.hasOwn(config.fields, key))) {
    throw new InputError("Характеристики должны соответствовать выбранному разделу.");
  }
  const facts = Object.fromEntries(Object.entries(config.fields).map(([key, label]) => {
    const text = readText(input.facts[key], label, 100);
    if (key === "rarity" && !/^[1-5]$/.test(text)) throw new InputError("Редкость должна составлять от 1 до 5 звёзд.");
    return [key, text];
  }));
  const sourceUrl = readText(input.sourceUrl, "URL источника", 1000);
  const parsedUrl = URL.parse(sourceUrl);
  if (!parsedUrl || !["http:", "https:"].includes(parsedUrl.protocol) || parsedUrl.username || parsedUrl.password) {
    throw new InputError("Укажите URL источника на http или https без учётных данных.");
  }
  const sourceDate = readText(input.sourceDate, "Дата источника", 10, false);
  if (sourceDate) {
    const date = new Date(sourceDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) || !Number.isFinite(date.valueOf()) || date.toISOString().slice(0, 10) !== sourceDate) {
      throw new InputError("Укажите действительную дату источника в формате ГГГГ-ММ-ДД.");
    }
  }
  const title = readText(input.title, "Название", 140);
  return {
    category, slug, title, sortName: title.toLocaleLowerCase("ru").replaceAll("ё", "е"),
    summary: readText(input.summary, "Краткое описание", 550),
    facts: JSON.stringify(facts),
    factText: Object.values(facts).join(" "),
    gameplay: config.tabs ? readText(input.gameplay, "Игровые механики", 5000) : "",
    lore: config.tabs ? readText(input.lore, "Лор", 5000) : "",
    content: config.tabs ? "" : readText(input.content, config.content, 5000),
    sourceName: readText(input.sourceName, "Название источника", 160),
    sourceUrl: parsedUrl.href,
    sourceDate,
    sourceVersion: readText(input.sourceVersion, "Версия источника", 50, false)
  };
}
