import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { titleKey } from "../database/record-key.js";

const read = file => JSON.parse(readFileSync(new URL(`../database/${file}`, import.meta.url), "utf8"));
const statFormat = new Intl.NumberFormat("ru", { maximumFractionDigits: 2 });
const levels = [1, 6, 10];
const combat = [["combat1", "Обычная атака"], ["combat2", "Элементальный навык"], ["combat3", "Взрыв стихии"]];
const artifactEffects = read("artifact-effects.json");
const wiki = {
  characters: "https://wiki.hoyolab.com/m/genshin/aggregate/character?lang=ru-ru",
  weapons: "https://wiki.hoyolab.com/genshin/",
  artifacts: "https://wiki.hoyolab.com/pc/genshin/aggregate/5?lang=ru-ru"
};
const entries = {
  kaedeharakazuha: "https://wiki.hoyolab.com/pc/genshin/entry/22?lang=ru-ru",
  xingqiu: "https://wiki.hoyolab.com/m/genshin/entry/39?lang=ru-ru",
  favoniusgreatsword: "https://wiki.hoyolab.com/pc/genshin/entry/2018?lang=en-us"
};
const recordAliases = { "characters/kazuha": "gi-10000047" };
const knownMechanics = {
  kaedeharakazuha: [
    "Обычная серия состоит из пяти ударов. После элементального навыка атака в падении меняет урон на Анемо и создаёт стягивающий поток.",
    "Стягивает врагов и поднимает Кадзуху. Короткое нажатие доступно в воздухе, а удержание увеличивает радиус и урон.",
    "Клинок оставляет область периодического Анемо урона. Поле может поглотить один из четырёх элементов и наносить дополнительный урон."
  ]
};

function packageJson(archive, file, maxBuffer) {
  return JSON.parse(execFileSync("tar", ["-xOf", archive, file], { maxBuffer, windowsHide: true }));
}

function formatValue(value, percent = false, decimals = 2) {
  if (!Number.isFinite(value)) return "—";
  const scaled = percent ? value * 100 : value;
  const rounded = Math.round(scaled * 10 ** decimals) / 10 ** decimals;
  return `${statFormat.format(rounded)}${percent ? "%" : ""}`;
}

function talentRows(labels, data) {
  return (labels ?? []).flatMap(label => {
    const separator = label.indexOf("|");
    if (separator < 1) return [];
    const name = label.slice(0, separator);
    const pattern = label.slice(separator + 1);
    const parameters = [...pattern.matchAll(/\{(param\d+):[A-Z0-9]+\}/g)];
    if (!parameters.length || parameters.some(([, key]) => !data?.[key])) return [];
    const values = levels.map(level => pattern.replace(/\{(param\d+):([A-Z0-9]+)\}/g, (_, key, format) =>
      formatValue(data[key][level - 1], format.includes("P"), Number(format.match(/\d/)?.[0] ?? 2))));
    return [[name, ...values]];
  });
}

function statsAt(stats, curves, level, name) {
  const curve = curves[level]?.[stats.curve[name]];
  if (!Number.isFinite(curve)) return null;
  const ascension = stats.promotion.find(stage => stage.maxlevel >= level);
  return (stats.base[name] ?? 0) * curve + (ascension?.[name] ?? 0);
}

function markers(entry) {
  const text = entry.descriptionRaw?.replace(/<[^>]*>/g, "") ?? "";
  const tags = [
    [/элементальн[а-яё]*\s+навык/i, "Элементальный навык"],
    [/взрыв[а-яё]* стихии/i, "Взрыв стихии"],
    [/мастерств[а-яё]* стихий/i, "Мастерство стихий"],
    [/рассеиван/i, "Рассеивание"],
    [/бонус.*урона/i, "Бонус урона"],
    [/щит[а-яё]*(?:[^а-яё]|$)/i, "Щит"],
    [/лечен|восстанавлива[а-яё]* HP/i, "Лечение"],
    [/энерги/i, "Энергия"],
    [/откат|врем[яе]+ восстановлен/i, "Откат"]
  ].filter(([pattern]) => pattern.test(text)).map(([, tag]) => tag);
  const values = Array.from(new Set((text.match(/\d[\d ,]*(?:%| сек\.| ед\.)/g) ?? []).map(value => value.trim()))).slice(0, 7);
  return { name: entry.name, tags, values };
}

