import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { validateRecord } from "../database/categories.js";
import { titleKey } from "../database/record-key.js";

const version = "5.2.15";
const release = "7.2";
const sourceUrl = `https://www.npmjs.com/package/genshin-db/v/${version}`;
const materialKinds = new Map([
  ["Улучшение персонажей/оружия", "Улучшение персонажей и оружия"],
  ["Материал улучшения персонажей/оружия", "Улучшение персонажей и оружия"],
  ["Возвышение персонажей", "Возвышение персонажей"],
  ["Материал возвышения персонажа", "Возвышение персонажей"],
  ["Возвышение оружия", "Возвышение оружия"],
  ["Таланты персонажей", "Таланты персонажей"],
  ["Опыт персонажа", "Опыт персонажа"],
  ["Улучшение оружия", "Улучшение оружия"],
  ["Материал пробуждения", "Пробуждение оружия"],
  ["Руда для ковки", "Руда для ковки"]
]);
const specialtyRegions = {
  Мондштадта: "Мондштадт", "Ли Юэ": "Ли Юэ", Инадзумы: "Инадзума", Сумеру: "Сумеру",
  Фонтейна: "Фонтейн", Натлана: "Натлан", Снежной: "Снежная", "Нод-Края": "Нод-Край"
};
const statLabels = {
  FIGHT_PROP_CHARGE_EFFICIENCY: "Восстановление энергии",
  FIGHT_PROP_ELEMENT_MASTERY: "Мастерство стихий",
  FIGHT_PROP_CRITICAL: "Шанс критического попадания",
  FIGHT_PROP_CRITICAL_HURT: "Критический урон"
};
const bonuses = [
  [/силу атаки на (\d+%)/i, "Сила атаки"],
  [/защиту на (\d+%)/i, "Защита"],
  [/макс\. HP на (\d+%?)/i, "Максимальное HP"],
  [/мастерство стихий на (\d+)/i, "Мастерство стихий"],
  [/шанс крит\. попадания на (\d+%)/i, "Шанс критического попадания"],
  [/восстановления энергии на (\d+%)/i, "Восстановление энергии"],
  [/физ\. урон на (\d+%)/i, "Физический урон"],
  [/урон взрыва стихии на (\d+%)/i, "Урон взрыва стихии"]
];

function documentFrom(archive, file, maxBuffer) {
  return execFileSync("tar", ["-xOf", archive, file], { maxBuffer, windowsHide: true });
}

function obtainMethods(sources = []) {
  const patterns = [
    [/алхими|создаётся|создается/i, "алхимия"],
    [/подземель/i, "подземелья"],
    [/выпадает|противник|побед|монстр/i, "награды за победу над противниками"],
    [/собира|найти в дик|в дикой природ/i, "сбор в открытом мире"],
    [/купить|продаётся|магазин/i, "торговцы"],
    [/кузниц|ковк/i, "ковка"]
  ];
  return patterns.filter(([pattern]) => sources.some(source => pattern.test(source))).map(([, label]) => label);
}

function setBonus(effect) {
  const element = effect?.match(/(\d+%) бонус (Анемо|Гео|Электро|Гидро|Пиро|Крио|Дендро) урона/i);
  if (element) return `Урон стихии ${element[2]}: +${element[1]}.`;
  for (const [pattern, name] of bonuses) {
    const stat = effect?.match(pattern);
    if (stat) return `${name}: +${stat[1]}.`;
  }
  return "";
}

function costIndex(items, folder) {
  const index = new Map();
  for (const item of Object.values(items)) {
    const ids = new Set(Object.values(item.costs ?? {}).flatMap(tier => tier.map(cost => cost.id)));
    for (const id of ids) {
      if (!index.has(id)) index.set(id, new Set());
      index.get(id).add(folder === "talents" ? `таланты: ${item.name}` : item.name);
    }
  }
  return index;
}

