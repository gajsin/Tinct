/**
 * Tinct popup script
 * Manage site visual adaptation, scope, site list, and appearance tuning (Brightness, Contrast, Warmth).
 * Motion Craft & Apple Fluid Physics.
 */
(() => {
  "use strict";

  const MODES = ["dark", "light", "system"];
  const MODE_LABEL = { dark: "Dark", light: "Light", system: "System" };
  const SVG_ICONS = {
    dark: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M13.5 9.75A6 6 0 1 1 6.25 2.5 4.75 4.75 0 0 0 13.5 9.75z"/></svg>`,
    light: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="8" cy="8" r="3.25"/><path d="M8 1.5v1.5M8 13v1.5M1.5 8h1.5M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M3.4 12.6l1.1-1.1M11.5 4.5l1.1-1.1" stroke-linecap="round"/></svg>`,
    system: `<svg width="11" height="11" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2.5" width="12" height="8.5" rx="1.5"/><path d="M5.5 14h5M8 11v3" stroke-linecap="round"/></svg>`,
  };
  const CLOSE_SVG = `<svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l10 10M13 3L3 13"/></svg>`;

  const SLIDERS = [
    { key: "brightness", min: 50, max: 150, def: 100 },
    { key: "contrast", min: 80, max: 130, def: 100 },
    { key: "sepia", min: 0, max: 100, def: 0 },
  ];

  const el = {
    scopeSegmented: document.getElementById("scope-segmented"),
    scopeGlobal: document.getElementById("scope-global"),
    scopeSites: document.getElementById("scope-sites"),
    globalThemeSection: document.getElementById("global-theme-section"),
    themeSegmented: document.getElementById("theme-segmented"),
    themeSystem: document.getElementById("theme-system"),
    themeLight: document.getElementById("theme-light"),
    themeDark: document.getElementById("theme-dark"),
    brightness: document.getElementById("brightness"),
    brightnessVal: document.getElementById("brightness-val"),
    contrast: document.getElementById("contrast"),
    contrastVal: document.getElementById("contrast-val"),
    sepia: document.getElementById("sepia"),
    sepiaVal: document.getElementById("sepia-val"),
    sitesCollapsible: document.getElementById("sites-collapsible"),
    currentSiteWrapper: document.getElementById("current-site-wrapper"),
    currentTabFav: document.getElementById("current-tab-fav"),
    currentTabName: document.getElementById("current-tab-name"),
    currentTabAddBtn: document.getElementById("current-tab-add-btn"),
    sitesCard: document.getElementById("sites-card"),
    siteList: document.getElementById("site-list"),
    addForm: document.getElementById("add-form"),
    addInput: document.getElementById("add-input"),
    addBtn: document.getElementById("add-btn"),
    errorBanner: document.getElementById("error-banner"),
    errorText: document.getElementById("error-text"),
  };

  let tabHost = "";
  let tabFavIconUrl = "";
  let global = "system";
  let sites = {};
  let scope = "global";
  let tune = { brightness: 100, contrast: 100, sepia: 0 };
  let persistTimeout = null;
  const systemMq = window.matchMedia("(prefers-color-scheme: dark)");

  function extractDomain(input) {
    let s = String(input || "").trim();
    if (!s) return "";
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
      s = "https://" + s;
    }
    try {
      const u = new URL(s);
      let host = u.hostname.toLowerCase().replace(/^www\./, "");
      if ((host.includes(".") || host === "localhost") && !host.includes(" ") && /^([a-z0-9-_]+\.)*[a-z0-9-_]+$/i.test(host)) {
        return host;
      }
    } catch (_) {}
    return "";
  }

  // ponytail: sync storage quota limit ~200 sites (8KB/item), switch to local storage if larger list needed
  function clamp(value, min, max, def) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  }

  function showError(msg) {
    if (el.errorBanner && el.errorText) {
      el.errorText.textContent = msg;
      el.errorBanner.hidden = false;
    }
    console.error("[Tinct]", msg);
  }

  function hideError() {
    if (el.errorBanner) {
      el.errorBanner.hidden = true;
      el.errorText.textContent = "";
    }
  }

  function render() {
    const isGlobal = scope === "global";
    el.scopeGlobal.setAttribute("aria-checked", String(isGlobal));
    el.scopeSites.setAttribute("aria-checked", String(!isGlobal));
    if (el.scopeSegmented) el.scopeSegmented.dataset.active = scope;
    if (el.globalThemeSection) el.globalThemeSection.hidden = !isGlobal;
    if (el.sitesCollapsible) el.sitesCollapsible.hidden = isGlobal;
    if (el.themeSystem) el.themeSystem.setAttribute("aria-checked", String(global === "system"));
    if (el.themeLight) el.themeLight.setAttribute("aria-checked", String(global === "light"));
    if (el.themeDark) el.themeDark.setAttribute("aria-checked", String(global === "dark"));
    if (el.themeSegmented) el.themeSegmented.dataset.active = global;

    // Resolve system mode so data-theme is always set: kills the duplicated
    // @media dark-token block in CSS (single source of truth).
    const resolved = global === "system" ? (systemMq.matches ? "dark" : "light") : global;
    document.documentElement.setAttribute("data-theme", resolved);

    // Live-follow OS theme while popup is open
    if (!render._mqBound) {
      systemMq.addEventListener("change", render);
      render._mqBound = true;
    }

    renderSiteList();
  }

  function renderSiteList() {
    const hosts = Object.keys(sites).sort();
    const hasCurrent = Boolean(tabHost && Object.prototype.hasOwnProperty.call(sites, tabHost));

    if (el.currentSiteWrapper) {
      if (tabHost && !hasCurrent && scope === "sites") {
        el.currentSiteWrapper.hidden = false;
        el.currentTabName.textContent = tabHost;
        el.currentTabFav.src = tabFavIconUrl || `https://www.google.com/s2/favicons?domain=${tabHost}&sz=32`;
        el.currentTabFav.onerror = () => { el.currentTabFav.src = "../icons/icon16.png"; };
      } else {
        el.currentSiteWrapper.hidden = true;
      }
    }

    if (el.sitesCard) {
      el.sitesCard.hidden = hosts.length === 0;
    }

    el.siteList.textContent = "";
    if (hosts.length === 0) return;

    for (const host of hosts) {
      const mode = (sites[host] && MODES.includes(sites[host])) ? sites[host] : "dark";
      const li = document.createElement("li");
      li.className = "site-row";

      const left = document.createElement("div");
      left.className = "site-row-left";

      const favContainer = document.createElement("div");
      favContainer.className = "favicon-container";

      const fav = document.createElement("img");
      fav.src = `https://www.google.com/s2/favicons?domain=${host}&sz=32`;
      fav.alt = "";
      fav.onerror = () => { fav.src = "../icons/icon16.png"; };
      favContainer.appendChild(fav);

      const name = document.createElement("span");
      name.className = "site-row-name";
      name.textContent = host;
      name.title = host;
      left.append(favContainer, name);

      const right = document.createElement("div");
      right.className = "site-row-right";

      const modeBtn = document.createElement("button");
      modeBtn.type = "button";
      modeBtn.className = "mode-pill-btn";
      modeBtn.title = `Theme: ${MODE_LABEL[mode]} (click to switch)`;
      modeBtn.innerHTML = `${SVG_ICONS[mode]}<span>${MODE_LABEL[mode]}</span>`;
      modeBtn.addEventListener("click", () => {
        const nextIdx = (MODES.indexOf(mode) + 1) % MODES.length;
        setSiteMode(host, MODES[nextIdx]);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "site-del-btn";
      delBtn.title = `Remove ${host}`;
      delBtn.setAttribute("aria-label", `Remove ${host}`);
      delBtn.innerHTML = CLOSE_SVG;
      delBtn.addEventListener("click", () => {
        li.classList.add("site-row-exit");
        setTimeout(() => removeSite(host), 140);
      });

      right.append(modeBtn, delBtn);
      li.append(left, right);
      el.siteList.appendChild(li);
    }
  }

  function updateSliderFill(input, val, min, max) {
    input.style.setProperty("--fill", `${((val - min) / (max - min)) * 100}%`);
  }

  function triggerBadgePop(display) {
    display.classList.remove("badge-pop");
    void display.offsetWidth;
    display.classList.add("badge-pop");
  }

  function renderTune() {
    for (const { key, min, max } of SLIDERS) {
      const val = tune[key];
      el[key].value = val;
      el[`${key}Val`].textContent = val + "%";
      updateSliderFill(el[key], val, min, max);
    }
  }

  function persist() {
    clearTimeout(persistTimeout);
    try {
      chrome.storage.sync.set({ global, sites, scope, tune }, () => {
        if (chrome.runtime.lastError) {
          showError("Failed to save settings: " + chrome.runtime.lastError.message);
        } else {
          hideError();
        }
      });
      render();
    } catch (err) {
      showError("Storage save error: " + err);
    }
  }

  function persistTune() {
    clearTimeout(persistTimeout);
    try {
      chrome.storage.sync.set({ tune }, () => {
        if (chrome.runtime.lastError) {
          showError("Failed to save adjustments: " + chrome.runtime.lastError.message);
        } else {
          hideError();
        }
      });
    } catch (err) {
      showError("Storage save error: " + err);
    }
  }

  function debouncedPersistTune() {
    clearTimeout(persistTimeout);
    persistTimeout = setTimeout(persistTune, 150);
  }

  function setSiteMode(host, mode) {
    if (!MODES.includes(mode)) return;
    sites[host] = mode;
    persist();
  }

  function removeSite(host) {
    try {
      delete sites[host];
      hideError();
      persist();
    } catch (err) {
      showError("Failed to delete site: " + err);
    }
  }

  function addDomain(domain) {
    const host = extractDomain(domain);
    if (!host) {
      showError("Enter a valid domain or URL");
      return false;
    }
    if (Object.prototype.hasOwnProperty.call(sites, host)) {
      showError(`"${host}" is already in Custom sites`);
      return false;
    }
    sites[host] = global === "light" ? "light" : "dark";
    hideError();
    persist();
    return true;
  }

  function resetSlider(key, def, min, max) {
    tune[key] = def;
    el[key].value = def;
    el[`${key}Val`].textContent = def + "%";
    updateSliderFill(el[key], def, min, max);
    triggerBadgePop(el[`${key}Val`]);
    persistTune();
  }

  function init() {
    el.scopeGlobal.addEventListener("click", () => {
      scope = "global";
      persist();
    });
    el.scopeSites.addEventListener("click", () => {
      scope = "sites";
      persist();
    });

    if (el.themeSystem) el.themeSystem.addEventListener("click", () => { global = "system"; persist(); });
    if (el.themeLight) el.themeLight.addEventListener("click", () => { global = "light"; persist(); });
    if (el.themeDark) el.themeDark.addEventListener("click", () => { global = "dark"; persist(); });

    if (el.currentTabAddBtn) {
      el.currentTabAddBtn.addEventListener("click", () => {
        if (tabHost && !Object.prototype.hasOwnProperty.call(sites, tabHost)) {
          addDomain(tabHost);
        }
      });
    }

    if (el.addInput) {
      el.addInput.addEventListener("input", () => {
        const host = extractDomain(el.addInput.value);
        if (el.addBtn) el.addBtn.disabled = !host;
        hideError();
      });
    }

    if (el.addForm) {
      el.addForm.addEventListener("submit", (e) => {
        e.preventDefault();
        if (addDomain(el.addInput.value)) {
          el.addInput.value = "";
          if (el.addBtn) el.addBtn.disabled = true;
        }
      });
    }

    for (const { key, min, max, def } of SLIDERS) {
      const input = el[key];
      const display = el[`${key}Val`];

      input.addEventListener("input", () => {
        let val = Number(input.value);

        // Apple Tactile Magnetic Snap to default resting values (±2%)
        if (Math.abs(val - def) <= 2) {
          val = def;
          input.value = def;
        }

        const prevVal = tune[key];
        tune[key] = val;
        display.textContent = val + "%";
        updateSliderFill(input, val, min, max);

        if (val === def && prevVal !== def) {
          triggerBadgePop(display);
        }

        debouncedPersistTune();
      });

      const label = display?.parentElement?.querySelector(".control-name");
      if (label) label.addEventListener("dblclick", () => resetSlider(key, def, min, max));
      input.addEventListener("change", persistTune);
      input.addEventListener("dblclick", () => resetSlider(key, def, min, max));
      display.addEventListener("dblclick", () => resetSlider(key, def, min, max));
    }

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      if (changes.global) global = ["dark", "light", "system"].includes(changes.global.newValue) ? changes.global.newValue : "system";
      if (changes.sites) sites = (changes.sites.newValue && typeof changes.sites.newValue === "object") ? changes.sites.newValue : {};
      if (changes.scope) scope = changes.scope.newValue === "sites" ? "sites" : "global";
      if (changes.tune) {
        const t = changes.tune.newValue || {};
        tune = {
          brightness: clamp(t.brightness, 50, 150, 100),
          contrast: clamp(t.contrast, 80, 130, 100),
          sepia: clamp(t.sepia, 0, 100, 0),
        };
        renderTune();
      }
      render();
    });

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      try {
        const tab = tabs && tabs[0];
        tabHost = extractDomain(tab && tab.url);
        tabFavIconUrl = (tab && tab.favIconUrl) ? tab.favIconUrl : "";

        chrome.storage.sync.get(
          {
            global: "system",
            sites: {},
            scope: "global",
            tune: { brightness: 100, contrast: 100, sepia: 0 },
          },
          (data) => {
            global = ["dark", "light", "system"].includes(data.global) ? data.global : "system";
            sites = (data.sites && typeof data.sites === "object") ? data.sites : {};
            scope = data.scope === "sites" ? "sites" : "global";
            tune = {
              brightness: clamp(data.tune && data.tune.brightness, 50, 150, 100),
              contrast: clamp(data.tune && data.tune.contrast, 80, 130, 100),
              sepia: clamp(data.tune && data.tune.sepia, 0, 100, 0),
            };
            render();
            renderTune();
          }
        );
      } catch (err) {
        showError("Tab read error: " + err);
      }
    });
  }

  init();
})();
