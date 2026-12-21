import { Router } from "express";
import { getCategory, InputError } from "../database/categories.js";
import { layout } from "../views/layout.js";
import { aboutPage, adminPage, catalogPage, detailPage, errorPage, homePage, searchPage } from "../views/pages.js";

export function pageRoutes(archive) {
  const router = Router();
  const send = (res, title, content, options = {}) => res.send(layout({ title, content, ...options }));

  router.get("/", (req, res) => send(res, "Главная", homePage(archive.categoryCounts(), archive.get("characters", "kazuha")), { active: "home", compass: true }));
  router.get("/about", (req, res) => send(res, "О проекте", aboutPage(archive.sources()), { active: "about" }));
  router.get("/search", (req, res) => {
    const data = archive.search(req.query);
    send(res, "Поиск", searchPage(data), { query: data.q });
  });
  router.get("/admin", (req, res) => {
    const category = req.query.category ?? "";
    if (typeof category !== "string" || (category && !getCategory(category))) throw new InputError("Неизвестный раздел.");
    send(res, "Управление архивом", adminPage(category, archive.catalog(category, req.query)), { active: "admin", script: "admin" });
  });
  router.get("/:category", (req, res, next) => {
    const { category } = req.params;
    const config = getCategory(category);
    if (!config) return next();
    send(res, config.label, catalogPage(category, archive.catalog(category, req.query), archive.options(category)),
      { active: category, script: "catalog" });
  });
  router.get("/:category/:slug", (req, res, next) => {
    const { category, slug } = req.params;
    const config = getCategory(category);
    if (!config) return next();
    const record = archive.get(category, slug);
    if (!record) throw new InputError("Запись не найдена.", 404);
    send(res, record.title, detailPage(record, req.query.tab === "lore" ? "lore" : "mechanics"), { active: category, detail: true });
  });

  router.use((req, res) => send(res.status(404), "Страница не найдена", errorPage(404, "Страница по этому адресу не найдена.")));
  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error instanceof InputError ? error.status : error instanceof URIError ? 400 : 500;
    if (status === 500) console.error(error);
    const message = error instanceof InputError ? error.message :
      status === 400 ? "Некорректный адрес запроса." : "Не удалось открыть страницу. Попробуйте ещё раз.";
    send(res.status(status), "Ошибка", errorPage(status, message));
  });
  return router;
}
