const KOL_VERSION = "1.2.0";

const PRESET_AVATARS = [
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%233b82f6'/><text x='50' y='64' font-size='48' text-anchor='middle' fill='white'>🦊</text></svg>",
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%2310b981'/><text x='50' y='64' font-size='48' text-anchor='middle' fill='white'>🐼</text></svg>",
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%238b5cf6'/><text x='50' y='64' font-size='48' text-anchor='middle' fill='white'>🚀</text></svg>",
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%23f59e0b'/><text x='50' y='64' font-size='48' text-anchor='middle' fill='white'>🦁</text></svg>",
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%23ec4899'/><text x='50' y='64' font-size='48' text-anchor='middle' fill='white'>🐱</text></svg>"
];

const SEARCH_ENGINES = {
  google: { name: "Google", url: "https://www.google.com/search?q=" },
  yandex: { name: "Яндекс", url: "https://ya.ru/search/?text=" },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  bing: { name: "Bing", url: "https://www.bing.com/search?q=" }
};

const QUICK_SITES = [
  { title: "Google", url: "https://www.google.com", icon: "🌐" },
  { title: "Яндекс", url: "https://ya.ru", icon: "🔍" },
  { title: "GitHub", url: "https://github.com", icon: "💻" },
  { title: "Википедия", url: "https://ru.wikipedia.org", icon: "📚" }
];

let state = {
  user: JSON.parse(localStorage.getItem("kol_user")) || null,
  searchEngine: localStorage.getItem("kol_engine") || "google",
  lockHash: localStorage.getItem("kol_lock_hash") || null,
  bookmarks: JSON.parse(localStorage.getItem("kol_bookmarks")) || [
    { title: "Google", url: "https://www.google.com" },
    { title: "GitHub", url: "https://github.com" }
  ],
  history: JSON.parse(localStorage.getItem("kol_history")) || [],
  passwords: JSON.parse(localStorage.getItem("kol_passwords")) || [],
  tabs: [],
  activeTabId: null
};

const isElectron = navigator.userAgent.toLowerCase().includes("electron");

function detectDeviceMode() {
  const isMobile = window.innerWidth <= 768 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  document.body.classList.toggle("is-mobile", isMobile && !isElectron);
}

async function hashPassword(password) {
  const data = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

document.addEventListener("DOMContentLoaded", () => {
  detectDeviceMode();
  window.addEventListener("resize", detectDeviceMode);

  initTheme();
  initModals();
  renderBookmarks();
  updateSearchPlaceholders();

  if (state.lockHash) {
    showLockScreen();
  } else if (!state.user) {
    openOnboarding();
  } else {
    updateProfileUI();
    createTab("kol://newtab");
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.lockHash) {
    showLockScreen();
  }
});

document.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === "t") {
    e.preventDefault();
    createTab("kol://newtab");
  } else if (mod && e.key.toLowerCase() === "w") {
    e.preventDefault();
    if (state.activeTabId) closeTab(state.activeTabId);
  } else if (mod && e.key.toLowerCase() === "l") {
    e.preventDefault();
    const addr = document.getElementById("address-bar");
    addr?.focus();
    addr?.select();
  } else if (mod && e.key.toLowerCase() === "r") {
    e.preventDefault();
    document.getElementById("btn-reload")?.click();
  } else if (e.key === "Escape") {
    document.querySelectorAll(".modal-overlay:not(.hidden)").forEach((m) => m.classList.add("hidden"));
  }
});

function showLockScreen() {
  const screen = document.getElementById("lock-screen");
  const avatar = document.getElementById("lock-avatar");
  const subtitle = document.getElementById("lock-subtitle");
  const input = document.getElementById("lock-password-input");
  const error = document.getElementById("lock-error");

  avatar.src = state.user?.avatar || PRESET_AVATARS[0];
  subtitle.textContent = state.user?.name ? `Введите пароль, ${state.user.name}` : "Введите пароль для входа";
  input.value = "";
  error.classList.add("hidden");
  screen.classList.remove("hidden");

  const unlock = async () => {
    const h = await hashPassword(input.value);
    if (h === state.lockHash) {
      screen.classList.add("hidden");
      if (!state.user) openOnboarding();
      else {
        updateProfileUI();
        if (state.tabs.length === 0) createTab("kol://newtab");
      }
    } else {
      error.classList.remove("hidden");
    }
  };

  document.getElementById("lock-unlock-btn").onclick = unlock;
  input.onkeydown = (e) => {
    if (e.key === "Enter") unlock();
  };
}

