const menuButton = document.querySelector(".menu-button");
const sidebar = document.querySelector(".sidebar");

function setMenu(open) {
  sidebar.classList.toggle("open", open);
  menuButton.setAttribute("aria-expanded", String(open));
}

menuButton.addEventListener("click", () => {
  setMenu(menuButton.getAttribute("aria-expanded") === "false");
});

sidebar.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    setMenu(false);
  }
});

const tabs = Array.from(document.querySelectorAll('[role="tab"]'));

function selectTab(activeTab) {
  for (const tab of tabs) {
    const active = tab === activeTab;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    document.getElementById(tab.getAttribute("aria-controls")).hidden = !active;
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    const index = tabs.indexOf(tab);
    const targets = {
      ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length],
      ArrowRight: tabs[(index + 1) % tabs.length],
      Home: tabs[0],
      End: tabs[tabs.length - 1]
    };
    const target = targets[event.key];
    if (target) {
      event.preventDefault();
      selectTab(target);
      target.focus();
    }
  });
}
