// ==UserScript==
// @name         Autocut AI helper
// @namespace    autocut
// @version      0.2
// @description  Autocut gives it a prompt and an AI website. It waits until you are logged in, then types the prompt and sends it.
// @match        https://chatgpt.com/*
// @match        https://chat.openai.com/*
// @match        https://gemini.google.com/*
// @match        https://labs.google/*
// @match        https://claude.ai/*
// @match        https://grok.com/*
// @match        https://copilot.microsoft.com/*
// @match        https://www.meta.ai/*
// @match        https://meta.ai/*
// @match        https://chat.deepseek.com/*
// @match        https://klingai.com/*
// @match        https://*.klingai.com/*
// @match        https://app.runwayml.com/*
// @match        https://hailuoai.video/*
// @match        https://higgsfield.ai/*
// @match        https://*.netlify.app/*
// @match        https://*.vercel.app/*
// @include      http://localhost:*/*
// @include      http://127.0.0.1:*/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_setClipboard
// ==/UserScript==
// Using Autocut on your own domain? Add a line like  // @match https://your-domain.com/*  above.
(function () {
  "use strict";
  const TTL = 15 * 60 * 1000;
  const SITES = [
    { k: "flow", n: "Google Flow", h: /(^|\.)labs\.google$/ },
    { k: "chatgpt", n: "ChatGPT", h: /(^|\.)(chatgpt\.com|chat\.openai\.com)$/ },
    { k: "gemini", n: "Gemini", h: /^gemini\.google\.com$/ },
    { k: "claude", n: "Claude", h: /(^|\.)claude\.ai$/ },
    { k: "grok", n: "Grok", h: /(^|\.)grok\.com$/ },
    { k: "copilot", n: "Copilot", h: /^copilot\.microsoft\.com$/ },
    { k: "meta", n: "Meta AI", h: /(^|\.)meta\.ai$/ },
    { k: "deepseek", n: "DeepSeek", h: /^chat\.deepseek\.com$/ },
    { k: "kling", n: "Kling", h: /(^|\.)klingai\.com$/ },
    { k: "runway", n: "Runway", h: /(^|\.)runwayml\.com$/ },
    { k: "hailuo", n: "Hailuo", h: /(^|\.)hailuoai\.video$/ },
    { k: "higgsfield", n: "Higgsfield", h: /(^|\.)higgsfield\.ai$/ }
  ];
  const here = SITES.find(s => s.h.test(location.hostname));
  const json = (k, d) => { try { return JSON.parse(GM_getValue(k, d)); } catch (e) { return JSON.parse(d); } };

  /* ---- on the Autocut page: tell it which sites you are logged in to ---- */
  if (!here) {
    window.addEventListener("message", e => {
      if (e.source !== window || e.origin !== location.origin || !e.data || e.data.type !== "autocut-ping") return;
      if (!document.querySelector('meta[name="autocut-app"]')) return; // only the real Autocut page gets an answer
      window.postMessage({ type: "autocut-helper", v: 2, logins: json("logins", "{}") }, location.origin);
    });
    return;
  }

  /* ---- on an AI website ---- */
  const JOBKEY = "job:" + here.k;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const vis = e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const all = sel => Array.from(document.querySelectorAll(sel)).filter(vis);
  const txt = e => ((e.getAttribute("aria-label") || "") + "\n" + (e.innerText || "")).toLowerCase();
  const lines = e => txt(e).split("\n").map(l => l.trim());
  const find = (fn, sel) => all(sel || "button,[role=button],[role=tab],[role=option],[role=menuitem],li,a")
    .filter(e => fn(txt(e), lines(e))).sort((a, b) => txt(a).length - txt(b).length)[0];
  const press = e => ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(t => e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
  const key = (e, k) => ["keydown", "keypress", "keyup"].forEach(t => e.dispatchEvent(new KeyboardEvent(t, { key: k, code: k, keyCode: k === "Enter" ? 13 : 27, which: k === "Enter" ? 13 : 27, bubbles: true, cancelable: true })));
  const box = () => all("textarea,[contenteditable=true],[role=textbox]").find(e => e.getBoundingClientRect().width > 200);
  const val = b => (b.value !== undefined ? b.value : b.textContent) || "";

  // Login check. true = logged in, false = needs login, null = page still loading.
  const LOGIN_BTN = /^(log ?in|sign ?in|sign up|log in or sign up|sign in with google|continue with google|login \/ sign up)$/i;
  function loggedOut() {
    if (/(^|\/)(login|log-in|signin|sign-in|auth)(\/|$)/i.test(location.pathname)) return true;
    return all("a,button,[role=button]").some(e => LOGIN_BTN.test((e.innerText || e.getAttribute("aria-label") || "").trim()));
  }
  const ready = () => !!box() || (here.k === "flow" && !!find(t => t.includes("new project")));
  function state() {
    if (loggedOut()) return false;
    return ready() ? true : null;
  }
  const setLogin = ok => {
    const l = json("logins", "{}"); l[here.k] = { ok, t: Date.now() };
    GM_setValue("logins", JSON.stringify(l));
  };
  function watch() { // keep the login status fresh while this tab is open
    let last;
    const t = () => { const s = state(); if (s !== null && s !== last) { last = s; setLogin(s); } };
    setInterval(t, 3000); t();
  }

  // read a job from the address (#autocut=...)
  const m = location.hash.match(/autocut=([^&]+)/);
  if (m) {
    try {
      const job = JSON.parse(decodeURIComponent(escape(atob(m[1].replace(/-/g, "+").replace(/_/g, "/")))));
      if (job.site === here.k && typeof job.p === "string") {
        job.t = Date.now(); job.sent = false;
        GM_setValue(JOBKEY, JSON.stringify(job));
      }
      history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {}
  }
  let job = json(JOBKEY, "null");
  if (job && (job.sent || Date.now() - job.t > TTL)) { GM_deleteValue(JOBKEY); job = null; }

  let stop = false, badge, msg;
  function ui() {
    badge = document.createElement("div");
    badge.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#121622;color:#eceff7;border:1px solid #7a8cff;border-radius:12px;padding:10px 14px;font:13px/1.4 system-ui,sans-serif;max-width:320px;box-shadow:0 8px 30px rgba(0,0,0,.5)";
    msg = document.createElement("div");
    const x = document.createElement("button");
    x.textContent = "Cancel"; x.style.cssText = "margin-top:8px;background:#1a1f2e;color:#eceff7;border:1px solid #252c3e;border-radius:8px;padding:4px 10px;cursor:pointer";
    x.onclick = () => { stop = true; GM_deleteValue(JOBKEY); say("Cancelled."); };
    badge.append(msg, x); document.documentElement.appendChild(badge);
  }
  const say = t => { if (msg) msg.textContent = "Autocut helper: " + t; };
  const fail = what => {
    GM_deleteValue(JOBKEY); try { GM_setClipboard(job.p); } catch (e) {}
    say("could not " + what + ". Your prompt is copied, so paste it into " + here.n + " yourself.");
  };

  async function flowImageMode() {
    say("choosing Image mode...");
    const isImg = (t, l) => l.includes("image");
    let tab = find(isImg, "[role=tab],button,[role=button]");
    if (!tab) {
      const chip = find(t => /nano banana|veo|16:9|9:16|\bx[1-4]\b/.test(t), "button,[role=button]");
      if (chip) { press(chip); await sleep(600); tab = find(isImg, "[role=tab],button,[role=button]"); }
    }
    if (!tab) { say("Image mode button not found, trying with the current mode..."); return; }
    press(tab); await sleep(500);
    const ratio = find(t => /(^|\n)\s*(16:9|9:16|1:1|4:3|3:4)\s*($|\n)/.test(t), "button,[role=button],[role=combobox]");
    if (ratio && job.ar && !txt(ratio).includes(job.ar)) {
      press(ratio); await sleep(500);
      const opt = find((t, l) => l.includes(job.ar), "[role=option],[role=menuitem],li,button");
      if (opt) press(opt);
      await sleep(400);
    }
    key(document.body, "Escape"); await sleep(300);
  }

  async function run() {
    ui();
    // 1. you have to be logged in first
    const end = Date.now() + TTL;
    let clicks = 0, lastClick = 0, s;
    await sleep(1500);
    while (!stop && Date.now() < end) {
      s = state();
      if (s === true && here.k === "flow" && !box()) {
        const nb = find(t => t.includes("new project"));
        if (nb && clicks < 2 && Date.now() - lastClick > 20000) { say("starting a new project..."); press(nb); clicks++; lastClick = Date.now(); }
        await sleep(700); continue;
      }
      if (s === true && box()) break;
      say(s === false ? "please log in to " + here.n + " in this tab. Your prompt is sent the moment you are logged in." : "waiting for " + here.n + " to load...");
      await sleep(1000);
    }
    if (stop) return;
    if (!box()) return fail("find the prompt box in time (are you logged in?)");
    setLogin(true);

    // 2. site specific set up
    if (here.k === "flow") await flowImageMode();

    // 3. type and send
    const b = box(); if (!b) return fail("find the prompt box");
    b.focus();
    if (b.tagName === "TEXTAREA" || b.tagName === "INPUT") {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(b), "value").set.call(b, job.p);
      b.dispatchEvent(new Event("input", { bubbles: true }));
    } else { document.execCommand("selectAll"); document.execCommand("insertText", false, job.p); }
    await sleep(700);
    if (!val(b).trim()) return fail("type the prompt");

    say("sending the prompt...");
    job.sent = true; GM_setValue(JOBKEY, JSON.stringify(job));
    key(b, "Enter"); await sleep(1500);
    if (val(box() || b).trim()) {
      const go = find(t => /generate|send|create|submit|arrow_forward|arrow_upward/.test(t), "[data-testid=send-button],button,[role=button]");
      if (go) { press(go); await sleep(800); }
    }
    GM_deleteValue(JOBKEY);
    say(val(box() || b).trim() ? "the prompt is typed but " + here.n + " did not send it. Press Enter or the send button yourself." : "sent. Come back to Autocut when it is ready.");
  }
  const start = () => { watch(); if (job) run().catch(() => fail("finish")); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
