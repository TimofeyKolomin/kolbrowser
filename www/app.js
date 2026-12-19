const KOL_VERSION = "3.0.0";
const DEFAULT_AVATAR = "./assets/avatar.svg";
const GROUP_COLORS = ["#7c3aed", "#2563eb", "#10b981", "#f59e0b", "#ec4899"];

const ENGINES = {
  google: { name: "Google", url: "https://www.google.com/search?q=" },
  yandex: { name: "Яндекс", url: "https://ya.ru/search/?text=" },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  bing: { name: "Bing", url: "https://www.bing.com/search?q=" }
};

const TRACKERS = ["doubleclick.net", "googletagmanager.com", "mc.yandex.ru/metrika", "adservice.google.com"];

let state = {
  user: JSON.parse(localStorage.getItem("kol3_user")) || { name: "Гость", avatar: DEFAULT_AVATAR },
  engine: localStorage.getItem("kol3_engine") || "google",
  powerProfile: localStorage.getItem("kol3_power") || "balance",
  nightKelvin: Number(localStorage.getItem("kol3_kelvin") || 6500),
  httpsOnly: localStorage.getItem("kol3_https") === "true",
  blockTrackers: localStorage.getItem("kol3_trackers") !== "false",
  webrtcGuard: localStorage.getItem("kol3_webrtc") === "true",
  doh: localStorage.getItem("kol3_doh") === "true",
  antiClickbait: localStorage.getItem("kol3_clickbait") === "true",
  verticalTabs: localStorage.getItem("kol3_vtabs") === "true",
  lockSalt: localStorage.getItem("kol3_lock_salt") || null,
  lockHash: localStorage.getItem("kol3_lock_hash") || null,
  notes: localStorage.getItem("kol3_notes") || "",
  pomodoroSec: 1500,
  bookmarks: JSON.parse(localStorage.getItem("kol3_bookmarks")) || [
    { title: "GitHub", url: "https://github.com" },
    { title: "Википедия", url: "https://ru.wikipedia.org" }
  ],
  history: JSON.parse(localStorage.getItem("kol3_history")) || [],
  passwords: JSON.parse(localStorage.getItem("kol3_passwords")) || [],
  totp: JSON.parse(localStorage.getItem("kol3_totp")) || [],
  closedTabs: [],
  tabs: [],
  activeTabId: null
};

const isElectron = navigator.userAgent.toLowerCase().includes("electron");

async function pbkdf2Hash(password, saltHex) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/.{1,2}/g).map((b) => parseInt(b, 16)));
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function applyVisuals() {
  document.body.classList.toggle("vertical-tabs", state.verticalTabs);
  const warmth = Math.max(0, (6500 - state.nightKelvin) / 3300);
  document.body.style.filter = warmth > 0 ? `sepia(${(warmth * 0.45).toFixed(2)})` : "";
  document.getElementById("night-k-label").textContent = `${state.nightKelvin}K`;
  document.getElementById("header-username").textContent = state.user.name;
  document.getElementById("header-avatar").src = state.user.avatar;
  document.getElementById("modal-avatar-preview").src = state.user.avatar;
  document.getElementById("lock-avatar").src = state.user.avatar;
}

function formatUrl(raw) {
  const t = (raw || "").trim();
  if (!t || t === "kol://newtab") return "kol://newtab";
  const prefixMatch = t.match(/^@(g|ya|ddg|b)\s+(.+)$/i);
  if (prefixMatch) {
    const map = { g: "google", ya: "yandex", ddg: "duckduckgo", b: "bing" };
    return ENGINES[map[prefixMatch[1].toLowerCase()]].url + encodeURIComponent(prefixMatch[2]);
  }
  let url = t;
  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-z0-9-]+\.[a-z]{2,}/i.test(url) && !url.includes(" ")) url = "https://" + url;
    else return (ENGINES[state.engine] || ENGINES.google).url + encodeURIComponent(url);
  }
  if (state.httpsOnly && url.startsWith("http://")) url = "https://" + url.slice(7);
  if (state.blockTrackers) {
    try {
      const u = new URL(url);
      [...u.searchParams.keys()].filter((k) => k.startsWith("utm_")).forEach((k) => u.searchParams.delete(k));
      url = u.toString();
    } catch (_) {}
  }
  return url;
}

