import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { categories } from "../database/categories.js";
import { openArchive } from "../database/archive.js";

test("Локальная приёмка архива и импорта", { timeout: 20000 }, async () => {
  const tmp = await mkdtemp(join(tmpdir(), "genshin-archive-"));
  const listener = createServer().listen(0, "127.0.0.1");
  let server;
  try {
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    const base = `http://127.0.0.1:${port}`;
    const env = { ...process.env, PORT: String(port), ARCHIVE_DB: join(tmp, "test.sqlite") };
    const importFile = argument => execFileSync(process.execPath, ["scripts/import.js", argument], { env, encoding: "utf8" });
    const seed = JSON.parse(await readFile(new URL("../database/seed.json", import.meta.url), "utf8"));
    importFile("--init");
    assert.match(importFile("--seed"), new RegExp(`обновлено: ${seed.length}\\.`));
    assert.match(importFile("--seed"), /обновлено: 0\./);

    const testRecord = {
      ...seed.find(record => record.category === "characters"),
      slug: "demo-check",
      title: "<архив> Проверочная запись",
      gameplay: "Проверочный механоталант.",
      lore: "Локальная лорлегенда.",
      summary: "Запись создана для теста и удаляется после проверки."
    };
    const updateFile = join(tmp, "update.json");
    const invalidFile = join(tmp, "invalid.json");
    await writeFile(updateFile, JSON.stringify([{ ...testRecord, lore: "Текст после обновления через импорт." }]));
    await writeFile(invalidFile, JSON.stringify([testRecord, { title: "Некорректная запись" }]));
    const invalid = spawnSync(process.execPath, ["scripts/import.js", invalidFile], { env, encoding: "utf8" });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Запись № 2/);

    server = spawn(process.execPath, ["server.js"], { env, windowsHide: true });
    let output = "";
    server.stdout.on("data", chunk => { output += chunk; });
    server.stderr.on("data", chunk => { output += chunk; });
    for (let attempt = 0; attempt < 60 && !output.includes(base) && server.exitCode === null; attempt++) await delay(50);
    assert(output.includes(base), output);

    async function request(path, status = 200, init) {
      const response = await fetch(base + path, init);
      assert.equal(response.status, status, path);
      if (status === 204) return;
      return response.headers.get("content-type").includes("json") ? response.json() : response.text();
    }

    const search = (text, category = "") => request(`/api/search?${new URLSearchParams({ q: text, category })}`);
    const json = (method, body) => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

    assert.match(await request("/"), /Архив Тейвата/);
    for (const [category, config] of Object.entries(categories)) {
      assert((await request(`/${category}`)).includes(config.label));
      const catalog = await request(`/api/catalog/${category}`);
      assert(catalog.total > 0);
      for (const { slug } of catalog.items) assert.equal((await request(`/api/catalog/${category}/${slug}`)).slug, slug);
    }
    assert.match(await request("/about"), /Источники записей/);
    assert.match(await request("/admin"), /Добавить запись/);
    assert.match(await request("/search"), /Введите запрос/);
    assert.match(await request("/search?q=notfound"), /Ничего не найдено/);
    assert.match(await request("/characters/kazuha?tab=lore"), /id="lore" aria-labelledby="lore-tab" tabindex="0">/);
    assert.match(await request("/weapons/favonius-sword"), /Игровые механики/);
    const kazuha = await request("/api/catalog/characters/kazuha");
    assert.deepEqual(kazuha.details.statsRows.at(-1), ["90", "13 348", "297", "807"]);
    assert.deepEqual(kazuha.details.abilities[1].rows[0].slice(1), ["192%", "268,8%", "345,6%"]);
    assert.equal((await request("/api/catalog/weapons/favonius-sword")).details.effect.ranks.length, 5);
    assert.deepEqual((await request("/api/catalog/artifacts/viridescent-venerer")).details.bonuses.map(([count]) => count), [2, 4]);
    assert.match(await request("/books/boar-princess"), /Открыть полный текст у источника/);
    assert.match(await request("/absent", 404), /404/);
    await request("/books/absent", 404);
    await request("/api/catalog/books/absent", 404);
    assert.equal(typeof (await request("/api/unknown", 404)).error, "string");
    await request("/api/catalog/materials?page=-1", 400);
    await request("/api/search?category=bad", 400);
    await request("/api/search?q=a&q=b", 400);
    assert.equal((await request("/api/catalog/materials?page=2")).page, 2);
    assert((await request("/api/catalog/materials?page=2")).items.length > 0);
    const anemo = encodeURIComponent("Анемо");
    const filtered = await request(`/api/catalog/characters?element=${anemo}&sort=asc`);
    assert.equal(filtered.items.length, 2);
    assert(filtered.items.every(item => item.facts.element === "Анемо"));
    const reversed = await request(`/api/catalog/characters?element=${anemo}&sort=desc`);
    assert.deepEqual(reversed.items.map(item => item.slug), filtered.items.map(item => item.slug).reverse());
    const fragment = await request("/api/catalog/characters", 200, { headers: { Accept: "text/html" } });
    assert.match(fragment, /id="catalog-results"/);
    assert.equal((await search("КАДЗУХА", "characters")).items[0].slug, "kazuha");
    assert.equal((await search("ТИХАЯФУРУ")).items[0].tab, "mechanics");
    assert((await search("ФЕХТОВАЛЬНЫЙ ГАРЮ", "characters")).items.some(row => row.slug === "kazuha" && row.tab === "mechanics"));
    assert.equal((await search("САМУРАЯ", "characters")).items[0].tab, "lore");
    assert.equal((await search("арбузарбуз")).total, 0);
    assert((await search("ФАВОНИУС")).items.some(item => item.category === "world"));
    assert((await search("СОПРОТИВЛЕНИЕ")).items.some(item => item.category === "artifacts"));

    const address = "/characters/demo-check";
    await request(address, 404);
    await request("/api/records", 415, { method: "POST", body: "{}" });
    await request("/api/records", 400, json("POST", { ...testRecord, sourceUrl: "file:///example" }));
    await request("/api/records", 403, { ...json("POST", testRecord), headers: { Origin: "https://example.com", "Content-Type": "application/json" } });
    await request("/api/records", 201, json("POST", testRecord));
    await request("/api/records", 409, json("POST", testRecord));
    assert.match(await request(address), /&lt;архив&gt;/);
    assert.equal((await search("ЛОРЛЕГЕНДА")).items[0].tab, "lore");
    await request(`/api/records${address}`, 200, json("PUT", { ...testRecord, lore: "Новое предание." }));
    assert.equal((await search("ЛОРЛЕГЕНДА")).total, 0);
    assert.equal((await search("ПРЕДАНИЕ", "characters")).items[0].slug, "demo-check");
    assert.match(importFile(updateFile), /обновлено: 1\./);
    assert.match(importFile(updateFile), /обновлено: 0\./);
    assert.equal((await search("ОБНОВЛЕНИЯ", "characters")).items[0].slug, "demo-check");
    await request(`/api/records${address}`, 204, { method: "DELETE" });
    await request(address, 404);
    assert.equal((await search("МЕХАНОТАЛАНТ")).total, 0);
  } finally {
    if (server && server.exitCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("Дополнительный каталог добавляет новые записи и сохраняет локальные правки", async () => {
  const archive = openArchive(":memory:");
  try {
    const seed = JSON.parse(await readFile(new URL("../database/seed.json", import.meta.url), "utf8"));
    const catalog = JSON.parse(await readFile(new URL("../database/catalog-data.json", import.meta.url), "utf8"));
    archive.import(seed);
    const original = archive.get("characters", "kazuha");
    const changed = { ...original, lore: "Локальное описание для проверки." };
    archive.update(original.category, original.slug, changed);
    const originalChanged = archive.get(original.category, original.slug);
    const duplicateName = { ...seed.find(row => row.slug === "kaeya"), slug: "gi-example", title: "КЭЙА!" };
    assert.deepEqual(archive.import([original, duplicateName], { addOnly: true }), { total: 2, changed: 0 });
    assert.deepEqual(archive.get(original.category, original.slug), originalChanged);
    assert.equal(archive.get("characters", duplicateName.slug), null);
    assert.deepEqual(archive.import(catalog, { addOnly: true }), { total: catalog.length, changed: catalog.length });
    assert.deepEqual(archive.import(catalog, { addOnly: true }), { total: catalog.length, changed: 0 });
    for (const record of [...seed, ...catalog]) {
      if (["characters", "weapons", "artifacts"].includes(record.category)) {
        assert(archive.get(record.category, record.slug)?.details, `${record.category}/${record.slug}`);
      }
    }
    assert(archive.search({ q: "АЛЬБЕДО", category: "characters" }).items.some(row => row.title === "Альбедо"));
    assert(archive.search({ q: "АЛЕБАРДЕ", category: "books" }).total > 0);
    assert.deepEqual(archive.get(original.category, original.slug), originalChanged);
  } finally {
    archive.close();
  }
});
