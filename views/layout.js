import { categories } from "../database/categories.js";

const paths = {
  home: '<path d="m3 10 9-7 9 7v10H3zm6 10v-6h6v6"/>',
  characters: '<circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>',
  weapons: '<path d="m14.5 17.5 3 3m-1-5 4 4m-7-3L3 6V3h3l10 10M13 19l6-6"/>',
  materials: '<path d="m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10"/>',
  artifacts: '<path d="M6 4h12l4 6-10 11L2 10zm-4 6h20m-14 0 4 11 4-11M8 10l2-6m6 6-2-6"/>',
  books: '<path d="M12 7v14M3 18V5a1 1 0 0 1 1-1h2a6 6 0 0 1 6 6 6 6 0 0 1 6-6h2a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-3a5 5 0 0 0-5 2 5 5 0 0 0-5-2H4a1 1 0 0 1-1-1Z"/>',
  story: '<path d="M6 3h12v18H6zM9 8h6m-6 4h6m-6 4h4"/>',
  world: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>'
};

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escape = value => String(value ?? "").replace(/[&<>"']/g, char => entities[char]);
export const icon = name => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${paths[name]}</svg>`;
export const recordUrl = record => `/${encodeURIComponent(record.category)}/${encodeURIComponent(record.slug)}`;

export function withQuery(path, values) {
  const query = new URLSearchParams(Object.entries(values).filter(([, value]) => value !== "" && value != null));
  return query.size ? `${path}?${query}` : path;
}

function navItem(path, label, name, active, isDetail = false) {
  const current = name === active;
  const attribute = current ? isDetail ? ' class="nav-link is-section"' : ' class="nav-link" aria-current="page"' : ' class="nav-link"';
  return `<a${attribute} href="${path}">${paths[name] ? icon(name) : ""} ${label}</a>`;
}

export function layout({ title, content, active = "", query = "", compass = false, script, detail = false }) {
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(title)} — Genshin Archive</title>
  <link rel="icon" href="/assets/images/mark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/assets/css/style.css">
  ${compass ? '<link rel="stylesheet" href="/assets/css/compass.css">' : ""}
  <script src="/assets/js/site.js" defer></script>
  ${script ? `<script src="/assets/js/${script}.js" defer></script>` : ""}
</head>
<body>
  <a class="skip" href="#main">К содержанию</a>
  <header class="masthead">
    <a class="brand" href="/">
      <img src="/assets/images/mark.svg" width="36" height="36" alt="">
      <span>Genshin Archive</span>
    </a>
    <div class="header-content">
      <form class="global-search" role="search" aria-label="Глобальный поиск" action="/search">
        <input type="search" name="q" aria-label="Поиск по архиву" placeholder="Поиск по всему архиву" maxlength="160" value="${escape(query)}">
        <button type="submit" aria-label="Найти">${icon("search")}</button>
      </form>
      <button class="menu-button" type="button" aria-expanded="false" aria-controls="sidebar">Разделы</button>
    </div>
  </header>
  <div class="layout">
    <aside class="sidebar" id="sidebar">
      <nav aria-label="Навигация по архиву">
        ${navItem("/", "Главная", "home", active)}
        <p class="nav-title">Архив</p>
        ${Object.entries(categories).map(([name, config]) => navItem(`/${name}`, config.label, name, active, detail)).join("\n")}
        <p class="nav-title">Проект</p>
        ${navItem("/about", "О проекте", "about", active)}
        ${navItem("/admin", "Управление", "admin", active)}
      </nav>
    </aside>
    <div class="workspace">
      <main class="content" id="main">${content}</main>
      <footer class="footer">
        <span>Genshin Archive · Учебный проект</span>
        <span>Павел Петров · РТУ МИРЭА</span>
      </footer>
    </div>
  </div>
</body>
</html>`;
}