function updateSearchPlaceholders() {
  const engine = SEARCH_ENGINES[state.searchEngine] || SEARCH_ENGINES.google;
  document.getElementById("address-bar").placeholder = `Поиск в ${engine.name} или URL...`;
  document.querySelectorAll(".engine-badge").forEach((el) => {
    el.textContent = `Поисковик по умолчанию: ${engine.name}`;
  });
  document.querySelectorAll(".start-search-input").forEach((el) => {
    el.placeholder = `Поиск в ${engine.name} или ввод адреса...`;
  });
}

function openOnboarding() {
  const modal = document.getElementById("onboarding-modal");
  modal.classList.remove("hidden");

  let selectedAvatar = PRESET_AVATARS[0];
  renderAvatarSelector("onboarding-avatars", selectedAvatar, (av) => (selectedAvatar = av));

  document.getElementById("onboarding-avatar-file").onchange = (e) => {
    readAvatarFile(e.target.files[0], (dataUrl) => {
      selectedAvatar = dataUrl;
      renderAvatarSelector("onboarding-avatars", selectedAvatar, () => {});
    });
  };

  document.getElementById("onboarding-submit").onclick = () => {
    const finalName = document.getElementById("onboarding-name").value.trim() || "Пользователь";
    state.user = { name: finalName, avatar: selectedAvatar };
    localStorage.setItem("kol_user", JSON.stringify(state.user));
    modal.classList.add("hidden");
    updateProfileUI();
    createTab("kol://newtab");
  };
}

function updateProfileUI() {
  if (!state.user) return;
  document.getElementById("header-username").textContent = state.user.name;
  document.getElementById("header-avatar").src = state.user.avatar;
  document.querySelectorAll(".welcome-heading").forEach((el) => {
    el.textContent = `Добро пожаловать в КолБраузер, ${state.user.name}`;
  });
  document.querySelectorAll(".start-avatar").forEach((el) => {
    el.src = state.user.avatar;
  });
}

function renderAvatarSelector(containerId, currentAvatar, onSelect) {
  const container = document.getElementById(containerId);
  container.innerHTML = "";
  PRESET_AVATARS.forEach((src) => {
    const img = document.createElement("img");
    img.src = src;
    img.className = "avatar-option" + (src === currentAvatar ? " selected" : "");
    img.onclick = () => {
      container.querySelectorAll(".avatar-option").forEach((i) => i.classList.remove("selected"));
      img.classList.add("selected");
      onSelect(src);
    };
    container.appendChild(img);
  });
}

function readAvatarFile(file, callback) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => callback(ev.target.result);
  reader.readAsDataURL(file);
}

function createTab(url = "kol://newtab") {
  const id = "tab-" + Date.now() + Math.floor(Math.random() * 1000);
  state.tabs.push({ id, title: "Новая вкладка", url });

  const tabBtn = document.createElement("div");
  tabBtn.className = "tab";
  tabBtn.id = "btn-" + id;
  tabBtn.innerHTML = `<span class="tab-title">Новая вкладка</span><button class="tab-close" title="Закрыть">✕</button>`;
  tabBtn.onclick = (e) => {
    if (e.target.classList.contains("tab-close")) closeTab(id);
    else switchTab(id);
  };
  document.getElementById("tabs-container").insertBefore(tabBtn, document.getElementById("new-tab-btn"));

  const view = document.createElement("div");
  view.className = "tab-view";
  view.id = "view-" + id;
  document.getElementById("viewport-container").appendChild(view);

  switchTab(id);
  navigateTab(id, url);
}

function switchTab(id) {
  state.activeTabId = id;
  document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.remove("active"));
  document.getElementById("btn-" + id)?.classList.add("active");
  document.getElementById("view-" + id)?.classList.add("active");

  const tab = state.tabs.find((t) => t.id === id);
  if (tab) {
    document.getElementById("address-bar").value = tab.url === "kol://newtab" ? "" : tab.url;
    updateBookmarkStar(tab.url);
  }
}

function closeTab(id) {
  if (state.tabs.length === 1) return navigateTab(id, "kol://newtab");
  const idx = state.tabs.findIndex((t) => t.id === id);
  state.tabs.splice(idx, 1);
  document.getElementById("btn-" + id)?.remove();
  document.getElementById("view-" + id)?.remove();
  if (state.activeTabId === id) switchTab(state.tabs[Math.max(0, idx - 1)].id);
}

