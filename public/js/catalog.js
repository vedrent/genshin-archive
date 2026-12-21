const form = document.getElementById("catalog-form");
const status = document.getElementById("catalog-status");
const submit = form.querySelector('button[type="submit"]');

form.addEventListener("submit", async event => {
  event.preventDefault();
  const query = new URLSearchParams(new FormData(form));
  const suffix = `?${query}`;
  submit.disabled = true;
  const results = document.getElementById("catalog-results");
  results.setAttribute("aria-busy", "true");
  status.textContent = "Загружаем записи…";
  try {
    const response = await fetch(form.dataset.api + suffix, { headers: { Accept: "text/html" } });
    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error);
    }
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const updated = page.getElementById("catalog-results");
    if (!updated) throw new Error("Сервер вернул неполные данные.");
    results.replaceWith(updated);
    history.pushState(null, "", form.action + suffix);
    status.textContent = updated.querySelector(".result-count").textContent;
  } catch (error) {
    status.textContent = `Не удалось обновить каталог. ${error.message}`;
  } finally {
    results.removeAttribute("aria-busy");
    submit.disabled = false;
  }
});

window.addEventListener("popstate", () => location.reload());