function createTab(url = "kol://newtab", isPrivate = false) {
  const id = "tab-" + Date.now() + Math.floor(Math.random() * 999);
  const color = GROUP_COLORS[state.tabs.length % GROUP_COLORS.length];
  state.tabs.push({ id, title: isPrivate ? "🕵️ Приватная" : "Новая вкладка", url, isPrivate, color, pinned: false });

  const btn = document.createElement("div");
  btn.className = "tab";
  btn.id = "btn-" + id;
  btn.draggable = true;
  btn.innerHTML = `<span class="tab-dot" style="background:${color}"></span><span class="tab-title">${isPrivate ? "🕵️ Приватная" : "Новая вкладка"}</span><button class="tab-close">✕</button>`;
  btn.onclick = (e) => e.target.classList.contains("tab-close") ? closeTab(id) : switchTab(id);
  document.getElementById("tabs-container").insertBefore(btn, document.getElementById("new-tab-btn"));

  const view = document.createElement("div");
  view.className = "tab-view";
  view.id = "view-" + id;
  document.getElementById("viewport-container").appendChild(view);

  switchTab(id);
  navigateTab(id, url);
}

function switchTab(id) {
  state.activeTabId = id;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.id === "btn-" + id));
  document.querySelectorAll(".tab-view").forEach((v) => v.classList.toggle("active", v.id === "view-" + id));
  const tab = state.tabs.find((t) => t.id === id);
  if (tab) {
    document.getElementById("address-bar").value = tab.url === "kol://newtab" ? "" : tab.url;
    renderBookmarks();
  }
}

function closeTab(id) {
  const idx = state.tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const removed = state.tabs[idx];
  state.closedTabs.push(removed.url);
  if (state.tabs.length === 1) return navigateTab(id, "kol://newtab");
  state.tabs.splice(idx, 1);
  document.getElementById("btn-" + id)?.remove();
  document.getElementById("view-" + id)?.remove();
  if (state.activeTabId === id) switchTab(state.tabs[Math.max(0, idx - 1)].id);
}

