const KEY = "memeLaunchpad.positions.v1";
const BACKUP_KEY = "memeLaunchpad.positions.backup.v1";
const SESSION_KEY = "memeLaunchpad.positions.session.v1";
const COOKIE_KEY = "mlp_pos_v1";
const UID_KEY = "memeLaunchpad.uid.v1";
const UID_COOKIE = "mlp_uid";
const IDB_NAME = "memeLaunchpad";
const IDB_STORE = "positions";
const LOGO_MAX = 6000;
const SERVER_URL = "../gate/positions.json";

function readKey(storage, key) {
  try {
    const raw = storage.getItem(key);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeKey(storage, key, list) {
  storage.setItem(key, JSON.stringify(list));
}

function slimLogo(logo) {
  const s = String(logo || "");
  if (!s || s.length <= LOGO_MAX) return s;
  return "";
}

function slimPosition(p) {
  if (!p || typeof p !== "object") return null;
  const mint = String(p.mint || "").trim();
  if (!mint) return null;
  const { sim, ...rest } = p;
  return {
    ...rest,
    mint,
    logo: slimLogo(rest.logo),
  };
}

function slimList(list) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(list) ? list : []) {
    const p = slimPosition(raw);
    if (!p || seen.has(p.mint)) continue;
    seen.add(p.mint);
    out.push(p);
  }
  return out;
}

/** Compact copy for cookies / server — no heavy logos. */
function compactPosition(p) {
  const clean = slimPosition(p);
  if (!clean) return null;
  return {
    mint: clean.mint,
    name: clean.name || "",
    symbol: clean.symbol || "",
    supply: clean.supply || "1000000000",
    decimals: clean.decimals || "9",
    liquiditySol: Number(clean.liquiditySol) || 0,
    tokenReserve: Number(clean.tokenReserve) || 0,
    priceSol: Number(clean.priceSol) || 0,
    mmVolume: Number(clean.mmVolume) || 0,
    paymentSig: clean.paymentSig || "",
    createdAt: Number(clean.createdAt) || Date.now(),
    topUps: Array.isArray(clean.topUps) ? clean.topUps.slice(-20) : [],
    wallet: clean.wallet || "",
  };
}

function compactList(list) {
  return slimList(list).map(compactPosition).filter(Boolean);
}

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("no idb"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("idb open failed"));
  });
}

async function idbWrite(list) {
  const db = await openIdb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("idb write failed"));
      tx.objectStore(IDB_STORE).put(list, "all");
    });
  } finally {
    db.close();
  }
}

async function idbRead() {
  const db = await openIdb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get("all");
      req.onsuccess = () => {
        const v = req.result;
        resolve(Array.isArray(v) ? v : []);
      };
      req.onerror = () => reject(req.error || new Error("idb read failed"));
    });
  } finally {
    db.close();
  }
}

function readCookie(name) {
  try {
    const m = document.cookie.match(
      new RegExp("(?:^|; )" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "=([^;]*)")
    );
    return m ? decodeURIComponent(m[1]) : "";
  } catch {
    return "";
  }
}

function writeCookie(name, value, days = 400) {
  try {
    const maxAge = Math.floor(days * 86400);
    document.cookie =
      name +
      "=" +
      encodeURIComponent(value) +
      "; Path=/; Max-Age=" +
      maxAge +
      "; SameSite=Lax";
  } catch {
    /* ignore */
  }
}

