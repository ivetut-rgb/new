(function () {
  var KEY = "rms_human_ok_v2";
  var MIN_MS = 1800;

  try {
    if (localStorage.getItem(KEY) === "1") return;
  } catch (e) {}

  var openedAt = Date.now();
  var moved = false;

  var style = document.createElement("style");
  style.textContent =
    "html.human-locked,html.human-locked body{overflow:hidden!important}" +
    "#human-gate{position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;padding:24px;" +
    "background:radial-gradient(ellipse 70% 50% at 50% 20%,rgba(168,85,247,.18),transparent 60%)," +
    "radial-gradient(ellipse 50% 40% at 80% 80%,rgba(223,255,38,.08),transparent 55%),#06030f;" +
    "font-family:Geist,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif}" +
    "#human-gate *{box-sizing:border-box}" +
    ".human-gate-card{width:min(400px,100%);padding:36px 28px 28px;background:#0c0817;" +
    "border:1px solid rgba(168,85,247,.28);box-shadow:0 24px 64px rgba(0,0,0,.45);text-align:center;border-radius:12px}" +
    ".human-gate-mark{display:inline-grid;place-items:center;width:52px;height:52px;margin-bottom:18px;" +
    "color:#06030f;background:#dfff26;box-shadow:0 0 24px rgba(223,255,38,.22);border-radius:12px}" +
    "#human-gate h1{margin:0 0 10px;font-size:1.35rem;font-weight:700;letter-spacing:-.02em;color:#f4efff}" +
    ".human-gate-copy{margin:0 0 18px;font-size:.92rem;line-height:1.45;color:#9c8bc0}" +
    ".human-gate-check{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 14px;padding:14px 16px;" +
    "background:#040209;border:1px solid rgba(156,139,192,.22);cursor:pointer;text-align:left;" +
    "font-size:.95rem;font-weight:500;color:#f4efff;user-select:none;border-radius:12px}" +
    ".human-gate-check input{width:18px;height:18px;margin:0;accent-color:#dfff26;cursor:pointer;flex-shrink:0}" +
    ".human-gate-err{display:none;margin:0 0 12px;font-size:.82rem;color:#ff7a9a}" +
    ".human-gate-err.is-on{display:block}" +
    ".human-gate-hp{position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden;opacity:0}" +
    ".human-gate-btn{width:100%;min-height:48px;border:0;border-radius:12px;font-weight:700;font-size:1rem;" +
    "cursor:pointer;background:#dfff26;color:#06030f;box-shadow:0 4px 24px rgba(223,255,38,.22)}" +
    ".human-gate-btn:disabled{opacity:.4;cursor:not-allowed;box-shadow:none}";
  document.head.appendChild(style);
  document.documentElement.classList.add("human-locked");

  var gate = document.createElement("div");
  gate.id = "human-gate";
  gate.setAttribute("role", "dialog");
  gate.setAttribute("aria-modal", "true");
  gate.innerHTML =
    '<div class="human-gate-card">' +
    '<span class="human-gate-mark" aria-hidden="true">' +
    '<svg viewBox="0 0 16 16" width="28" height="28"><path d="M9.58 1.077a.75.75 0 0 1 .405.82L9.165 6h4.085a.75.75 0 0 1 .567 1.241l-6.5 7.5a.75.75 0 0 1-1.302-.638L6.835 10H2.75a.75.75 0 0 1-.567-1.241l6.5-7.5a.75.75 0 0 1 .897-.182" fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"/></svg>' +
    "</span>" +
    "<h1>Verify you are human</h1>" +
    '<p class="human-gate-copy">Confirm you are human to continue.</p>' +
    '<div class="human-gate-hp" aria-hidden="true">' +
    '<label>Company website<input type="text" id="human-gate-hp" name="company_url" tabindex="-1" autocomplete="off"></label>' +
    "</div>" +
    '<label class="human-gate-check">' +
    '<input type="checkbox" id="human-gate-cb">' +
    "<span>I am human</span>" +
    "</label>" +
    '<p class="human-gate-err" id="human-gate-err"></p>' +
    '<button type="button" class="human-gate-btn" id="human-gate-btn" disabled>Confirm</button>' +
    "</div>";

  function showErr(msg) {
    var el = document.getElementById("human-gate-err");
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle("is-on", !!msg);
  }

  function syncBtn() {
    var cb = document.getElementById("human-gate-cb");
    var btn = document.getElementById("human-gate-btn");
    if (!cb || !btn) return;
    btn.disabled = !(cb.checked && moved && Date.now() - openedAt >= MIN_MS);
  }

  function markMoved() {
    if (moved) return;
    moved = true;
    syncBtn();
  }

  function unlock() {
    try {
      localStorage.setItem(KEY, "1");
    } catch (e) {}
    try {
      gate.remove();
      style.remove();
      document.documentElement.classList.remove("human-locked");
    } catch (e) {}
  }

  function mount() {
    if (!document.body) return;
    document.body.appendChild(gate);
    var cb = document.getElementById("human-gate-cb");
    var btn = document.getElementById("human-gate-btn");
    if (!cb || !btn) return;

    ["pointermove", "touchstart", "keydown"].forEach(function (ev) {
      gate.addEventListener(ev, markMoved, { passive: true });
    });
    cb.addEventListener("change", syncBtn);
    setInterval(syncBtn, 400);

    btn.addEventListener("click", function () {
      showErr("");
      var hp = document.getElementById("human-gate-hp");
      if (hp && hp.value) {
        showErr("Verification failed. Please try again.");
        return;
      }
      if (!cb.checked) return;
      if (!moved) {
        showErr("Move your mouse or tap once, then confirm.");
        return;
      }
      if (Date.now() - openedAt < MIN_MS) {
        showErr("Please wait a moment, then confirm.");
        return;
      }
      unlock();
    });
  }

  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
