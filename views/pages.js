import { categories } from "../database/categories.js";
import { escape, icon, recordUrl, withQuery } from "./layout.js";
import { bookText, recordImage } from "./record-images.js";
import { artifactPanels, characterPanels, weaponPanels } from "./detail-panels.js";

function options(values, selected) {
  return values.map(([value, name]) => `<option value="${escape(value)}"${value === selected ? " selected" : ""}>${escape(name)}</option>`).join("");
}

const categoryOptions = [["", "Все разделы"], ...Object.entries(categories).map(([key, item]) => [key, item.label])];

function pageTitle(title, description = "") {
  return `<header class="page-title"><h1>${escape(title)}</h1>${description ? `<p>${escape(description)}</p>` : ""}</header>`;
}

function empty(message) {
  return `<p class="empty">${escape(message)}</p>`;
}

function paragraphs(text) {
  return text.split(/\n\s*\n/).map(part => `<p>${escape(part)}</p>`).join("");
}

function thumbnail(record) {
  const image = recordImage(record);
  return image ? `<img class="record-thumb" src="${escape(image.url)}" alt="" width="58" height="58" loading="lazy">` : "";
}

function pager(path, query, page, pages) {
  if (pages <= 1 && page <= 1) return "";
  const pageLink = (target, label) => `<a href="${escape(withQuery(path, { ...query, page: target }))}">${label}</a>`;
  return `<nav class="pager" aria-label="Страницы">
    ${page > 1 ? pageLink(page <= pages ? page - 1 : Math.max(1, pages), "← Назад") : ""}
    <span>Страница ${page}${pages ? ` из ${pages}` : ""}</span>
    ${page < pages ? pageLink(page + 1, "Далее →") : ""}
  </nav>`;
}

function recordTile(record, search = false) {
  const label = categories[record.category].label;
  const href = withQuery(recordUrl(record), search && record.tab ? { tab: record.tab } : {});
  const badges = Object.entries(record.facts).map(([key, value]) => `<span>${escape(key === "rarity" ? `${value} ★` : value)}</span>`).join("");
  return `<article class="record-tile">
    <div class="record-tile-copy">
      ${search ? `<p class="kicker">${label}</p>` : ""}
      <h3><a href="${escape(href)}">${escape(record.title)}</a></h3>
      <p>${escape(search ? record.excerpt || record.summary : record.summary)}</p>
      ${search ? "" : `<div class="tags">${badges}</div>`}
    </div>
    ${thumbnail(record)}
  </article>`;
}

export function homePage(counts, featured) {
  return `<section class="hero atlas" aria-labelledby="archive-title">
    <div class="hero-copy">
      <p class="kicker">Справочник по Genshin Impact</p>
      <h1 id="archive-title">Архив Тейвата</h1>
      <p>Персонажи, игровые механики и история мира в одном архиве. Единый поиск по названиям и содержимому записей.</p>
      <a class="button" href="#catalog">К разделам <span aria-hidden="true">↓</span></a>
    </div>
    <div class="hero-art" aria-hidden="true">
      <div class="dial"><span class="dial-ring"></span><span class="dial-star"></span></div>
    </div>
  </section>
  <section class="section" id="catalog" aria-labelledby="catalog-title">
    <h2 id="catalog-title">Разделы архива</h2>
    <div class="catalog">
      ${Object.entries(categories).map(([key, item]) => `<a class="category category-link" href="/${key}">
        <span class="tile-icon">${icon(key)}</span>
        <span class="category-count" aria-label="Записей: ${counts[key] ?? 0}">${counts[key] ?? 0}</span>
        <h3>${item.label}</h3><p>${item.description}</p>
      </a>`).join("")}
    </div>
  </section>
  ${featured ? `<section class="section" aria-labelledby="featured-title">
    <h2 id="featured-title">Из архива</h2>
    <a class="featured" href="${recordUrl(featured)}">
      ${thumbnail(featured) || `<span class="tile-icon">${icon("characters")}</span>`}
      <span class="featured-copy"><strong>${escape(featured.title)}</strong><span>${escape(featured.summary)}</span></span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
  </section>` : ""}`;
}

export function catalogResults(category, data) {
  return `<div id="catalog-results">
    <p class="result-count">Записей: ${data.total}</p>
    ${data.items.length ? `<div class="records-grid">${data.items.map(item => recordTile(item)).join("")}</div>` :
      empty(data.total ? "На этой странице записей нет." : "По выбранным условиям записей нет.")}
    ${pager(`/${category}`, { ...data.filters, sort: data.sort }, data.page, data.pages)}
  </div>`;
}

