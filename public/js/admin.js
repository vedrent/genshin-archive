const editor = document.getElementById("editor");
const form = document.getElementById("record-form");
const categoryField = form.elements.category;
const slugField = form.elements.slug;
const fields = document.getElementById("record-fields");
const editorStatus = document.getElementById("editor-status");
const status = document.getElementById("admin-status");
const newButton = document.getElementById("new-record");
const submit = form.querySelector('button[type="submit"]');
const defaultCategory = categoryField.value;
let editing = "";
let busy = false;

const notices = { created: "Запись создана.", updated: "Изменения сохранены.", deleted: "Запись удалена." };
const current = new URL(location.href);
const notice = current.searchParams.get("notice");
if (Object.hasOwn(notices, notice)) {
  status.textContent = notices[notice];
  current.searchParams.delete("notice");
  history.replaceState(null, "", current);
}

async function request(path, method = "GET", data) {
  const response = await fetch(path, {
    method,
    headers: data ? { "Content-Type": "application/json" } : {},
    body: data ? JSON.stringify(data) : undefined
  });
  if (response.status === 204) return;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Не удалось выполнить запрос.");
  return result;
}

function showFields() {
  const template = document.getElementById(`fields-${categoryField.value}`);
  fields.replaceChildren(template.content.cloneNode(true));
}

function openEditor(path = "", record = null) {
  editing = path;
  form.reset();
  categoryField.disabled = Boolean(record);
  slugField.readOnly = Boolean(record);
  categoryField.value = record?.category ?? defaultCategory;
  document.getElementById("editor-title").textContent = record ? "Изменение записи" : "Новая запись";
  showFields();
  if (record) {
    for (const field of form.elements) {
      if (!field.name) continue;
      const value = field.name.startsWith("fact-") ? record.facts[field.name.slice(5)] : record[field.name];
      if (value != null) field.value = value;
    }
  }
  editorStatus.textContent = "";
  editor.hidden = false;
  form.elements.title.focus();
}

function goToList(notice, category = current.searchParams.get("category") ?? "") {
  const query = new URLSearchParams({ notice });
  if (category) query.set("category", category);
  location.assign(`/admin?${query}`);
}

function setBusy(value) {
  busy = value;
  submit.disabled = value;
  form.setAttribute("aria-busy", String(value));
}

newButton.addEventListener("click", () => {
  if (!busy) openEditor();
});
categoryField.addEventListener("change", showFields);
document.getElementById("cancel-editor").addEventListener("click", () => {
  if (busy) return;
  editor.hidden = true;
  newButton.focus();
});

document.querySelector(".admin-list")?.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (busy || !button) return;
  if (button.dataset.delete && !window.confirm(`Удалить запись «${button.dataset.title}»?`)) return;
  setBusy(true);
  status.textContent = "Выполняем запрос…";
  try {
    if (button.dataset.edit) {
      const record = await request(`/api/catalog${button.dataset.edit}`);
      openEditor(button.dataset.edit, record);
      status.textContent = "";
    } else {
      await request(`/api/records${button.dataset.delete}`, "DELETE");
      goToList("deleted");
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    setBusy(false);
  }
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  if (busy) return;
  const data = Object.fromEntries(new FormData(form));
  data.category = categoryField.value;
  data.facts = {};
  for (const key of Object.keys(data)) {
    if (key.startsWith("fact-")) {
      data.facts[key.slice(5)] = data[key];
      delete data[key];
    }
  }
  setBusy(true);
  editorStatus.textContent = "Сохраняем запись…";
  try {
    await request(`/api/records${editing}`, editing ? "PUT" : "POST", data);
    goToList(editing ? "updated" : "created", data.category);
  } catch (error) {
    editorStatus.textContent = error.message;
  } finally {
    setBusy(false);
  }
});