function characterProfile(root, data, key) {
  const talents = data.talents[key];
  if (!talents) return null;
  const stats = root.stats.characters[key];
  const curves = root.curve.characters;
  const abilities = combat.flatMap(([slot, label], index) => {
    const ability = talents[slot];
    if (!ability?.name) return [];
    const rows = talentRows(ability.attributes?.labels, root.stats.talents[key]?.[slot]);
    return [{ label, ...markers(ability), rows, description: knownMechanics[key]?.[index] ?? "" }];
  });
  const passives = Object.entries(talents).filter(([slot, talent]) => /^passive\d+$/.test(slot) && talent.name)
    .map(([, talent]) => markers(talent));
  const constellations = Object.entries(data.constellations[key] ?? {}).filter(([slot, talent]) => /^c[1-6]$/.test(slot) && talent.name)
    .map(([slot, talent]) => ({ rank: slot.slice(1), ...markers(talent) }));
  const statsRows = stats ? [1, 20, 40, 60, 80, 90].map(level =>
    [`${level}`, ...["hp", "attack", "defense"].map(name => formatValue(statsAt(stats, curves, level, name), false, 0))]) : [];
  return { abilities, passives, constellations, statsRows };
}

function weaponEffect(item, key) {
  if (!item.effectName) return null;
  const original = item.effectTemplateRaw?.replace(/<[^>]+>/g, "") ?? "";
  const description = new Map([
    ["favonius", "После критического попадания может образоваться комплект частиц, восстанавливающий 6 энергии. Шанс и интервал зависят от пробуждения."],
    ["sacrificial", "Урон элементальным навыком может сбросить его откат. Шанс и минимальный интервал зависят от пробуждения."],
    ["freedomsworn", "Реакции дают талисманы. Два талисмана усиливают атаку отряда и урон обычных, заряженных и падающих атак на 12 сек. Следующие талисманы недоступны на 20 сек."],
    ["amenomakageuchi", "После элементального навыка накапливаются семена. Взрыв стихии поглощает их и возвращает энергию за каждое. Хранится до трёх семян."],
    ["ironsting", "Нанесение элементального урона повышает весь последующий урон. Бонус складывается до двух раз."]
  ]);
  const family = key.startsWith("favonius") ? "favonius" : key.startsWith("sacrificial") ? "sacrificial" : key;
  const labels = Array.from({ length: Math.max(...[1, 2, 3, 4, 5].map(rank => item[`r${rank}`]?.values?.length ?? 0)) },
    (_, index) => {
      if (family === "favonius" || family === "sacrificial") return ["Шанс", "Интервал, сек."][index] ?? `Параметр ${index + 1}`;
      if (family === "freedomsworn") return ["Урон владельца", "Урон атак отряда", "Сила атаки отряда"][index] ?? `Параметр ${index + 1}`;
      const marker = `{${index}}`;
      const at = original.indexOf(marker);
      if (at >= 0 && /^\s*сек/.test(original.slice(at + marker.length))) return `Время ${index + 1}, сек.`;
      return `Параметр ${index + 1}`;
    });
  const ranks = [1, 2, 3, 4, 5].filter(rank => item[`r${rank}`]?.values?.length).map(rank =>
    [`${rank}`, ...labels.map((_, index) => item[`r${rank}`].values[index] ?? "—")]);
  return { ...markers({ name: item.effectName, descriptionRaw: original }), description: description.get(family) ?? "", labels, ranks };
}

function weaponProfile(root, item, key) {
  const stats = root.stats.weapons[key];
  const curves = root.curve.weapons;
  const maxLevel = stats?.promotion.at(-1)?.maxlevel ?? 1;
  const statsRows = stats ? [1, 20, 40, 50, 60, 70, 80, 90].filter(level => level <= maxLevel).map(level => [
    `${level}`,
    formatValue(statsAt(stats, curves, level, "attack"), false, 0),
    formatValue(statsAt(stats, curves, level, "specialized"), item.baseStatText?.includes("%"), 1)
  ]) : [[`1`, formatValue(item.baseAtkValue, false, 0), item.baseStatText ?? "—"]];
  return { statName: item.mainStatText ?? "", statsRows, effect: weaponEffect(item, key) };
}

