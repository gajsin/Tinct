// Runnable check for src/content.js storage-merge logic.
// Run: node tests/content-check.js
const fs = require("fs"), vm = require("vm"), assert = require("assert"), path = require("path");

const listeners = { storage: [] };
const rootAttrs = {};
const rootStyle = {};
const documentElement = {
  setAttribute: (k, v) => { rootAttrs[k] = v; },
  removeAttribute: (k) => { delete rootAttrs[k]; },
  style: {
    setProperty: (k, v) => { rootStyle[k] = v; },
    removeProperty: (k) => { delete rootStyle[k]; },
  },
};
const mq = { matches: true, addEventListener: () => {} }; // OS = dark
const sandbox = {
  window: { matchMedia: () => mq },
  document: { documentElement },
  console,
  chrome: {
    storage: {
      sync: {
        get: (_defaults, cb) => cb({}),
        set: () => {},
      },
      onChanged: { addListener: (fn) => listeners.storage.push(fn) },
    },
  },
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "content.js"), "utf8"), sandbox);

// 1) initial apply: defaults global='system', OS dark -> attribute set
assert.strictEqual(rootAttrs["data-tinct-theme"], "dark", "initial dark apply");

// 2) partial onChanged: only tune changes -> other keys survive the merge
listeners.storage[0]({ tune: { newValue: { brightness: 130 } } }, "sync");
assert.strictEqual(rootAttrs["data-tinct-theme"], "dark", "still dark after tune change");
assert.strictEqual(rootStyle["--tinct-b"], "130%", "brightness applied");
assert.strictEqual(rootStyle["--tinct-s"], "0%", "untouched sepia default kept");

// 3) garbage value falls back to validated default
listeners.storage[0]({ global: { newValue: "bogus" } }, "sync");
assert.strictEqual(rootAttrs["data-tinct-theme"], "dark", "bogus global -> system + dark OS");

// 4) switch global to light -> attribute removed
listeners.storage[0]({ global: { newValue: "light" } }, "sync");
assert.strictEqual(rootAttrs["data-tinct-theme"], undefined, "light removes attr");
assert.strictEqual(rootStyle["--tinct-b"], undefined, "light clears tune vars");

console.log("OK: initial apply, partial merge, garbage fallback, light switch");
