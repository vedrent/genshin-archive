import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { categories, getCategory, InputError, validateRecord } from "./categories.js";
import { titleKey } from "./record-key.js";
import { detailText, getRecordDetails } from "./record-details.js";

const defaultPath = fileURLToPath(new URL("./archive.sqlite", import.meta.url));
const schema = readFileSync(new URL("./init.sql", import.meta.url), "utf8");
const pageSize = 12;

const fields = ["category", "slug", "title", "sortName", "summary", "facts", "factText",
  "gameplay", "lore", "content", "sourceName", "sourceUrl", "sourceDate", "sourceVersion", "detailText"];
const editable = fields.slice(2);
const insertSql = `INSERT INTO records (${fields.join(", ")})
  VALUES (${fields.map(key => `$${key}`).join(", ")})`;
const updateTime = "updatedAt = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const listFields = "r.category, r.slug, r.title, r.summary, r.facts";

function decode(row) {
  return row ? { ...row, facts: JSON.parse(row.facts) } : null;
}

function detailsFor(row) {
  const record = decode(row);
  return record ? { ...record, details: getRecordDetails(record.category, record.slug) } : null;
}

function prepareRecord(input) {
  const row = validateRecord(input);
  return { ...row, detailText: detailText(row.category, row.slug) };
}

function queryValue(query, key, max = 120) {
  const value = query[key] ?? "";
  if (typeof value !== "string" || value.length > max || value.includes("\0")) {
    throw new InputError(`Недопустимый параметр «${key}».`);
  }
  return value.normalize("NFC").trim();
}

function pageNumber(query) {
  const value = queryValue(query, "page", 6);
  if (value && !/^[1-9]\d*$/.test(value)) throw new InputError("Номер страницы должен быть положительным целым числом.");
  return Number(value || 1);
}

