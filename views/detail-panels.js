import { escape } from "./layout.js";

function factsTable(label, headers, rows) {
  if (!rows.length) return "";
  return `<div class="detail-table-wrap" role="region" aria-label="${escape(label)}" tabindex="0">
    <table class="detail-table">
      <thead><tr>${headers.map(text => `<th scope="col">${escape(text)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(([name, ...values]) =>
        `<tr><th scope="row">${escape(name)}</th>${values.map(value => `<td>${escape(value)}</td>`).join("")}</tr>`).join("")}</tbody>
    </table>
  </div>`;
}

function markers(item) {
  return `${item.tags.length ? `<ul class="tags detail-tags" aria-label="Связанные механики">${item.tags.map(tag => `<li>${escape(tag)}</li>`).join("")}</ul>` : ""}
    ${item.values.length ? `<p class="detail-note">Значения из описания: ${item.values.map(escape).join(" · ")}</p>` : ""}`;
}

function namedList(title, items, constellations = false) {
  if (!items.length) return "";
  return `<section class="detail-section">
    <h3>${title}</h3>
    <ol class="detail-grid">${items.map(item => `<li class="panel">
      ${constellations ? `<span class="kicker">C${escape(item.rank)}</span>` : ""}
      <h4>${escape(item.name)}</h4>${markers(item)}
    </li>`).join("")}</ol>
  </section>`;
}

export function characterPanels(details) {
  return `<section class="detail-section">
    ${details.abilities.map((item, index) => `<details class="panel talent-panel"${index ? " open" : ""}>
      <summary><span class="kicker">${escape(item.label)}</span><strong>${escape(item.name)}</strong></summary>
      ${item.description ? `<p>${escape(item.description)}</p>` : ""}
      ${item.rows.length ? factsTable(item.name, ["Параметр", "Ур. 1", "Ур. 6", "Ур. 10"], item.rows) : markers(item)}
    </details>`).join("")}
    ${details.statsRows.length ? `<details class="panel talent-panel">
      <summary><strong>Базовые характеристики</strong></summary>
      ${factsTable("Базовые характеристики", ["Уровень", "HP", "Атака", "Защита"], details.statsRows)}
    </details>` : ""}
  </section>${namedList("Пассивные таланты", details.passives)}${namedList("Созвездия", details.constellations, true)}`;
}

export function weaponPanels(details) {
  const effect = details.effect;
  const headers = ["Уровень", "Базовая атака"];
  if (details.statName) headers.push(details.statName);
  const rows = details.statsRows.map(row => row.slice(0, headers.length));
  return `<section class="detail-section">
    <h3>Характеристики по уровням</h3>
    ${factsTable("Характеристики оружия", headers, rows)}
  </section>
  ${effect ? `<section class="panel detail-section">
    <p class="kicker">Пассивный эффект</p><h3>${escape(effect.name)}</h3>
    ${effect.description ? `<p>${escape(effect.description)}</p>` : markers(effect)}
    ${effect.ranks.length ? `<h4>Значения по рангам пробуждения</h4>
      ${factsTable("Ранги пробуждения", ["Ранг", ...effect.labels], effect.ranks)}` : ""}
  </section>` : ""}`;
}

export function artifactPanels(details) {
  return `<section class="detail-section">
    <ul class="detail-grid">${details.bonuses.map(([count, description]) => `<li class="panel">
      <h3>${count} ${count === 1 ? "предмет" : "предмета"}</h3><p>${escape(description)}</p>
    </li>`).join("")}</ul>
  </section>
  ${details.pieces.length ? `<section class="detail-section">
    <h3>Состав набора</h3>${factsTable("Состав набора", ["Слот", "Предмет"], details.pieces)}
  </section>` : ""}`;
}