function convert(root) {
  const data = root.data.Russian;
  const seed = JSON.parse(readFileSync(new URL("../database/seed.json", import.meta.url), "utf8"));
  const records = JSON.parse(readFileSync(new URL("../database/catalog-notes.json", import.meta.url), "utf8"));
  const names = new Set([...seed, ...records].map(row => titleKey(row.category, row.title)));
  records.forEach(validateRecord);
  function add(category, folder, key, item, fields) {
    if (!Number.isSafeInteger(item.id) || !item.name || !/[\p{Script=Cyrillic}]/u.test(item.name)) return;
    const name = titleKey(category, item.name);
    if (names.has(name)) return;
    const firstVersion = root.version[folder]?.[key];
    if (firstVersion && !/^\d+\.\d+$/.test(firstVersion)) return;
    if (firstVersion && firstVersion.localeCompare(release, "en", { numeric: true }) > 0) return;
    const record = {
      category,
      slug: `gi-${item.id}`,
      title: item.name,
      ...fields,
      sourceName: "genshin-db · русская локализация",
      sourceUrl,
      sourceVersion: `genshin-db ${version} / Genshin Impact ${release}`
    };
    validateRecord(record);
    names.add(name);
    records.push(record);
  }

  for (const [key, item] of Object.entries(data.characters)) {
    const { weaponText: weapon, elementText: element, rarity } = item;
    if (!weapon || !element || item.elementType === "ELEMENT_NONE" || !item.region) continue;
    const talents = data.talents[key];
    const base = root.stats.characters[key]?.base;
    const gameplay = [
      base ? `На 1-м уровне: HP ${Math.round(base.hp)}, атака ${Math.round(base.attack)}, защита ${Math.round(base.defense)}.` : "",
      item.substatText ? `Характеристика возвышения: ${statLabels[item.substatType] ?? item.substatText}.` : "",
      talents?.combat2?.name ? `Элементальный навык: «${talents.combat2.name}».` : "",
      talents?.combat3?.name ? `Взрыв стихии: «${talents.combat3.name}».` : ""
    ].filter(Boolean).join(" ");
    const lore = [
      `Регион: ${item.region}.`,
      item.affiliation ? `Принадлежность: ${item.affiliation}.` : "",
      item.birthday ? `День рождения: ${item.birthday}.` : "",
      item.constellation ? `Созвездие: ${item.constellation}.` : ""
    ].filter(Boolean).join(" ");
    add("characters", "characters", key, item, {
      summary: `${rarity} ★ · ${element} · ${weapon} · ${item.region}.`,
      facts: { element, weapon, region: item.region, rarity: String(rarity) },
      gameplay,
      lore
    });
  }

  for (const [key, item] of Object.entries(data.weapons)) {
    // У одноимённых временных клинков квеста отличаются характеристики.
    if (key.startsWith("prizedisshinblade") || !Number.isFinite(item.baseAtkValue)) continue;
    const stat = statLabels[item.mainStatType] ?? (item.mainStatText || "Отсутствует");
    const parts = [`Базовая атака на 1-м уровне: ${Math.round(item.baseAtkValue)}.`];
    if (item.baseStatText) parts.push(`Дополнительный параметр: ${stat} (${item.baseStatText} на 1-м уровне).`);
    if (item.effectName) parts.push(`Пассивный эффект: «${item.effectName}».`);
    add("weapons", "weapons", key, item, {
      summary: `Тип: ${item.weaponText} · ${item.rarity} ★.`,
      facts: { weapon: item.weaponText, rarity: String(item.rarity), stat },
      gameplay: parts.join(" "),
      lore: "История оружия пока не подготовлена."
    });
  }

  const usage = [costIndex(data.characters, "characters"), costIndex(data.weapons, "weapons"), costIndex(data.talents, "talents")];
  for (const [key, item] of Object.entries(data.materials)) {
    const localName = item.typeText?.match(/^Диковинка (.+)$/)?.[1];
    const region = specialtyRegions[localName];
    const kind = region ? "Местная диковинка" : materialKinds.get(item.typeText);
    if (!kind || !(item.sources?.length || usage.some(index => index.has(item.id)))) continue;
    const parts = [`Категория: ${kind}.`];
    const methods = obtainMethods(item.sources);
    if (region) parts.push(`Регион сбора: ${region}.`);
    if (methods.length) parts.push(`Способы получения: ${methods.join(", ")}.`);
    const examples = usage.flatMap(index => Array.from(index.get(item.id) ?? []).slice(0, 5));
    if (examples.length) parts.push(`Примеры применения: ${examples.join(", ")}.`);
    add("materials", "materials", key, item, {
      summary: region ? `${kind} · ${region}.` : `${kind}${item.rarity ? ` · ${item.rarity} ★` : ""}.`,
      facts: { kind, region: region ?? "Тейват" },
      content: parts.join(" ")
    });
  }

  for (const [key, item] of Object.entries(data.artifacts)) {
    const rarity = Math.max(...item.rarityList);
    const pieces = ["flower", "plume", "sands", "goblet", "circlet"].map(slot => item[slot]?.name).filter(Boolean);
    const bonus = setBonus(item.effect2Pc);
    const parts = [`Редкость: ${item.rarityList.join(" или ")} ★.`];
    if (pieces.length) parts.push(`Предметы набора: ${pieces.join(", ")}.`);
    if (bonus) parts.push(`Бонус двух предметов: ${bonus}`);
    add("artifacts", "artifacts", key, item, {
      summary: `Набор артефактов. Максимальная редкость — ${rarity} ★.`,
      facts: { rarity: String(rarity) },
      content: parts.join("\n\n")
    });
  }

  for (const [key, item] of Object.entries(data.geographies)) {
    if (!item.areaName || !item.regionName || !root.version.geographies[key] || item.showOnlyUnlocked) continue;
    add("world", "geographies", key, item, {
      summary: `Точка обзора · ${item.regionName}.`,
      facts: { kind: "Точка обзора", region: item.regionName },
      content: `Точка обзора из географического архива. Регион: ${item.regionName}. Область: ${item.areaName}.`
    });
  }
  return records;
}

try {
  const [archive, ...rest] = process.argv.slice(2);
  if (!archive || rest.length) throw new Error(`Укажите файл genshin-db-${version}.tgz.`);
  const manifest = JSON.parse(documentFrom(archive, "package/package.json", 100_000));
  if (manifest.name !== "genshin-db" || manifest.version !== version) {
    throw new Error(`Ожидается опубликованный genshin-db@${version}.`);
  }
  const root = JSON.parse(documentFrom(archive, "package/src/min/data.min.json", 240 * 1024 * 1024));
  const records = convert(root);
  if (!records.length) throw new Error("Сборка не содержит подходящих записей.");
  writeFileSync(new URL("../database/catalog-data.json", import.meta.url), `${JSON.stringify(records, null, 2)}\n`);
  console.log(`Подготовлено записей: ${records.length}.`);
} catch (error) {
  console.error(`Ошибка подготовки каталога: ${error.message}`);
  process.exitCode = 1;
}
