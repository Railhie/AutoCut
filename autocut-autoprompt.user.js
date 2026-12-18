// ==UserScript==
// @name         Autocut AutoPrompt
// @namespace    autocut
// @version      1.0.0
// @description  Receives the prompt queue from Autocut Studio Editing and fills (optionally submits) it into AI sites.
// @match        file:///*studio-editing*.html
// @match        https://*.netlify.app/studio.html
// @match        https://*.vercel.app/studio.html
// @include      http://localhost:*/*
// @include      http://127.0.0.1:*/*
// @match        https://labs.google/*
// @match        https://higgsfield.ai/*
// @match        https://*.higgsfield.ai/*
// @match        https://gemini.google.com/*
// @match        https://aistudio.google.com/*
// @match        https://chatgpt.com/*
// @match        https://claude.ai/*
// @match        https://www.midjourney.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// ==/UserScript==
/*
  Hosted on your own domain? Add a line like  // @match https://your-domain.com/studio.html  above.
  Add ANY other site: Tampermonkey -> Settings tab of this script -> "User matches" -> Add,
  or Violentmonkey -> script Settings -> "Custom match". Example: https://your-ai-site.com/*
  The script only runs on the sites listed above, never on every page you visit.
*/
(function () {
  "use strict";

  /* ---------- storage ---------- */
  const store = {
    get: (k, d) => { try { const v = GM_getValue(k); return v === undefined ? d : v; } catch { return d; } },
    set: (k, v) => { try { GM_setValue(k, v); } catch (e) { console.warn("[AutoPrompt] storage failed", e); } }
  };
  const host = location.hostname;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- 1) Studio page: receive the queue ---------- */
  const isStudio = () => document.documentElement.dataset.autocutStudio === "1";
  function listenForStudio() {
    window.addEventListener("message", (ev) => {
      const d = ev.data;
      if (ev.source !== window || !d || d.source !== "autocut-studio" || d.type !== "queue" || !Array.isArray(d.items)) return;
      const items = d.items.filter((i) => i && typeof i.text === "string" && i.text.trim()).map((i, n) => ({
        id: String(i.id || n), label: String(i.label || "Prompt " + (n + 1)), kind: ["chat", "image", "video"].includes(i.kind) ? i.kind : "image", site: String(i.site || ""), text: i.text, done: false
      }));
      store.set("queue", JSON.stringify(items));
      store.set("pos", 0);
      window.postMessage({ source: "autocut-autoprompt", type: "ack", count: items.length }, "*");
    });
    window.postMessage({ source: "autocut-autoprompt", type: "ready" }, "*");
  }

  /* ---------- 2) DOM helpers ---------- */
  function deepAll(selector, root) {
    root = root || document;
    let out = [...root.querySelectorAll(selector)];
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) out = out.concat(deepAll(selector, el.shadowRoot)); });
    return out;
  }
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 20 && r.height > 14 && s.visibility !== "hidden" && s.display !== "none"; };
  const inPanel = (el) => !!(el.closest && el.closest("#autocut-autoprompt-host"));
  function cssPath(el) {
    if (el.id) return "#" + CSS.escape(el.id);
    for (const a of ["data-testid", "aria-label", "placeholder", "name"]) {
      const v = el.getAttribute(a);
      if (v) { const sel = el.tagName.toLowerCase() + "[" + a + '="' + v.replace(/"/g, '\\"') + '"]'; if (document.querySelectorAll(sel).length === 1) return sel; }
    }
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body && parts.length < 6) {
      let i = 1, s = el; while ((s = s.previousElementSibling)) if (s.tagName === el.tagName) i++;
      parts.unshift(el.tagName.toLowerCase() + ":nth-of-type(" + i + ")"); el = el.parentElement;
    }
    return "body > " + parts.join(" > ");
  }
  const saved = () => store.get("sel:" + host, {});

  function findBox() {
    const s = saved().box;
    if (s) { try { const el = deepAll(s)[0]; if (el) return el; } catch {} }
    const cands = deepAll('textarea, input[type="text"], input:not([type]), [contenteditable=""], [contenteditable="true"], [role="textbox"]')
      .filter((el) => !inPanel(el) && visible(el) && el.type !== "password" && !el.readOnly && !el.disabled);
    let best = null, bestScore = -1;
    for (const el of cands) {
      const r = el.getBoundingClientRect();
      let score = Math.min(r.width * r.height, 200000) / 1000;
      const hint = ((el.getAttribute("placeholder") || "") + " " + (el.getAttribute("aria-label") || "") + " " + (el.getAttribute("data-placeholder") || "")).toLowerCase();
      if (/prompt|describe|ask|message|create|imagine|generate|what do you want|write/.test(hint)) score += 120;
      if (el === document.activeElement) score += 40;
      if (el.tagName === "TEXTAREA") score += 15;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    return best;
  }

  function setText(el, text) {
    el.focus();
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return el.value === text;
    }
    const probe = text.slice(0, 24).replace(/\s+/g, " ");
    const has = () => (el.textContent || "").replace(/\s+/g, " ").includes(probe);
    try {
      const sel = window.getSelection(); const range = document.createRange();
      range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
      if (document.execCommand && document.execCommand("insertText", false, text) && has()) return true;
    } catch {}
    try {
      const dt = new DataTransfer(); dt.setData("text/plain", text);
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
      if (has()) return true;
    } catch {}
    el.textContent = text;
    el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    return has();
  }

  function findSubmit(box) {
    const s = saved().submit;
    if (s) { try { const el = deepAll(s)[0]; if (el) return el; } catch {} }
    let scope = box, tries = 0;
    while (scope.parentElement && tries++ < 6) { scope = scope.parentElement; if (scope.querySelectorAll("button").length) break; }
    const btns = deepAll('button, [role="button"], input[type="submit"]', scope).filter((b) => !inPanel(b) && visible(b));
    const score = (b) => {
      const t = ((b.getAttribute("aria-label") || "") + " " + (b.getAttribute("title") || "") + " " + (b.getAttribute("data-testid") || "") + " " + (b.textContent || "")).toLowerCase();
      return /(generate|create|send|submit|run|imagine)/.test(t) ? 2 : (b.type === "submit" ? 1 : 0);
    };
    btns.sort((a, b) => score(b) - score(a));
    return btns[0] && score(btns[0]) > 0 ? btns[0] : null;
  }
  const isEnabled = (b) => !b.disabled && b.getAttribute("aria-disabled") !== "true";
  function pressEnter(el) {
    ["keydown", "keypress", "keyup"].forEach((t) => el.dispatchEvent(new KeyboardEvent(t, { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true })));
  }

  /* ---------- 3) queue + panel ---------- */
  const HOST_KINDS = { "gemini.google.com": ["chat"], "aistudio.google.com": ["chat"], "claude.ai": ["chat"], "chatgpt.com": ["chat", "image"], "labs.google": ["image", "video"], "higgsfield.ai": ["image", "video"], "www.midjourney.com": ["image"] };
  let queue = [], pos = 0, running = false, stopFlag = false;
  const loadQueue = () => { try { queue = JSON.parse(store.get("queue", "[]")); } catch { queue = []; } pos = store.get("pos", 0); };
  const saveQueue = () => { store.set("queue", JSON.stringify(queue)); store.set("pos", pos); };
  const kinds = () => store.get("kinds", HOST_KINDS[host] || ["chat", "image", "video"]);
  const shown = () => queue.map((q, i) => ({ q, i })).filter(({ q }) => kinds().includes(q.kind));

  function buildPanel() {
    const hostEl = document.createElement("div");
    hostEl.id = "autocut-autoprompt-host";
    hostEl.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;";
    const root = hostEl.attachShadow({ mode: "open" });
    root.innerHTML = `
<style>
  *{box-sizing:border-box;font-family:system-ui,Segoe UI,Arial,sans-serif}
  .box{width:330px;max-height:78vh;display:flex;flex-direction:column;background:#14171f;color:#e8ecf4;border:1px solid #3a4256;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.5);font-size:12px}
  .head{display:flex;align-items:center;justify-content:space-between;padding:8px 10px;border-bottom:1px solid #2a3040;cursor:move;font-weight:600}
  .head button{all:unset;cursor:pointer;padding:2px 8px}
  .body{padding:8px 10px;overflow:auto}
  .row{display:flex;align-items:center;gap:6px;padding:4px 4px;border-radius:6px;cursor:pointer}
  .row.cur{background:#243049}.row.done{opacity:.5}
  .badge{font-size:10px;padding:0 6px;border-radius:999px;background:#2d3a57}
  .badge.video{background:#6a3b2e}.badge.chat{background:#2d5a46}
  .btns{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
  button.b{background:#2b3550;color:#e8ecf4;border:1px solid #3d4a6b;border-radius:8px;padding:5px 9px;cursor:pointer;font-size:12px}
  button.b.go{background:#2f6b4f;border-color:#3f8e69}button.b.stop{background:#7a3030;border-color:#a54444}
  label{display:inline-flex;align-items:center;gap:4px;margin-right:10px}
  input[type=number]{width:52px;background:#0e1118;color:#e8ecf4;border:1px solid #3a4256;border-radius:6px;padding:2px 4px}
  .status{margin-top:6px;color:#9fb0d0;min-height:16px}
  .hint{color:#8793ad;margin:4px 0}
</style>
<div class="box">
  <div class="head" id="drag"><span>Autocut AutoPrompt</span><button id="min" title="Collapse">–</button></div>
  <div class="body" id="body">
    <div id="list"></div>
    <div class="btns">
      <button class="b go" id="fill">Fill current</button>
      <button class="b go" id="next">Fill next</button>
      <button class="b go" id="run">Run all</button>
      <button class="b stop" id="stop">Stop</button>
    </div>
    <div><label><input type="checkbox" id="auto"> Auto-submit</label><label>Delay <input type="number" id="delay" min="1" max="600"> s</label></div>
    <div><label><input type="checkbox" id="k-chat"> chat</label><label><input type="checkbox" id="k-image"> image</label><label><input type="checkbox" id="k-video"> video</label></div>
    <div class="btns">
      <button class="b" id="pickbox">Pick prompt box</button>
      <button class="b" id="picksub">Pick generate button</button>
      <button class="b" id="import">Import clipboard</button>
      <button class="b" id="clear">Clear</button>
    </div>
    <div class="hint">Auto-submit is OFF by default. Image/video buttons can spend credits.</div>
    <div class="status" id="status"></div>
  </div>
</div>`;
    document.documentElement.appendChild(hostEl);
    const $ = (id) => root.getElementById(id);
    const setStatus = (t) => { $("status").textContent = t; };

    function render() {
      const list = $("list"); list.innerHTML = "";
      const rows = shown();
      if (!rows.length) { list.innerHTML = '<div class="hint">No prompts for this site. In Autocut Studio click "Send to AutoPrompt" (or copy the queue JSON and use Import clipboard).</div>'; return; }
      rows.forEach(({ q, i }, n) => {
        const r = document.createElement("div"); r.className = "row" + (i === pos ? " cur" : "") + (q.done ? " done" : "");
        r.innerHTML = '<span>' + (q.done ? "✓" : (n + 1) + ".") + '</span><span class="badge ' + q.kind + '">' + q.kind + '</span><span></span>';
        r.lastChild.textContent = q.label;
        r.addEventListener("click", () => { pos = i; saveQueue(); render(); });
        list.appendChild(r);
      });
      $("auto").checked = !!store.get("autosubmit", false);
      $("delay").value = store.get("delay", 15);
      ["chat", "image", "video"].forEach((k) => ($("k-" + k).checked = kinds().includes(k)));
    }

    async function doFill(item) {
      const box = findBox();
      if (!box) { setStatus("Prompt box not found. Use \"Pick prompt box\" and click it."); return false; }
      const ok = setText(box, item.text);
      setStatus(ok ? "Filled: " + item.label : "Could not write into the box. Try \"Pick prompt box\".");
      return ok;
    }
    async function doSubmit(box) {
      let btn = findSubmit(box), waited = 0;
      while (btn && !isEnabled(btn) && waited < 10000) { await sleep(500); waited += 500; }
      if (btn && isEnabled(btn)) { btn.click(); return true; }
      pressEnter(box); return true;
    }
    function current() { const rows = shown(); const hit = rows.find(({ i }) => i === pos); return (hit || rows[0] || {}).q; }
    function advance() {
      const rows = shown(); const idx = rows.findIndex(({ i }) => i === pos);
      const nxt = rows.slice(idx + 1).find(({ q }) => !q.done) || rows.find(({ q }) => !q.done);
      if (nxt) pos = nxt.i; saveQueue(); render();
    }

    $("fill").onclick = async () => { const q = current(); if (!q) return setStatus("Queue is empty."); await doFill(q); };
    $("next").onclick = async () => {
      const q = current(); if (!q) return setStatus("Queue is empty.");
      if (await doFill(q)) {
        if (store.get("autosubmit", false)) await doSubmit(findBox());
        q.done = true; advance();
      }
    };
    $("run").onclick = async () => {
      if (running) return;
      const todo = shown().filter(({ q }) => !q.done);
      if (!todo.length) return setStatus("Nothing left to run.");
      const auto = store.get("autosubmit", false);
      if (!auto) { setStatus("Run all needs Auto-submit. Tick it, or use \"Fill next\" for one prompt at a time."); return; }
      const costly = todo.some(({ q }) => q.kind !== "chat");
      if (!confirm("Auto-submit " + todo.length + " prompt(s) on " + host + "?" + (costly ? "\n\nImage/video generation can spend credits (for example Google Flow uses 10 credits per 10 seconds of video)." : ""))) return;
      running = true; stopFlag = false;
      for (const { q, i } of todo) {
        if (stopFlag) break;
        pos = i; render();
        if (!(await doFill(q))) break;
        await sleep(600);
        await doSubmit(findBox());
        q.done = true; saveQueue(); render();
        const delay = Math.max(1, Number($("delay").value) || 15);
        for (let s = delay; s > 0 && !stopFlag; s--) { setStatus("Submitted \"" + q.label + "\". Next in " + s + "s (Stop to cancel)"); await sleep(1000); }
      }
      running = false; setStatus(stopFlag ? "Stopped." : "Run finished."); render();
    };
    $("stop").onclick = () => { stopFlag = true; };
    $("auto").onchange = (e) => store.set("autosubmit", e.target.checked);
    $("delay").onchange = (e) => store.set("delay", Math.max(1, Number(e.target.value) || 15));
    ["chat", "image", "video"].forEach((k) => ($("k-" + k).onchange = () => { store.set("kinds", ["chat", "image", "video"].filter((x) => $("k-" + x).checked)); render(); }));
    $("clear").onclick = () => { queue = []; pos = 0; saveQueue(); render(); setStatus("Queue cleared."); };
    $("import").onclick = async () => {
      try {
        const data = JSON.parse(await navigator.clipboard.readText());
        if (!data || !Array.isArray(data.items)) throw new Error("not a queue");
        queue = data.items.filter((i) => i && i.text).map((i, n) => ({ id: String(i.id || n), label: String(i.label || "Prompt " + (n + 1)), kind: ["chat", "image", "video"].includes(i.kind) ? i.kind : "image", site: String(i.site || ""), text: String(i.text), done: false }));
        pos = 0; saveQueue(); render(); setStatus("Imported " + queue.length + " prompts.");
      } catch { setStatus("Clipboard does not hold an Autocut queue. In Studio use \"Copy queue JSON\"."); }
    };
    function pick(which) {
      setStatus(which === "box" ? "Click the prompt box now (Esc to cancel)..." : "Click the generate/send button now (Esc to cancel)...");
      const onClick = (ev) => {
        if (ev.composedPath().includes(hostEl)) return;
        ev.preventDefault(); ev.stopPropagation();
        let el = ev.target;
        if (which === "submit") el = el.closest("button,[role=button],input[type=submit]") || el;
        else el = el.closest("textarea,input,[contenteditable],[role=textbox]") || el;
        const s = saved(); s[which] = cssPath(el); store.set("sel:" + host, s);
        cleanup(); setStatus("Saved " + (which === "box" ? "prompt box" : "generate button") + " for " + host + ".");
      };
      const onKey = (ev) => { if (ev.key === "Escape") { cleanup(); setStatus("Cancelled."); } };
      const cleanup = () => { document.removeEventListener("click", onClick, true); document.removeEventListener("keydown", onKey, true); };
      document.addEventListener("click", onClick, true); document.addEventListener("keydown", onKey, true);
    }
    $("pickbox").onclick = () => pick("box");
    $("picksub").onclick = () => pick("submit");
    $("min").onclick = () => { const b = $("body"); b.style.display = b.style.display === "none" ? "" : "none"; };
    // drag
    (function () {
      const head = $("drag"); let sx, sy, ox, oy, on = false;
      head.addEventListener("mousedown", (e) => { if (e.target.id === "min") return; on = true; sx = e.clientX; sy = e.clientY; const r = hostEl.getBoundingClientRect(); ox = r.left; oy = r.top; e.preventDefault(); });
      window.addEventListener("mousemove", (e) => { if (!on) return; hostEl.style.left = ox + e.clientX - sx + "px"; hostEl.style.top = oy + e.clientY - sy + "px"; hostEl.style.right = "auto"; hostEl.style.bottom = "auto"; });
      window.addEventListener("mouseup", () => (on = false));
    })();
    render();
    window.__autocutAutoPrompt = { render, fill: () => $("fill").click(), next: () => $("next").click(), setStatus };
  }

  /* ---------- boot ---------- */
  function boot() {
    if (isStudio()) { listenForStudio(); return; }
    if (document.getElementById("autocut-autoprompt-host")) return;
    loadQueue(); buildPanel();
    try { GM_registerMenuCommand("Autocut AutoPrompt: reload queue", () => { loadQueue(); window.__autocutAutoPrompt && window.__autocutAutoPrompt.render(); }); } catch {}
  }
  // Studio sets its flag a moment after load; wait briefly before deciding.
  setTimeout(boot, 400);
})();
