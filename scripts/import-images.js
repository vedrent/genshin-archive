import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const commit = "f0014c3389bcf7969bde19a9d7c53837a2b3ce18";
const raw = `https://raw.githubusercontent.com/genshindev/api/${commit}/`;
const manifestFile = new URL("../public/images/records.json", import.meta.url);
const aliases = {
  kaedeharakazuha: "kazuha",
  kamisatoayaka: "ayaka",
  kamisatoayato: "ayato",
  kujousara: "sara",
  raidenshogun: "raiden",
  sangonomiyakokomi: "kokomi"
};
const normalize = value => String(value ?? "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const local = relative => new URL(`../${relative}`, import.meta.url);
const readJson = async url => JSON.parse(await readFile(url, "utf8"));
const remote = async url => {
  const response = await fetch(url, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} для ${url}`);
  return response;
};

function packageJson(archive, file, maxBuffer) {
  return JSON.parse(execFileSync("tar", ["-xOf", archive, file], { maxBuffer, windowsHide: true }));
}

function imageExtension(buffer) {
  if (buffer.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (buffer.subarray(0, 4).toString() === "RIFF" && buffer.subarray(8, 12).toString() === "WEBP") return "webp";
  if (buffer.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))) return "jpg";
  throw new Error("Неизвестный формат изображения");
}

function catalogIndex(root, category) {
  const rows = Object.entries(root.data.Russian[category]);
  return {
    byTitle: new Map(rows.map(([key, item]) => [normalize(item.name), key])),
    byId: new Map(rows.map(([key, item]) => [`gi-${item.id}`, key])),
    english: root.data.English[category]
  };
}

function sourceIndex(tree) {
  const paths = { characters: new Map(), weapons: new Map(), artifacts: new Map(), materials: new Map(), world: new Map() };
  for (const { path, type, size } of tree) {
    if (type !== "blob" || size > 1_000_000) continue;
    const parts = path.split("/");
    if (parts[0] !== "assets" || parts[1] !== "images") continue;
    const [, , category, folder, name] = parts;
    const key = normalize(folder);
    if (category === "characters" && name === "icon-big" || category === "weapons" && name === "icon") {
      paths[category].set(key, path);
    }
    if (category === "artifacts" && (name === "flower-of-life" || name === "circlet-of-logos")) {
      if (name === "flower-of-life" || !paths.artifacts.has(key)) paths.artifacts.set(key, path);
    }
    if (category === "materials") paths.materials.set(normalize(name), path);
    if (category === "nations" && name === "icon") paths.world.set(key, path);
  }
  return paths;
}

function imageSource(record, indexes, sources) {
  const { category, slug, title } = record;
  if (category === "world") return sources.world.get(normalize(slug));
  const index = indexes[category];
  if (!index) return;
  const key = index.byId.get(slug) ?? index.byTitle.get(normalize(title));
  const english = normalize(index.english[key]?.name);
  const names = [normalize(aliases[key]), normalize(key), english, normalize(slug)].filter(Boolean);
  return names.map(name => sources[category].get(name)).find(Boolean);
}

async function saveImage(key, source, previous) {
  const file = `images/records/${key}`;
  if (previous?.source === source) {
    const localFile = local(`public/${previous.file}`);
    const valid = await readFile(localFile).then(imageExtension).catch(() => null);
    if (valid) return previous;
  }
  const response = await remote(raw + source);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 1_000_000) throw new Error("Файл превышает 1 МБ");
  const relative = `${file}.${imageExtension(buffer)}`;
  await writeFile(local(`public/${relative}`), buffer);
  return { file: relative, source };
}

try {
  const [archive, ...rest] = process.argv.slice(2);
  if (!archive || rest.length) throw new Error("Укажите файл genshin-db-5.2.15.tgz.");
  const pack = packageJson(archive, "package/package.json", 100_000);
  if (pack.name !== "genshin-db" || pack.version !== "5.2.15") throw new Error("Ожидается genshin-db@5.2.15.");
  const root = packageJson(archive, "package/src/min/data.min.json", 240 * 1024 * 1024);
  const tree = await (await remote(`https://api.github.com/repos/genshindev/api/git/trees/${commit}?recursive=1`)).json();
  if (tree.truncated) throw new Error("GitHub вернул неполный список файлов.");
  const indexes = Object.fromEntries(["characters", "weapons", "materials", "artifacts"]
    .map(category => [category, catalogIndex(root, category)]));
  const sources = sourceIndex(tree.tree);
  const records = (await Promise.all(["seed", "catalog-data"].map(name => readJson(local(`database/${name}.json`))))).flat();
  const matches = [];
  for (const record of records) {
    const source = imageSource(record, indexes, sources);
    const key = `${record.category}/${record.slug}`;
    if (source && /^[a-z]+\/[a-z0-9-]+$/.test(key)) matches.push({ key, source });
  }
  for (const category of Object.keys(sources)) {
    await mkdir(local(`public/images/records/${category}/`), { recursive: true });
  }
  const previous = await readJson(manifestFile).catch(error => {
    if (error.code === "ENOENT") return { images: {} };
    throw error;
  });
  const result = {};
  const failed = [];
  const queue = matches.values();
  async function download() {
    for (const { key, source } of queue) {
      try {
        result[key] = await saveImage(key, source, previous.images[key]);
      } catch (error) {
        failed.push(`${key}: ${error.message}`);
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, download));
  const images = Object.fromEntries(Object.entries(result).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(fileURLToPath(manifestFile), `${JSON.stringify({ base: raw, images }, null, 2)}\n`);
  console.log(`Сохранено изображений: ${Object.keys(images).length} из ${matches.length} найденных совпадений.`);
  if (failed.length) {
    console.error(`Ошибки загрузки: ${failed.length}.\n${failed.slice(0, 20).join("\n")}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`Ошибка импорта изображений: ${error.message}`);
  process.exitCode = 1;
}