export function catalogPage(category, data, available) {
  const config = categories[category];
  return `${pageTitle(config.label, config.description)}
    <form class="filter-form" id="catalog-form" action="/${category}" data-api="/api/catalog/${category}">
      ${config.filters.map(key => {
        const values = [...available[key]];
        if (data.filters[key] && !values.includes(data.filters[key])) values.push(data.filters[key]);
        return `<label>${config.fields[key]}<select name="${key}">
          ${options([["", "Все"], ...values.map(value => [value, key === "rarity" ? `${value} ★` : value])], data.filters[key])}
        </select></label>`;
      }).join("")}
      <label>Сортировка<select name="sort">${options([["asc", "По имени (А–Я)"], ["desc", "По имени (Я–А)"]], data.sort)}</select></label>
      <button class="button" type="submit">Применить</button>
      <a class="filter-reset" href="/${category}">Сбросить</a>
    </form>
    <p id="catalog-status" class="live-status" role="status"></p>
    ${catalogResults(category, data)}`;
}

export function detailPage(record, active) {
  const config = categories[record.category];
  const href = recordUrl(record);
  const image = recordImage(record);
  const details = record.details;
  const panels = details ? { characters: characterPanels, weapons: weaponPanels, artifacts: artifactPanels }[record.category](details) : "";
  const textUrl = bookText(record);
  const facts = Object.entries(config.fields).map(([key, label]) => {
    const value = record.facts[key];
    return `<div><dt>${label}</dt><dd${key === "element" && value === "Анемо" ? ' class="anemo"' : ""}>${
      key === "rarity" ? `<span aria-hidden="true">${"★".repeat(Number(value))}</span><span class="sr-only">Редкость ${escape(value)} из 5</span>` : escape(value)
    }</dd></div>`;
  }).join("");
  return `<nav class="crumbs" aria-label="Путь к текущей странице">
      <a href="/">Главная</a><span aria-hidden="true">/</span>
      <a href="/${record.category}">${config.label}</a><span aria-hidden="true">/</span>
      <span aria-current="page">${escape(record.title)}</span>
    </nav>
    <section class="hero character" aria-labelledby="record-title">
      <div class="hero-copy">
        <p class="kicker">${config.label}</p>
        <h1 id="record-title">${escape(record.title)}</h1>
        <p>${escape(record.summary)}</p>
      </div>
      ${image ? `<figure class="record-art">
        <img src="${escape(image.url)}" alt="${escape(record.category === "world" ? `Знак региона ${record.title}` : record.title)}" width="220" height="220">
        <figcaption>Изображение: <a href="${escape(image.source)}">${escape(image.attribution)}</a></figcaption>
      </figure>` : `<div class="record-art record-art-empty">
        ${icon(record.category)}
        ${record.category === "characters" ? "<span>Место для портрета</span>" : ""}
      </div>`}
    </section>
    <dl class="facts">${facts}</dl>
    ${config.tabs ? `<div class="tabs" role="tablist" aria-label="Сведения о записи">
      ${[["mechanics", "Игровые механики"], ["lore", "Лор"]].map(([key, label]) => `<a href="${href}?tab=${key}"
        role="tab" id="${key}-tab" aria-controls="${key}" aria-selected="${key === active}">${label}</a>`).join("")}
    </div>
    <section class="tab-panel prose" role="tabpanel" id="mechanics" aria-labelledby="mechanics-tab" tabindex="0"${active !== "mechanics" ? " hidden" : ""}>
      <h2>${record.category === "characters" ? "Боевые таланты" : "Характеристики и эффект"}</h2>
      ${panels || `<div class="detail-blocks">${paragraphs(record.gameplay)}</div>`}
      ${panels ? `<details class="panel talent-panel detail-section"><summary><strong>Заметки архива</strong></summary>${paragraphs(record.gameplay)}</details>` : ""}
    </section>
    <section class="tab-panel prose" role="tabpanel" id="lore" aria-labelledby="lore-tab" tabindex="0"${active !== "lore" ? " hidden" : ""}>
      <h2>История</h2>${paragraphs(record.lore)}
    </section>` : `<section class="tab-panel prose"><h2>${config.content}</h2>
      ${panels ? `${panels}<details class="panel talent-panel detail-section"><summary><strong>История и заметки</strong></summary>${paragraphs(record.content)}</details>` : paragraphs(record.content)}
      ${textUrl ? `<a class="button" href="${escape(textUrl)}">Открыть полный текст у источника <span aria-hidden="true">↗</span></a>` : ""}
    </section>`}
    ${details ? `<p class="source">Параметры из локализации игры · <a href="https://www.npmjs.com/package/genshin-db/v/5.2.15">genshin-db 5.2.15</a> · <a href="${escape(details.wiki)}">HoYoWiki</a></p>` : ""}
    <p class="source">Источник: <a href="${escape(record.sourceUrl)}">${escape(record.sourceName)}</a>${record.sourceVersion ? ` · версия ${escape(record.sourceVersion)}` : ""}${record.sourceDate ? ` · ${escape(record.sourceDate)}` : ""}</p>`;
}