export function openArchive(path = process.env.ARCHIVE_DB || defaultPath) {
  const db = new DatabaseSync(path);
  try {
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
    db.exec("BEGIN IMMEDIATE");
    const columns = db.prepare("PRAGMA table_info(records)").all();
    const migrate = columns.length && !columns.some(column => column.name === "detailText");
    if (migrate) {
      db.exec(`
        ALTER TABLE records ADD COLUMN detailText TEXT NOT NULL DEFAULT '';
        DROP TRIGGER IF EXISTS records_insert;
        DROP TRIGGER IF EXISTS records_delete;
        DROP TRIGGER IF EXISTS records_update;
        DROP TABLE IF EXISTS archive_fts;
      `);
    }
    db.exec(schema);
    if (migrate) db.exec("INSERT INTO archive_fts(archive_fts) VALUES ('rebuild')");
    const sync = db.prepare("UPDATE records SET detailText = ? WHERE id = ?");
    for (const row of db.prepare("SELECT id, category, slug, detailText FROM records WHERE category IN ('characters', 'weapons', 'artifacts')").all()) {
      const current = detailText(row.category, row.slug);
      if (row.detailText !== current) sync.run(current, row.id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.close();
    throw error;
  }

  const get = db.prepare(`SELECT ${listFields}, gameplay, lore, content, sourceName,
    sourceUrl, sourceDate, sourceVersion, updatedAt FROM records AS r WHERE category = ? AND slug = ?`);
  const update = db.prepare(`UPDATE records SET ${editable.map(key => `${key} = $${key}`).join(", ")},
    ${updateTime} WHERE category = $category AND slug = $slug`);
  const remove = db.prepare("DELETE FROM records WHERE category = ? AND slug = ?");
  const upsert = db.prepare(`${insertSql} ON CONFLICT(category, slug) DO UPDATE SET
    ${editable.map(key => `${key} = excluded.${key}`).join(", ")}, ${updateTime}
    WHERE ${editable.map(key => `records.${key} IS NOT excluded.${key}`).join(" OR ")}`);

  return {
    close: () => db.close(),
    get: (category, slug) => detailsFor(get.get(category, slug)),
    categoryCounts: () => Object.fromEntries(db.prepare("SELECT category, count(*) AS total FROM records GROUP BY category")
      .all().map(row => [row.category, row.total])),
    sources: () => db.prepare(`SELECT sourceName AS name, sourceUrl AS url, min(title) AS title
      FROM records GROUP BY sourceName, sourceUrl ORDER BY name, title`).all(),

    catalog(category, query = {}) {
      const filterKeys = getCategory(category)?.filters ?? [];
      const filters = Object.fromEntries(filterKeys.map(key => [key, queryValue(query, key, 100)]));
      const sort = queryValue(query, "sort") || "asc";
      if (!["asc", "desc"].includes(sort)) throw new InputError("Неизвестный порядок сортировки.");
      const page = pageNumber(query);
      const conditions = [];
      const args = [];
      if (category) {
        conditions.push("r.category = ?");
        args.push(category);
      }
      for (const [field, value] of Object.entries(filters)) {
        if (!value) continue;
        conditions.push("json_extract(r.facts, ?) = ?");
        args.push(`$.${field}`, value);
      }
      const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
      const total = db.prepare(`SELECT count(*) AS total FROM records AS r ${where}`).get(...args).total;
      const order = sort === "desc" ? "DESC" : "ASC";
      const items = db.prepare(`SELECT ${listFields} FROM records AS r ${where}
        ORDER BY r.sortName ${order}, r.id LIMIT ? OFFSET ?`).all(...args, pageSize, (page - 1) * pageSize).map(decode);
      return { items, filters, sort, total, page, pages: Math.ceil(total / pageSize) };
    },

    options(category) {
      const sql = db.prepare(`SELECT DISTINCT json_extract(facts, ?) AS value FROM records
        WHERE category = ? AND value IS NOT NULL ORDER BY value`);
      return Object.fromEntries(categories[category].filters.map(key => {
        const values = sql.all(`$.${key}`, category).map(row => row.value);
        return [key, values.sort((a, b) => a.localeCompare(b, "ru"))];
      }));
    },

    search(query = {}) {
      const q = queryValue(query, "q", 160);
      const category = queryValue(query, "category");
      if (category && !getCategory(category)) throw new InputError("Неизвестный раздел поиска.");
      const page = pageNumber(query);
      const tokens = q.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
      const match = tokens.map(token => `"${token}"*`).join(" AND ");
      const args = [match];
      const result = { q, category, page, items: [], total: 0, pages: 0 };
      if (!match) return result;
      const filter = category ? " AND r.category = ?" : "";
      if (category) args.push(category);
      const from = `FROM archive_fts JOIN records AS r ON r.id = archive_fts.rowid
        WHERE archive_fts MATCH ?${filter}`;
      result.total = db.prepare(`SELECT count(*) AS total ${from}`).get(...args).total;
      result.pages = Math.ceil(result.total / pageSize);
      result.items = db.prepare(`SELECT ${listFields},
        snippet(archive_fts, -1, '', '', '…', 20) AS excerpt,
        CASE WHEN highlight(archive_fts, 2, char(1), char(2)) <> r.gameplay
               OR (r.category IN ('characters', 'weapons') AND highlight(archive_fts, 6, char(1), char(2)) <> r.detailText)
               THEN 'mechanics'
             WHEN highlight(archive_fts, 0, char(1), char(2)) <> r.title THEN NULL
             WHEN highlight(archive_fts, 3, char(1), char(2)) <> r.lore THEN 'lore' END AS tab
        ${from} ORDER BY bm25(archive_fts, 8, 3, 1, 1, 1, 1, 1), r.sortName, r.id LIMIT ? OFFSET ?`)
        .all(...args, pageSize, (page - 1) * pageSize).map(decode);
      return result;
    },

    create(input) {
      const row = prepareRecord(input);
      const result = db.prepare(`${insertSql} ON CONFLICT(category, slug) DO NOTHING`).run(row);
      if (!result.changes) throw new InputError("Такой идентификатор уже существует в выбранном разделе.", 409);
      return detailsFor(get.get(row.category, row.slug));
    },

    update(category, slug, input) {
      const row = prepareRecord(input);
      if (row.category !== category || row.slug !== slug) throw new InputError("Адрес существующей записи изменить нельзя.");
      if (!update.run(row).changes) return null;
      return detailsFor(get.get(category, slug));
    },

    remove: (category, slug) => Boolean(remove.run(category, slug).changes),

    import(input, { addOnly = false } = {}) {
      if (!Array.isArray(input) || !input.length) throw new InputError("Файл должен содержать непустой JSON-массив записей.");
      const keys = new Set();
      const rows = input.map((item, index) => {
        try {
          const row = prepareRecord(item);
          const key = `${row.category}/${row.slug}`;
          if (keys.has(key)) throw new InputError(`Повторяется идентификатор ${key}.`);
          keys.add(key);
          return row;
        } catch (error) {
          throw new InputError(`Запись № ${index + 1}. ${error.message}`);
        }
      });
      db.exec("BEGIN IMMEDIATE");
      try {
        let changed = 0;
        if (addOnly) {
          const current = db.prepare("SELECT category, slug, title FROM records").all();
          const urls = new Set(current.map(row => `${row.category}/${row.slug}`));
          const names = new Set(current.map(row => titleKey(row.category, row.title)));
          for (const row of rows) {
            const url = `${row.category}/${row.slug}`;
            const name = titleKey(row.category, row.title);
            if (urls.has(url) || names.has(name)) continue;
            changed += Number(upsert.run(row).changes);
            urls.add(url);
            names.add(name);
          }
        } else {
          for (const row of rows) changed += Number(upsert.run(row).changes);
        }
        db.exec("COMMIT");
        return { total: rows.length, changed };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  };
}