function navigateTab(id, raw) {
  const tab = state.tabs.find((t) => t.id === id);
  const view = document.getElementById("view-" + id);
  if (!tab || !view) return;
  const url = formatUrl(raw);
  tab.url = url;
  if (state.activeTabId === id) document.getElementById("address-bar").value = url === "kol://newtab" ? "" : url;

  if (url === "kol://newtab") {
    renderStartPage(view, id);
    return;
  }
  if (!tab.isPrivate) {
    state.history.unshift({ url, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
    state.history = state.history.slice(0, 300);
    localStorage.setItem("kol3_history", JSON.stringify(state.history));
  }
  if (state.blockTrackers && TRACKERS.some((d) => url.includes(d))) {
    view.innerHTML = `<div class="start-page"><h2>🛡️ Трекер заблокирован</h2><p class="hint-text">${url}</p></div>`;
    return;
  }
  const titleEl = document.querySelector(`#btn-${id} .tab-title`);
  if (titleEl) titleEl.textContent = url.replace(/^https?:\/\//, "").split("/")[0];

  if (isElectron) {
    view.innerHTML = `<webview src="${url}" allowpopups></webview>`;
  } else {
    view.innerHTML = `<iframe src="${url}" sandbox="allow-same-origin allow-scripts allow-forms allow-popups"></iframe>`;
  }
}

function renderStartPage(container, tabId) {
  container.innerHTML = `
    <div class="start-page">
      <img class="start-avatar" src="${state.user.avatar}" alt="Аватар" />
      <h1>КолБраузер v3.0 — ${state.user.name}</h1>
      <div class="start-search">
        <input type="text" id="start-q" placeholder="Поиск (@g/@ya/@ddg) или URL..." />
      </div>
      <div class="widgets-grid">
        <div class="widget-card">
          <strong>⏱ Pomodoro Кокпит</strong>
          <div id="pomo-clock" style="font-size:20px;margin:6px 0">25:00</div>
          <button class="secondary-btn" id="pomo-toggle">Старт/Пауза</button>
        </div>
        <div class="widget-card">
          <strong>📝 Заметки и сниппеты</strong>
          <textarea id="notes-area" placeholder="Заметки...">${state.notes}</textarea>
        </div>
      </div>
    </div>
  `;
  const q = container.querySelector("#start-q");
  q.onkeydown = (e) => { if (e.key === "Enter" && q.value.trim()) navigateTab(tabId, q.value); };
  const notes = container.querySelector("#notes-area");
  notes.oninput = () => { state.notes = notes.value; localStorage.setItem("kol3_notes", state.notes); };
  let timer = null;
  container.querySelector("#pomo-toggle").onclick = () => {
    if (timer) { clearInterval(timer); timer = null; return; }
    timer = setInterval(() => {
      state.pomodoroSec = Math.max(0, state.pomodoroSec - 1);
      const m = String(Math.floor(state.pomodoroSec / 60)).padStart(2, "0");
      const s = String(state.pomodoroSec % 60).padStart(2, "0");
      const el = document.getElementById("pomo-clock");
      if (el) el.textContent = `${m}:${s}`;
    }, 1000);
  };
}

function openDrawer(title, html) {
  document.getElementById("drawer-title").textContent = title;
  document.getElementById("drawer-body").innerHTML = html;
  document.getElementById("side-drawer").classList.remove("hidden");
}

function renderBookmarks() {
  const bar = document.getElementById("bookmarks-bar");
  bar.innerHTML = "";
  state.bookmarks.forEach((b) => {
    const el = document.createElement("div");
    el.className = "bookmark-item";
    el.textContent = b.title;
    el.onclick = () => navigateTab(state.activeTabId, b.url);
    bar.appendChild(el);
  });
}

function renderVault() {
  const pwBox = document.getElementById("passwords-list");
  pwBox.innerHTML = state.passwords.map((p, i) => `<div class="list-row"><div><strong>${p.site}</strong><br/><span class="hint-text">${p.login}</span></div><button class="danger-btn" data-i="${i}">✕</button></div>`).join("") || `<p class="hint-text">Нет паролей</p>`;
  pwBox.querySelectorAll("button").forEach((b) => { b.onclick = () => { state.passwords.splice(+b.dataset.i, 1); localStorage.setItem("kol3_passwords", JSON.stringify(state.passwords)); renderVault(); }; });
  const tBox = document.getElementById("totp-list");
  tBox.innerHTML = state.totp.map((t, i) => `<div class="list-row"><div><strong>${t.label}</strong><br/><span class="hint-text">Ключ: ${t.secret}</span></div><button class="danger-btn" data-i="${i}">✕</button></div>`).join("") || `<p class="hint-text">Нет 2FA ключей</p>`;
  tBox.querySelectorAll("button").forEach((b) => { b.onclick = () => { state.totp.splice(+b.dataset.i, 1); localStorage.setItem("kol3_totp", JSON.stringify(state.totp)); renderVault(); }; });
}

document.addEventListener("DOMContentLoaded", () => {
  applyVisuals();
  renderBookmarks();
  createTab("kol://newtab");

  if (state.lockHash) {
    const screen = document.getElementById("lock-screen");
    screen.classList.remove("hidden");
    document.getElementById("lock-unlock-btn").onclick = async () => {
      const val = document.getElementById("lock-password-input").value;
      const h = await pbkdf2Hash(val, state.lockSalt);
      if (h === state.lockHash) screen.classList.add("hidden");
      else document.getElementById("lock-error").classList.remove("hidden");
    };
  }

  document.getElementById("new-tab-btn").onclick = () => createTab("kol://newtab", false);
  document.getElementById("btn-private").onclick = () => createTab("kol://newtab", true);
  document.getElementById("btn-reopen-tab").onclick = () => { const u = state.closedTabs.pop(); if (u) createTab(u); };
  document.getElementById("btn-toggle-vertical").onclick = () => { state.verticalTabs = !state.verticalTabs; localStorage.setItem("kol3_vtabs", String(state.verticalTabs)); applyVisuals(); };
  document.getElementById("btn-home").onclick = () => navigateTab(state.activeTabId, "kol://newtab");
  document.getElementById("address-bar").onkeydown = (e) => { if (e.key === "Enter") navigateTab(state.activeTabId, e.target.value); };
  document.getElementById("btn-scroll-top").onclick = () => document.getElementById("viewport-container").scrollTo({ top: 0, behavior: "smooth" });
  document.getElementById("drawer-close").onclick = () => document.getElementById("side-drawer").classList.add("hidden");

  document.getElementById("btn-cmd").onclick = () => openDrawer("⌘ Палитра команд", `
    <button class="secondary-btn" onclick="createTab('kol://newtab')">Новая вкладка</button>
    <button class="secondary-btn" onclick="createTab('kol://newtab', true)">Приватная вкладка</button>
    <button class="secondary-btn" onclick="document.getElementById('settings-modal').classList.remove('hidden')">Настройки</button>
  `);

  document.getElementById("btn-ai").onclick = () => {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    openDrawer("✨ AI-саммари и перевод", `<p class="hint-text">Текущий URL: ${tab?.url || ""}</p><p>Локальный режим готов: добавьте API-ключ в обёртке или используйте быстрый перевод выделенного текста.</p>`);
  };

  document.getElementById("btn-tts").onclick = () => {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(tab?.title || "КолБраузер"));
    }
  };

  document.getElementById("btn-qr").onclick = () => {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    openDrawer("📱 QR и P2P-ссылка", `<p class="hint-text">${tab?.url || "kol://newtab"}</p><button class="primary-btn" onclick="navigator.clipboard.writeText('${tab?.url || ""}')">Копировать ссылку</button>`);
  };

  document.getElementById("btn-bookmark").onclick = () => {
    const tab = state.tabs.find((t) => t.id === state.activeTabId);
    if (!tab || tab.url === "kol://newtab") return;
    state.bookmarks.push({ title: tab.title, url: tab.url });
    localStorage.setItem("kol3_bookmarks", JSON.stringify(state.bookmarks));
    renderBookmarks();
  };

  document.getElementById("btn-find").onclick = () => document.getElementById("find-bar").classList.toggle("hidden");
  document.getElementById("find-close").onclick = () => document.getElementById("find-bar").classList.add("hidden");
  document.getElementById("find-input").oninput = (e) => {
    const q = e.target.value.trim().toLowerCase();
    const txt = (document.getElementById("view-" + state.activeTabId)?.innerText || "").toLowerCase();
    const n = q ? txt.split(q).length - 1 : 0;
    document.getElementById("find-count").textContent = `${n} совпадений`;
  };

  document.querySelectorAll(".close-modal").forEach((b) => { b.onclick = () => document.getElementById(b.dataset.close).classList.add("hidden"); });
  document.getElementById("profile-trigger").onclick = () => {
    document.getElementById("edit-username").value = state.user.name;
    document.getElementById("profile-modal").classList.remove("hidden");
  };
  document.getElementById("save-profile-btn").onclick = () => {
    state.user.name = document.getElementById("edit-username").value.trim() || "Гость";
    localStorage.setItem("kol3_user", JSON.stringify(state.user));
    applyVisuals();
    document.getElementById("profile-modal").classList.add("hidden");
  };

  const readImg = (input, cb) => {
    const f = input.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => cb(ev.target.result);
    r.readAsDataURL(f);
  };
  document.getElementById("profile-avatar-file").onchange = (e) => readImg(e.target, (d) => { state.user.avatar = d; localStorage.setItem("kol3_user", JSON.stringify(state.user)); applyVisuals(); });
  document.getElementById("onboarding-avatar-file").onchange = (e) => readImg(e.target, (d) => { state.user.avatar = d; });
  document.getElementById("onboarding-submit").onclick = () => {
    state.user.name = document.getElementById("onboarding-name").value.trim() || "Гость";
    localStorage.setItem("kol3_user", JSON.stringify(state.user));
    applyVisuals();
    document.getElementById("onboarding-modal").classList.add("hidden");
  };

  document.getElementById("btn-settings").onclick = () => {
    document.getElementById("search-engine-select").value = state.engine;
    document.getElementById("power-profile-select").value = state.powerProfile;
    document.getElementById("night-filter-range").value = state.nightKelvin;
    document.getElementById("https-only-toggle").checked = state.httpsOnly;
    document.getElementById("tracker-block-toggle").checked = state.blockTrackers;
    document.getElementById("webrtc-guard-toggle").checked = state.webrtcGuard;
    document.getElementById("doh-toggle").checked = state.doh;
    document.getElementById("anti-clickbait-toggle").checked = state.antiClickbait;
    document.getElementById("settings-modal").classList.remove("hidden");
  };
  document.getElementById("search-engine-select").onchange = (e) => { state.engine = e.target.value; localStorage.setItem("kol3_engine", state.engine); };
  document.getElementById("power-profile-select").onchange = (e) => { state.powerProfile = e.target.value; localStorage.setItem("kol3_power", state.powerProfile); };
  document.getElementById("night-filter-range").oninput = (e) => { state.nightKelvin = +e.target.value; localStorage.setItem("kol3_kelvin", String(state.nightKelvin)); applyVisuals(); };
  document.getElementById("https-only-toggle").onchange = (e) => { state.httpsOnly = e.target.checked; localStorage.setItem("kol3_https", String(state.httpsOnly)); };
  document.getElementById("tracker-block-toggle").onchange = (e) => { state.blockTrackers = e.target.checked; localStorage.setItem("kol3_trackers", String(state.blockTrackers)); };
  document.getElementById("webrtc-guard-toggle").onchange = (e) => { state.webrtcGuard = e.target.checked; localStorage.setItem("kol3_webrtc", String(state.webrtcGuard)); };
  document.getElementById("doh-toggle").onchange = (e) => { state.doh = e.target.checked; localStorage.setItem("kol3_doh", String(state.doh)); };
  document.getElementById("anti-clickbait-toggle").onchange = (e) => { state.antiClickbait = e.target.checked; localStorage.setItem("kol3_clickbait", String(state.antiClickbait)); };

  document.getElementById("set-browser-password-btn").onclick = async () => {
    const p = document.getElementById("new-browser-password").value.trim();
    if (!p) return;
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, "0")).join("");
    state.lockSalt = salt;
    state.lockHash = await pbkdf2Hash(p, salt);
    localStorage.setItem("kol3_lock_salt", salt);
    localStorage.setItem("kol3_lock_hash", state.lockHash);
    document.getElementById("new-browser-password").value = "";
    alert("Мастер-пароль PBKDF2 сохранён");
  };

  document.getElementById("btn-export-vault").onclick = () => {
    const blob = new Blob([JSON.stringify({ version: KOL_VERSION, user: state.user, bookmarks: state.bookmarks, history: state.history, passwords: state.passwords, totp: state.totp, notes: state.notes }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "kolbrowser-v3-backup.json";
    a.click();
  };
  document.getElementById("input-import-vault").onchange = (e) => readImg(e.target, (raw) => {
    try {
      const jsonStr = atob(raw.split(",")[1] || "");
      const d = JSON.parse(jsonStr);
      if (d.bookmarks) state.bookmarks = d.bookmarks;
      if (d.passwords) state.passwords = d.passwords;
      if (d.totp) state.totp = d.totp;
      if (d.notes) state.notes = d.notes;
      renderBookmarks();
      alert("Импортировано");
    } catch (_) { alert("Ошибка JSON"); }
  });

  document.getElementById("btn-passwords").onclick = () => { renderVault(); document.getElementById("passwords-modal").classList.remove("hidden"); };
  document.getElementById("pw-generate").onclick = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
    document.getElementById("pw-secret").value = Array.from({ length: 18 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
  };
  document.getElementById("pw-add-btn").onclick = () => {
    const site = document.getElementById("pw-site").value.trim();
    const login = document.getElementById("pw-login").value.trim();
    const secret = document.getElementById("pw-secret").value.trim();
    if (!site || !login || !secret) return;
    state.passwords.unshift({ site, login, secret });
    localStorage.setItem("kol3_passwords", JSON.stringify(state.passwords));
    renderVault();
  };
  document.getElementById("totp-add-btn").onclick = () => {
    const label = document.getElementById("totp-label").value.trim();
    const secret = document.getElementById("totp-secret").value.trim();
    if (!label || !secret) return;
    state.totp.unshift({ label, secret });
    localStorage.setItem("kol3_totp", JSON.stringify(state.totp));
    renderVault();
  };

  document.getElementById("btn-history").onclick = () => {
    const list = document.getElementById("history-list");
    list.innerHTML = state.history.map((h) => `<div class="list-row"><span>${h.url}</span><span class="hint-text">${h.time}</span></div>`).join("") || `<p class="hint-text">Пусто</p>`;
    document.getElementById("history-modal").classList.remove("hidden");
  };
  document.getElementById("clear-history-btn").onclick = () => { state.history = []; localStorage.setItem("kol3_history", "[]"); document.getElementById("history-list").innerHTML = ""; };

  document.getElementById("btn-theme").onclick = () => document.body.classList.toggle("light-theme");

  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); document.getElementById("btn-cmd").click(); }
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "t") { e.preventDefault(); document.getElementById("btn-reopen-tab").click(); }
  });
});