function readCookiePositions() {
  try {
    const raw = readCookie(COOKIE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeCookiePositions(list) {
  try {
    const compact = compactList(list);
    let payload = JSON.stringify(compact);
    // Stay under typical cookie size limits
    while (payload.length > 3500 && compact.length > 1) {
      compact.pop();
      payload = JSON.stringify(compact);
    }
    if (payload.length > 3500) {
      // Drop logos already gone; shrink further by dropping topUps
      const tiny = compact.map(({ topUps, ...r }) => r);
      payload = JSON.stringify(tiny);
    }
    if (payload.length <= 3800) writeCookie(COOKIE_KEY, payload);
  } catch (err) {
    console.warn("[store] cookie save failed", err);
  }
}

function ensureUid() {
  let uid = "";
  try {
    uid = localStorage.getItem(UID_KEY) || "";
  } catch {
    uid = "";
  }
  if (!uid) uid = readCookie(UID_COOKIE);
  if (!/^[a-zA-Z0-9_-]{16,64}$/.test(uid)) {
    uid =
      "u" +
      Math.random().toString(36).slice(2) +
      Date.now().toString(36) +
      Math.random().toString(36).slice(2);
    uid = uid.slice(0, 40);
  }
  try {
    localStorage.setItem(UID_KEY, uid);
  } catch {
    /* ignore */
  }
  writeCookie(UID_COOKIE, uid);
  return uid;
}

function mergeByMint(...lists) {
  const map = new Map();
  for (const list of lists) {
    for (const p of slimList(list)) {
      const prev = map.get(p.mint);
      if (!prev) {
        map.set(p.mint, p);
        continue;
      }
      const newer =
        (Number(p.createdAt) || 0) >= (Number(prev.createdAt) || 0) ? p : prev;
      const other = newer === p ? prev : p;
      const richerLiq =
        (Number(p.liquiditySol) || 0) >= (Number(prev.liquiditySol) || 0) ? p : prev;
      map.set(p.mint, {
        ...other,
        ...newer,
        logo: newer.logo || other.logo || "",
        liquiditySol: Math.max(
          Number(richerLiq.liquiditySol) || 0,
          Number(newer.liquiditySol) || 0,
          Number(other.liquiditySol) || 0
        ),
        topUps:
          (Array.isArray(newer.topUps) && newer.topUps.length >= (other.topUps?.length || 0)
            ? newer.topUps
            : other.topUps) || [],
        wallet: newer.wallet || other.wallet || "",
      });
    }
  }
  return [...map.values()].sort(
    (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
  );
}

const hydrateListeners = new Set();
let hydrateDone = false;
let hydratePromise = null;
let serverSyncTimer = 0;

export function onPositionsHydrated(fn) {
  if (typeof fn !== "function") return () => {};
  if (hydrateDone) {
    try {
      fn(loadPositionsFromDiskOnly());
    } catch {
      /* ignore */
    }
    return () => {};
  }
  hydrateListeners.add(fn);
  return () => hydrateListeners.delete(fn);
}

function notifyHydrated(list) {
  hydrateDone = true;
  for (const fn of [...hydrateListeners]) {
    try {
      fn(list);
    } catch {
      /* ignore */
    }
  }
  hydrateListeners.clear();
}

function loadPositionsFromDiskOnly() {
  return mergeByMint(
    readKey(localStorage, KEY),
    readKey(localStorage, BACKUP_KEY),
    readKey(sessionStorage, SESSION_KEY),
    readCookiePositions()
  );
}

async function fetchServerPositions(uid) {
  const r = await fetch(SERVER_URL + "?uid=" + encodeURIComponent(uid), {
    cache: "no-store",
    credentials: "same-origin",
  });
  if (!r.ok) return [];
  const j = await r.json().catch(() => null);
  return Array.isArray(j?.positions) ? j.positions : [];
}

function pushServerPositions(uid, list) {
  const body = JSON.stringify({ uid, positions: compactList(list) });
  // keepalive so save survives page unload
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon(SERVER_URL, blob)) return;
    }
  } catch {
    /* fall through */
  }
  fetch(SERVER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    cache: "no-store",
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => {});
}

function scheduleServerSync(list) {
  clearTimeout(serverSyncTimer);
  serverSyncTimer = setTimeout(() => {
    try {
      pushServerPositions(ensureUid(), list);
    } catch {
      /* ignore */
    }
  }, 400);
}

function persistList(arr) {
  try {
    writeKey(sessionStorage, SESSION_KEY, arr);
  } catch (err) {
    console.warn("[store] session save failed", err);
  }

  try {
    writeKey(localStorage, KEY, arr);
    writeKey(localStorage, BACKUP_KEY, arr);
  } catch (err) {
    console.warn("[store] local save failed, retrying without logos", err);
    const noLogo = arr.map((p) => ({ ...p, logo: "" }));
    try {
      writeKey(localStorage, KEY, noLogo);
      writeKey(localStorage, BACKUP_KEY, noLogo);
    } catch (err2) {
      console.error("[store] local save failed", err2);
    }
  }

  writeCookiePositions(arr);
  idbWrite(arr).catch((err) => console.warn("[store] idb save failed", err));
  scheduleServerSync(arr);
  return arr;
}

export function savePositions(list, { allowEmpty = false } = {}) {
  const arr = slimList(list);
  if (!arr.length && !allowEmpty) {
    const existing = loadPositionsFromDiskOnly();
    if (existing.length) {
      console.warn("[store] blocked empty overwrite of positions");
      return existing;
    }
  }
  return persistList(arr);
}

export function loadPositions() {
  ensureHydrate();
  return loadPositionsFromDiskOnly();
}

function ensureHydrate() {
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    const uid = ensureUid();
    let idbList = [];
    let serverList = [];
    try {
      idbList = await idbRead();
    } catch {
      idbList = [];
    }
    try {
      serverList = await fetchServerPositions(uid);
    } catch {
      serverList = [];
    }
    const disk = loadPositionsFromDiskOnly();
    const merged = mergeByMint(disk, idbList, serverList);
    if (merged.length) {
      // Always re-persist merged so all layers catch up
      try {
        persistList(merged);
      } catch {
        /* ignore */
      }
    }
    notifyHydrated(merged);
    return merged;
  })().catch((err) => {
    console.warn("[store] hydrate failed", err);
    const disk = loadPositionsFromDiskOnly();
    notifyHydrated(disk);
    return disk;
  });
  return hydratePromise;
}