function baseBonus(item, key) {
  const text = item.effect2Pc;
  if (!text) return "";
  if (key === "obsidiancodex") return "На поле под Благословением Ночного духа владелец получает 15% бонуса урона.";
  if (key === "scrolloftheheroofcindercity") return "При Вспышке Ночного духа у союзника владелец получает 6 энергии.";
  const element = text.match(/(\d+%) бонус (Анемо|Гео|Электро|Гидро|Пиро|Крио|Дендро) урона/i);
  if (element) return `Урон стихии ${element[2]}: +${element[1]}.`;
  const patterns = [
    ["Сила атаки", /сил[ау] атаки/i], ["Защита", /защит[ау]/i],
    ["Максимальное HP", /[HН][PР]/i], ["Мастерство стихий", /мастерств[оо] стихий/i],
    ["Шанс критического попадания", /шанс крит/i], ["Восстановление энергии", /восстановления энергии/i],
    ["Физический урон", /физ\. урон/i], ["Урон взрыва стихии", /урон взрыва стихии/i],
    ["Урон элементального навыка", /урон элементального навыка/i],
    ["Прочность щита", /прочность щита/i], ["Получаемое лечение", /получаемое лечение/i],
    ["Бонус лечения", /лечени/i], ["Урон атак в падении", /урон атак в падении/i],
    ["Урон обычных и заряженных атак", /урон обычной и заряженной/i],
    ["Сопротивление Пиро", /Пиро сопротивление/i], ["Сопротивление Электро", /Электро сопротивление/i],
    ["Сопротивление всем стихиям", /сопротивление ко всем/i]
  ];
  const name = patterns.find(([, rule]) => rule.test(text))?.[0];
  const amount = text.match(/\d+(?:,\d+)?%?/)?.[0];
  if (!name || !amount) throw new Error(`У набора ${key} не классифицирован бонус двух предметов.`);
  return `${name}: +${amount}.`;
}

function artifactProfile(item, key) {
  const slots = [["flower", "Цветок жизни"], ["plume", "Перо смерти"], ["sands", "Пески времени"], ["goblet", "Кубок пространства"], ["circlet", "Корона разума"]];
  const bonuses = [];
  if (item.effect1Pc) {
    const element = item.effect1Pc.match(/(Гидро|Крио|Пиро|Электро)/)?.[0];
    const amount = item.effect1Pc.match(/\d+%/)?.[0];
    if (element && amount) bonuses.push([1, `Полученный статус ${element} держится на ${amount} меньше.`]);
  }
  if (item.effect2Pc) bonuses.push([2, baseBonus(item, key)]);
  if (item.effect4Pc && !artifactEffects[key]) throw new Error(`Нет редакторской формулировки для ${key}.`);
  if (item.effect4Pc) bonuses.push([4, artifactEffects[key]]);
  return { rarities: item.rarityList, bonuses, pieces: slots.flatMap(([key, slot]) => item[key]?.name ? [[slot, item[key].name]] : []) };
}

try {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error("Укажите файл genshin-db-5.2.15.tgz.");
  const pack = packageJson(file, "package/package.json", 100_000);
  if (pack.name !== "genshin-db" || pack.version !== "5.2.15") throw new Error("Ожидается genshin-db@5.2.15.");
  const root = packageJson(file, "package/src/min/data.min.json", 240 * 1024 * 1024);
  const data = root.data.Russian;
  const records = [...read("seed.json"), ...read("catalog-data.json")];
  const result = {};
  for (const [category, create] of Object.entries({
    characters: (_, key) => characterProfile(root, data, key),
    weapons: (item, key) => weaponProfile(root, item, key),
    artifacts: artifactProfile
  })) {
    const index = new Map();
    for (const [key, item] of Object.entries(data[category])) {
      index.set(`gi-${item.id}`, [key, item]);
      index.set(titleKey(category, item.name), [key, item]);
    }
    for (const record of records.filter(row => row.category === category)) {
      const match = index.get(recordAliases[`${category}/${record.slug}`] ?? record.slug) ?? index.get(titleKey(category, record.title));
      if (!match) throw new Error(`Не найдена запись ${category}/${record.slug}.`);
      const [key, item] = match;
      const profile = create(item, key);
      if (!profile) throw new Error(`Нет подробных сведений для ${category}/${record.slug}.`);
      result[`${category}/${record.slug}`] = { ...profile, wiki: entries[key] ?? wiki[category] };
    }
  }
  writeFileSync(new URL("../database/record-details.json", import.meta.url), `${JSON.stringify(result)}\n`);
  console.log(`Подготовлено подробных карточек: ${Object.keys(result).length}.`);
} catch (error) {
  console.error(`Ошибка подготовки карточек: ${error.message}`);
  process.exitCode = 1;
}