function formatInputToUrl(input) {
  const trimmed = input.trim();
  if (!trimmed || trimmed === "kol://newtab") return "kol://newtab";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z0-9-]+\.[a-zA-Z]{2,}/.test(trimmed) && !trimmed.includes(" ")) {
    return "https://" + trimmed;
  }
  const engine = SEARCH_ENGINES[state.searchEngine] || SEARCH_ENGINES.google;
  return engine.url + encodeURIComponent(trimmed);
}

function navigateTab(id, rawInput) {
  const tab = state.tabs.find((t) => t.id === id);
  const view = document.getElementById("view-" + id);
  if (!tab || !view) return;

  const url = formatInputToUrl(rawInput);
  tab.url = url;
  if (state.activeTabId === id) {
    document.getElementById("address-bar").value = url === "kol://newtab" ? "" : url;
    updateBookmarkStar(url);
  }

  if (url === "kol://newtab") {
    updateTabTitle(id, "Новая вкладка");
    renderStartPage(view, id);
    return;
  }

  addHistory(url);
  updateTabTitle(id, url.replace(/^https?:\/\//, "").split("/")[0]);

  if (isElectron) {
    view.innerHTML = `<webview src="${url}" allowpopups></webview>`;
    const wv = view.querySelector("webview");
    wv.addEventListener("page-title-updated", (e) => updateTabTitle(id, e.title));
    wv.addEventListener("did-navigate", (e) => {
      tab.url = e.url;
      if (state.activeTabId === id) document.getElementById("address-bar").value = e.url;
      addHistory(e.url);
    });
  } else {
    view.innerHTML = `<iframe src="${url}" sandbox="allow-same-origin allow-scripts allow-forms allow-popups"></iframe>`;
  }
}

function updateTabTitle(id, title) {
  const tab = state.tabs.find((t) => t.id === id);
  if (tab) tab.title = title;
  const el = document.querySelector(`#btn-${id} .tab-title`);
  if (el) el.textContent = title;
}

function renderStartPage(container, tabId) {
  const userName = state.user?.name || "Пользователь";
  const userAvatar = state.user?.avatar || PRESET_AVATARS[0];
  const engine = SEARCH_ENGINES[state.searchEngine] || SEARCH_ENGINES.google;

  container.innerHTML = `
    <div class="start-page">
      <img class="start-avatar" src="${userAvatar}" alt="Аватар" />
      <h1 class="welcome-heading">Добро пожаловать в КолБраузер, ${userName}</h1>
      <div class="engine-badge">Поисковик по умолчанию: ${engine.name}</div>
      <div class="start-search">
        <input type="text" class="start-search-input" placeholder="Поиск в ${engine.name} или ввод адреса..." />
      </div>
      <div class="quick-links">
        ${QUICK_SITES.map(
          (s) => `<div class="quick-link-card" data-url="${s.url}">
                    <div style="font-size:24px;margin-bottom:6px">${s.icon}</div>
                    <div>${s.title}</div>
                  </div>`
        ).join("")}
      </div>
    </div>
  `;

  const input = container.querySelector(".start-search-input");
  input.onkeydown = (e) => {
    if (e.key === "Enter" && input.value.trim()) navigateTab(tabId, input.value);
  };
  container.querySelectorAll(".quick-link-card").forEach((card) => {
    card.onclick = () => navigateTab(tabId, card.dataset.url);
  });
}

function renderBookmarks() {
  const bar = document.getElementById("bookmarks-bar");
  bar.innerHTML = "";
  state.bookmarks.forEach((bm) => {
    const el = document.createElement("div");
    el.className = "bookmark-item";
    el.textContent = bm.title;
    el.onclick = () => navigateTab(state.activeTabId, bm.url);
    bar.appendChild(el);
  });
}

function updateBookmarkStar(url) {
  document.getElementById("btn-bookmark").textContent = state.bookmarks.some((b) => b.url === url) ? "★" : "☆";
}

function addHistory(url) {
  if (url === "kol://newtab") return;
  state.history.unshift({ url, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
  state.history = state.history.slice(0, 100);
  localStorage.setItem("kol_history", JSON.stringify(state.history));
}

function renderPasswords() {
  const list = document.getElementById("passwords-list");
  if (!state.passwords.length) {
    list.innerHTML = `<p class="hint-text" style="text-align:center">Сохранённых паролей пока нет</p>`;
    return;
  }
  list.innerHTML = "";
  state.passwords.forEach((item, index) => {
    const row = document.createElement("div");
    row.className = "list-row";
    row.innerHTML = `
      <div>
        <strong>${item.site}</strong><br/>
        <span class="hint-text">${item.login}</span> • <span class="pw-mask">••••••••</span>
      </div>
      <div style="display:flex;gap:6px">
        <button class="secondary-btn toggle-pw">👁</button>
        <button class="secondary-btn copy-pw">Копировать</button>
        <button class="danger-btn del-pw">✕</button>
      </div>
    `;
    row.querySelector(".toggle-pw").onclick = (e) => {
      const m = row.querySelector(".pw-mask");
      const hidden = m.textContent === "••••••••";
      m.textContent = hidden ? item.secret : "••••••••";
      e.target.textContent = hidden ? "🙈" : "👁";
    };
    row.querySelector(".copy-pw").onclick = (e) => {
      navigator.clipboard.writeText(item.secret);
      e.target.textContent = "ОК";
      setTimeout(() => (e.target.textContent = "Копировать"), 1200);
    };
    row.querySelector(".del-pw").onclick = () => {
      state.passwords.splice(index, 1);
      localStorage.setItem("kol_passwords", JSON.stringify(state.passwords));
      renderPasswords();
    };
    list.appendChild(row);
  });
}

function exportVaultJson() {
  const payload = {
    app: "КолБраузер",
    version: KOL_VERSION,
    exportedAt: new Date().toISOString(),
    user: state.user,
    searchEngine: state.searchEngine,
    bookmarks: state.bookmarks,
    history: state.history,
    passwords: state.passwords
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `kolbrowser-backup-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function initModals() {
  document.querySelectorAll(".close-modal").forEach((btn) => {
    btn.onclick = () => document.getElementById(btn.dataset.close).classList.add("hidden");
  });

  document.getElementById("new-tab-btn").onclick = () => createTab("kol://newtab");
  document.getElementById("btn-home").onclick = () => navigateTab(state.activeTabId, "kol://newtab");
  document.getElementById("address-bar").onkeydown = (e) => {
    if (e.key === "Enter") navigateTab(state.activeTabId, e.target.value);
  };
  document.getElementById("btn-back").onclick = () => document.getElementById("view-" + state.activeTabId)?.querySelector("webview")?.goBack();
  document.getElementById("btn-forward").onclick = () => document.getElementById("view-" + state.activeTabId)?.querySelector("webview")?.goForward();
  document.getElementById("btn-reload").onclick = () => {
    const view = document.getElementById("view-" + state.activeTabId);
    const wv = view?.querySelector("webview");
    const ifr = view?.querySelector("iframe");
    if (wv) wv.reload();
    else if (ifr) ifr.src = ifr.src;
  };

  document.getElementById("btn-bookmark").onclick = () => {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    if (!tab || tab.url === "kol://newtab") return;
    const idx = state.bookmarks.findIndex((b) => b.url === tab.url);
    if (idx >= 0) state.bookmarks.splice(idx, 1);
    else state.bookmarks.push({ title: tab.title || tab.url, url: tab.url });
    localStorage.setItem("kol_bookmarks", JSON.stringify(state.bookmarks));
    renderBookmarks();
    updateBookmarkStar(tab.url);
  };

  document.getElementById("profile-trigger").onclick = () => {
    const modal = document.getElementById("profile-modal");
    let tempAvatar = state.user.avatar;
    document.getElementById("modal-avatar-preview").src = tempAvatar;
    document.getElementById("edit-username").value = state.user.name;
    renderAvatarSelector("profile-avatars", tempAvatar, (av) => {
      tempAvatar = av;
      document.getElementById("modal-avatar-preview").src = av;
    });
    document.getElementById("profile-avatar-file").onchange = (e) => {
      readAvatarFile(e.target.files[0], (dataUrl) => {
        tempAvatar = dataUrl;
        document.getElementById("modal-avatar-preview").src = dataUrl;
      });
    };
    document.getElementById("save-profile-btn").onclick = () => {
      state.user.name = document.getElementById("edit-username").value.trim() || state.user.name;
      state.user.avatar = tempAvatar;
      localStorage.setItem("kol_user", JSON.stringify(state.user));
      updateProfileUI();
      modal.classList.add("hidden");
    };
    modal.classList.remove("hidden");
  };

  const openSettings = () => {
    document.getElementById("profile-modal").classList.add("hidden");
    const select = document.getElementById("search-engine-select");
    select.value = state.searchEngine;
    select.onchange = () => {
      state.searchEngine = select.value;
      localStorage.setItem("kol_engine", state.searchEngine);
      updateSearchPlaceholders();
    };

    const status = document.getElementById("browser-lock-status");
    const removeBtn = document.getElementById("remove-browser-password-btn");
    status.textContent = state.lockHash ? "Защита паролем включена" : "Защита паролем выключена";
    removeBtn.classList.toggle("hidden", !state.lockHash);

    document.getElementById("set-browser-password-btn").onclick = async () => {
      const val = document.getElementById("new-browser-password").value.trim();
      if (!val) return;
      state.lockHash = await hashPassword(val);
      localStorage.setItem("kol_lock_hash", state.lockHash);
      document.getElementById("new-browser-password").value = "";
      status.textContent = "Защита паролем включена";
      removeBtn.classList.remove("hidden");
    };

    removeBtn.onclick = () => {
      state.lockHash = null;
      localStorage.removeItem("kol_lock_hash");
      status.textContent = "Защита паролем выключена";
      removeBtn.classList.add("hidden");
    };

    document.getElementById("btn-export-vault").onclick = exportVaultJson;
    document.getElementById("input-import-vault").onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          if (Array.isArray(data.passwords)) {
            state.passwords = [...data.passwords, ...state.passwords];
            localStorage.setItem("kol_passwords", JSON.stringify(state.passwords));
          }
          if (Array.isArray(data.bookmarks)) {
            state.bookmarks = data.bookmarks;
            localStorage.setItem("kol_bookmarks", JSON.stringify(state.bookmarks));
          }
          if (data.searchEngine) {
            state.searchEngine = data.searchEngine;
            localStorage.setItem("kol_engine", state.searchEngine);
          }
          renderBookmarks();
          updateSearchPlaceholders();
          alert("Резервная копия успешно восстановлена!");
        } catch {
          alert("Ошибка чтения файла резервной копии");
        }
      };
      reader.readAsText(file);
    };

    document.getElementById("settings-modal").classList.remove("hidden");
  };

  document.getElementById("btn-settings").onclick = openSettings;
  document.getElementById("open-settings-from-profile").onclick = openSettings;

  document.getElementById("btn-passwords").onclick = () => {
    renderPasswords();
    document.getElementById("passwords-modal").classList.remove("hidden");
  };

  document.getElementById("pw-generate").onclick = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
    let pass = "";
    for (let i = 0; i < 16; i++) pass += chars[Math.floor(Math.random() * chars.length)];
    const input = document.getElementById("pw-secret");
    input.type = "text";
    input.value = pass;
  };

  document.getElementById("pw-add-btn").onclick = () => {
    const site = document.getElementById("pw-site").value.trim();
    const login = document.getElementById("pw-login").value.trim();
    const secret = document.getElementById("pw-secret").value.trim();
    if (!site || !login || !secret) return;
    state.passwords.unshift({ site, login, secret });
    localStorage.setItem("kol_passwords", JSON.stringify(state.passwords));
    document.getElementById("pw-site").value = "";
    document.getElementById("pw-login").value = "";
    document.getElementById("pw-secret").value = "";
    renderPasswords();
  };

  document.getElementById("btn-history").onclick = () => {
    const list = document.getElementById("history-list");
    list.innerHTML = state.history.length
      ? state.history.map((h) => `<div class="list-row" style="cursor:pointer" data-url="${h.url}"><span>${h.url}</span><span class="hint-text">${h.time}</span></div>`).join("")
      : `<p class="hint-text" style="text-align:center">История пуста</p>`;
    list.querySelectorAll(".list-row").forEach((r) => {
      r.onclick = () => {
        navigateTab(state.activeTabId, r.dataset.url);
        document.getElementById("history-modal").classList.add("hidden");
      };
    });
    document.getElementById("history-modal").classList.remove("hidden");
  };

  document.getElementById("clear-history-btn").onclick = () => {
    state.history = [];
    localStorage.setItem("kol_history", "[]");
    document.getElementById("history-list").innerHTML = `<p class="hint-text" style="text-align:center">История очищена</p>`;
  };
}

function initTheme() {
  if (localStorage.getItem("kol_theme") === "light") document.body.classList.add("light-theme");
  document.getElementById("btn-theme").onclick = () => {
    document.body.classList.toggle("light-theme");
    localStorage.setItem("kol_theme", document.body.classList.contains("light-theme") ? "light" : "dark");
  };
}