/** Await full merge from disk + IndexedDB + server. */
export function loadPositionsAsync() {
  return ensureHydrate();
}

export function upsertPosition(pos) {
  const clean = slimPosition(pos);
  if (!clean) return loadPositions();
  const list = loadPositionsFromDiskOnly().filter((p) => p.mint !== clean.mint);
  list.unshift(clean);
  savePositions(list);
  const check = loadPositionsFromDiskOnly().some((p) => p.mint === clean.mint);
  if (!check) {
    console.error("[store] upsert verify failed for", clean.mint);
  }
  return list;
}

export function saveAllPositions(list) {
  return savePositions(Array.isArray(list) ? list : []);
}

export function removePosition(mint) {
  const list = loadPositionsFromDiskOnly().filter((p) => p.mint !== mint);
  return savePositions(list, { allowEmpty: true });
}

export function getPosition(mint) {
  return loadPositions().find((p) => p.mint === mint) || null;
}

export function addLiquidity(mint, solAmount) {
  const amt = Number(solAmount) || 0;
  if (!(amt > 0)) return null;
  const list = loadPositionsFromDiskOnly();
  const idx = list.findIndex((p) => p.mint === mint);
  if (idx < 0) return null;
  const pos = { ...list[idx] };
  pos.liquiditySol = (Number(pos.liquiditySol) || 0) + amt;
  pos.topUps = Array.isArray(pos.topUps) ? pos.topUps.slice() : [];
  pos.topUps.push({ sol: amt, at: Date.now() });
  list[idx] = pos;
  savePositions(list);
  return pos;
}

/** pct 1–100. At 100 removes the position. Returns { removed, withdrawnSol, pos }. */
export function removeLiquidityPct(mint, pct) {
  const p = Math.min(100, Math.max(0, Number(pct) || 0));
  if (!(p > 0)) return null;
  const list = loadPositionsFromDiskOnly();
  const idx = list.findIndex((x) => x.mint === mint);
  if (idx < 0) return null;
  const cur = list[idx];
  const pooled = Math.max(Number(cur.liquiditySol) || 0, 0);
  const withdrawnSol = (pooled * p) / 100;
  if (p >= 100) {
    list.splice(idx, 1);
    savePositions(list, { allowEmpty: true });
    return { removed: true, withdrawnSol, pos: null };
  }
  const pos = { ...cur, liquiditySol: Math.max(0, pooled - withdrawnSol) };
  list[idx] = pos;
  savePositions(list);
  return { removed: false, withdrawnSol, pos };
}

// Kick hydrate early so data is ready ASAP
ensureHydrate();
