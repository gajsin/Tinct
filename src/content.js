/**
 * Tinct content script — toggles html[data-tinct-theme] based on settings.
 *
 * Modes per host: 'dark' | 'light' | 'system'.
 *   scope 'global': effective = sites[host] ?? global
 *   scope 'sites' : effective = sites[host] ?? null (unlisted sites untouched)
 *   system        = resolved against matchMedia('(prefers-color-scheme: dark)')
 *
 * Theme = attribute on <html>. Static CSS (theme.css) is injected by the
 * manifest but inert until the attribute is set. Removing it reverts instantly.
 */
(() => {
  "use strict";

  const ATTR = "data-tinct-theme";
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  let settings = { global: "system", sites: {}, scope: "global", tune: { brightness: 100, contrast: 100, sepia: 0 } };

  function clamp(value, min, max, def) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def;
  }

  function normalizeTune(value) {
    const s = value && typeof value === "object" ? value : {};
    return {
      brightness: clamp(s.brightness, 50, 150, 100),
      contrast: clamp(s.contrast, 80, 130, 100),
      sepia: clamp(s.sepia, 0, 100, 0),
    };
  }

  const hostname = () => {
    try {
      return location.hostname.replace(/^www\./, "").toLowerCase();
    } catch (_) {
      return "";
    }
  };

  /** Check exact domain first, then parent domain fallback (e.g. sub.domain.com -> domain.com). */
  function findSiteMode(host) {
    if (!host || !settings.sites) return null;
    if (Object.prototype.hasOwnProperty.call(settings.sites, host)) {
      return settings.sites[host];
    }
    let dot = host.indexOf(".");
    while (dot !== -1) {
      const parent = host.slice(dot + 1);
      if (parent && Object.prototype.hasOwnProperty.call(settings.sites, parent)) {
        return settings.sites[parent];
      }
      dot = host.indexOf(".", dot + 1);
    }
    return null;
  }

  /** Returns 'dark' | 'light' | 'system' | null (null = leave site untouched). */
  function effectiveMode() {
    const host = hostname();
    const siteMode = findSiteMode(host);
    if (siteMode !== null) {
      return siteMode;
    }
    return settings.scope === "sites" ? null : settings.global;
  }

  function parseSettings(data) {
    const d = data && typeof data === "object" ? data : {};
    return {
      global: ["dark", "light", "system"].includes(d.global) ? d.global : "system",
      sites: (d.sites && typeof d.sites === "object") ? d.sites : {},
      scope: d.scope === "sites" ? "sites" : "global",
      tune: normalizeTune(d.tune),
    };
  }

  function apply() {
    const mode = effectiveMode();
    const dark = mode === "dark" || (mode === "system" && mq.matches);
    const root = document.documentElement;
    if (!root) return;
    if (dark) {
      root.setAttribute(ATTR, "dark");
      root.style.setProperty("--tinct-b", settings.tune.brightness + "%");
      root.style.setProperty("--tinct-c", settings.tune.contrast + "%");
      root.style.setProperty("--tinct-s", settings.tune.sepia + "%");
    } else {
      root.removeAttribute(ATTR);
      root.style.removeProperty("--tinct-b");
      root.style.removeProperty("--tinct-c");
      root.style.removeProperty("--tinct-s");
    }
  }

  function loadAndApply() {
    chrome.storage.sync.get({ global: "system", sites: {}, scope: "global", tune: { brightness: 100, contrast: 100, sepia: 0 } }, (data) => {
      settings = parseSettings(data);
      apply();
    });
  }

  try {
    mq.addEventListener("change", apply);

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "sync") return;
      if (changes.global || changes.sites || changes.scope || changes.tune) {
        // Re-validate through parseSettings — same rules as loadAndApply,
        // one source of truth for shape/defaults.
        settings = parseSettings({ ...settings, ...Object.fromEntries(Object.keys(changes).map((k) => [k, changes[k].newValue])) });
        apply();
      }
    });

    // Initial apply uses in-memory defaults (no flash of wrong theme from a
    // missing attribute); storage callback refines it.
    // ponytail: real FOUC remains until storage answers (~ms on sync);
    // cache last theme in chrome.storage.session if it ever becomes visible.
    apply();
    loadAndApply();
  } catch (err) {
    console.error("[Tinct] init failed:", err);
  }
})();
