import { Router, json } from "express";
import { getCategory, InputError } from "../database/categories.js";
import { catalogResults } from "../views/pages.js";

function missing() {
  return new InputError("Запись не найдена.", 404);
}

function requireCategory(category) {
  if (!getCategory(category)) throw new InputError("Раздел не найден.", 404);
}

function localMutation(req, res, next) {
  const origin = req.get("origin");
  if (req.get("sec-fetch-site") === "cross-site" || (origin && origin !== `http://${req.get("host")}`)) {
    throw new InputError("Изменения доступны только с локальной страницы архива.", 403);
  }
  if (req.method !== "DELETE" && !req.is("application/json")) {
    throw new InputError("Требуется тело запроса в формате JSON.", 415);
  }
  next();
}

export function apiRoutes(archive) {
  const router = Router();

  router.get("/search", (req, res) => res.json(archive.search(req.query)));
  router.get("/catalog/:category", (req, res) => {
    const category = req.params.category;
    requireCategory(category);
    const data = archive.catalog(category, req.query);
    res.vary("Accept");
    if (req.accepts(["json", "html"]) === "html") res.send(catalogResults(category, data));
    else res.json({ ...data, options: archive.options(category) });
  });
  router.get("/catalog/:category/:slug", (req, res) => {
    const { category, slug } = req.params;
    requireCategory(category);
    const record = archive.get(category, slug);
    if (!record) throw missing();
    res.json(record);
  });

  const parse = json({ limit: "48kb" });
  router.post("/records", localMutation, parse, (req, res) => {
    const record = archive.create(req.body);
    res.location(`/api/catalog/${record.category}/${record.slug}`).status(201).json(record);
  });
  router.put("/records/:category/:slug", localMutation, parse, (req, res) => {
    const { category, slug } = req.params;
    requireCategory(category);
    const record = archive.update(category, slug, req.body);
    if (!record) throw missing();
    res.json(record);
  });
  router.delete("/records/:category/:slug", localMutation, (req, res) => {
    const { category, slug } = req.params;
    requireCategory(category);
    if (!archive.remove(category, slug)) throw missing();
    res.status(204).end();
  });

  router.use((req, res) => res.status(404).json({ error: "Ресурс API не найден." }));
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    let status = error instanceof InputError ? error.status : 500;
    let message = status === 500 ? "Не удалось выполнить запрос." : error.message;
    if (error.type === "entity.parse.failed" || error instanceof URIError) {
      status = 400;
      message = "Некорректный JSON или адрес запроса.";
    } else if (error.status === 413) {
      status = 413;
      message = "Слишком большой запрос.";
    } else if (error.status === 415) {
      status = 415;
      message = "Неподдерживаемый формат запроса.";
    }
    if (status === 500) console.error(error);
    res.status(status).json({ error: message });
  });
  return router;
}