export function searchPage(data) {
  return `${pageTitle("Поиск по архиву", "Поиск по названиям, описаниям, игровым механикам и лору.")}
    <form class="filter-form" action="/search">
      <label class="growing">Запрос<input type="search" name="q" maxlength="160" value="${escape(data.q)}"></label>
      <label>Раздел<select name="category">${options(categoryOptions, data.category)}</select></label>
      <button class="button" type="submit">Найти</button>
    </form>
    ${!data.q ? empty("Введите запрос, чтобы найти записи архива.") :
      `<p class="result-count">Найдено: ${data.total}</p>${data.items.length ?
        `<div class="search-results">${data.items.map(item => recordTile(item, true)).join("")}</div>` :
        empty(data.total ? "На этой странице результатов нет." : "Ничего не найдено. Попробуйте другой запрос или раздел.")}
      ${pager("/search", { q: data.q, category: data.category }, data.page, data.pages)}`}`;
}

export function aboutPage(sources) {
  const groups = Map.groupBy(sources, item => item.name);
  return `${pageTitle("О проекте")}
    <section class="panel prose">
      <h2>Genshin Archive</h2>
      <p>Неофициальный русскоязычный архив по Genshin Impact. Автор — Петров Павел Константинович, РТУ МИРЭА, 1 курс магистратуры, группа ЭФМО-01-26.</p>
      <p>Проект выполнен по дисциплине «Технологии создания программного обеспечения». Описания и пересказы подготовлены для учебной демонстрации.</p>
    </section>
    <section class="section" aria-labelledby="sources-title">
      <h2 id="sources-title">Источники записей</h2>
      ${groups.size ? Array.from(groups, ([name, links]) => `<details class="panel sources">
        <summary>${escape(name)} (${links.length})</summary>
        <ul>${links.map(item => `<li><a href="${escape(item.url)}">${escape(item.title)}</a></li>`).join("")}</ul>
      </details>`).join("") : empty("Источники появятся после добавления записей.")}
    </section>`;
}

export function adminPage(category, data) {
  return `${pageTitle("Управление архивом", "Локальное редактирование записей.")}
    <form class="filter-form" action="/admin">
      <label>Раздел<select name="category">${options(categoryOptions, category)}</select></label>
      <button class="button" type="submit">Показать</button>
      <button class="plain-button" id="new-record" type="button">Добавить запись</button>
    </form>
    <p id="admin-status" class="live-status" role="status"></p>
    <section class="panel admin-editor" id="editor" hidden aria-labelledby="editor-title">
      <h2 id="editor-title">Новая запись</h2>
      <form id="record-form">
        <div class="form-grid">
          <label>Раздел<select name="category" required>${options(categoryOptions.slice(1), category || "characters")}</select></label>
          <label>Идентификатор<input name="slug" required maxlength="64" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" placeholder="example-name"></label>
          <label>Название<input name="title" required maxlength="140"></label>
          <label class="wide">Краткое описание<textarea name="summary" required maxlength="550" rows="2"></textarea></label>
        </div>
        <div class="form-grid" id="record-fields"></div>
        ${Object.entries(categories).map(([key, config]) => `<template id="fields-${key}">
          ${Object.entries(config.fields).map(([field, label]) => `<label>${label}<input name="fact-${field}" required ${
            field === "rarity" ? 'pattern="[1-5]" inputmode="numeric" maxlength="1"' : 'maxlength="100"'}></label>`).join("")}
          ${(config.tabs ? [["gameplay", "Игровые механики"], ["lore", "Лор"]] : [["content", config.content]])
            .map(([field, label]) => `<label class="wide">${label}<textarea name="${field}" required maxlength="5000" rows="4"></textarea></label>`).join("")}
        </template>`).join("")}
        <div class="form-grid">
          <label>Название источника<input name="sourceName" required maxlength="160"></label>
          <label>URL источника<input type="url" name="sourceUrl" required maxlength="1000"></label>
          <label>Дата источника<input type="date" name="sourceDate"></label>
          <label>Версия источника<input name="sourceVersion" maxlength="50"></label>
        </div>
        <div class="form-actions"><button class="button" type="submit">Сохранить</button>
          <button type="button" class="plain-button" id="cancel-editor">Отмена</button></div>
        <p id="editor-status" class="live-status" role="status"></p>
      </form>
    </section>
    <section class="section" aria-labelledby="list-title">
      <h2 id="list-title">Записи <span class="small-count">${data.total}</span></h2>
      ${data.items.length ? `<ul class="admin-list">${data.items.map(item => `<li>
        <div><a href="${recordUrl(item)}">${escape(item.title)}</a><p>${categories[item.category].label}</p></div>
        <div class="row-actions">
          <button type="button" class="plain-button" data-edit="${recordUrl(item)}">Изменить</button>
          <button type="button" class="plain-button danger" data-delete="${recordUrl(item)}" data-title="${escape(item.title)}">Удалить</button>
        </div>
      </li>`).join("")}</ul>` : empty("На этой странице записей нет.")}
      ${pager("/admin", { category }, data.page, data.pages)}
    </section>`;
}

export function errorPage(status, message) {
  return `${pageTitle(status, message)}<a class="button" href="/">На главную</a>`;
}
