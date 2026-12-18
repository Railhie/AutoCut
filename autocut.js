// Vercel API function logic: sends the editor's prompt to ANY AI provider and returns the JSON it answers with.
//
// Key sources, in this order:
//   1. the key the user typed into the page (sent per request, never stored here)
//   2. an environment variable on Vercel (Project Settings > Environment Variables):
//      ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY, XAI_API_KEY, DEEPSEEK_API_KEY,
//      GROQ_API_KEY, OPENROUTER_API_KEY, MISTRAL_API_KEY
// Optional: AUTOCUT_PROVIDER (default provider when the page says "auto") and AUTOCUT_MODEL (default model).
// Only the providers listed below can be called, so the function cannot be pointed at other servers.

const A = require("../auth");

const PROVIDERS = {
  anthropic:  { kind: "anthropic", url: "https://api.anthropic.com/v1/messages", model: "claude-haiku-5-5", env: "ANTHROPIC_API_KEY" },
  openai:     { kind: "openai", url: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", env: "OPENAI_API_KEY", newTokens: true },
  gemini:     { kind: "gemini", url: "https://generativelanguage.googleapis.com/v1beta/models/", model: "gemini-2.5-flash", env: "GEMINI_API_KEY" },
  xai:        { kind: "openai", url: "https://api.x.ai/v1/chat/completions", model: "grok-3-mini", env: "XAI_API_KEY" },
  deepseek:   { kind: "openai", url: "https://api.deepseek.com/chat/completions", model: "deepseek-chat", env: "DEEPSEEK_API_KEY" },
  groq:       { kind: "openai", url: "https://api.groq.com/openai/v1/chat/completions", model: "llama-3.3-70b-versatile", env: "GROQ_API_KEY" },
  openrouter: { kind: "openai", url: "https://openrouter.ai/api/v1/chat/completions", model: "openrouter/auto", env: "OPENROUTER_API_KEY" },
  mistral:    { kind: "openai", url: "https://api.mistral.ai/v1/chat/completions", model: "mistral-small-latest", env: "MISTRAL_API_KEY" }
};

const reply = (status, body) => ({
  statusCode: status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body)
});

function build(name, p, key, model, prompt) {
  if (p.kind === "anthropic") {
    return { url: p.url, headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: { model, max_tokens: 6000, messages: [{ role: "user", content: prompt }] } };
  }
  if (p.kind === "gemini") {
    return { url: p.url + encodeURIComponent(model) + ":generateContent", headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { maxOutputTokens: 6000, responseMimeType: "application/json" } } };
  }
  const body = { model, messages: [{ role: "user", content: prompt }] };
  body[p.newTokens ? "max_completion_tokens" : "max_tokens"] = 6000;
  return { url: p.url, headers: { "content-type": "application/json", authorization: "Bearer " + key }, body };
}

function textOf(kind, data) {
  if (kind === "anthropic") return (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  if (kind === "gemini") return ((((data.candidates || [])[0] || {}).content || {}).parts || []).map(x => x.text || "").join("");
  return (((data.choices || [])[0] || {}).message || {}).content || "";
}

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return reply(405, { error: "POST only" });

  // only signed-in people may use the AI (it spends the site owner's key)
  try { await A.requireUser(event, await A.getDb(event)); }
  catch (e) { return reply(e.status || 500, { error: e.message || "Sign in required" }); }

  let req;
  try { req = JSON.parse(event.body || "{}"); }
  catch { return reply(400, { error: "Bad JSON" }); }
  const prompt = req.prompt;
  if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 30000) return reply(400, { error: "Bad prompt" });

  // pick the provider
  let name = String(req.provider || "auto").toLowerCase();
  if (name === "auto") {
    name = process.env.AUTOCUT_PROVIDER && PROVIDERS[process.env.AUTOCUT_PROVIDER] ? process.env.AUTOCUT_PROVIDER
      : Object.keys(PROVIDERS).find(k => process.env[PROVIDERS[k].env]) || "anthropic";
  }
  const p = PROVIDERS[name];
  if (!p) return reply(400, { error: "Unknown AI provider: " + name });

  const key = (typeof req.apiKey === "string" && req.apiKey.trim()) || process.env[p.env];
  if (!key) return reply(400, { error: "No API key for " + name + ". Paste one in AI settings, or set " + p.env + " on Vercel." });

  let model = (typeof req.model === "string" && req.model.trim()) || process.env.AUTOCUT_MODEL || p.model;
  if (!/^[\w.:\/-]{1,100}$/.test(model)) return reply(400, { error: "Bad model name" });

  const call = build(name, p, key, model, prompt);
  try {
    const r = await fetch(call.url, { method: "POST", headers: call.headers, body: JSON.stringify(call.body) });
    if (!r.ok) {
      let detail = "";
      try { const j = await r.json(); detail = (j.error && (j.error.message || j.error)) || j.message || ""; } catch {}
      const why = r.status === 401 || r.status === 403 ? "The key was rejected" : r.status === 404 ? "Model not found, check the model name" : r.status === 429 ? "Rate limit or no credit left" : "Upstream error " + r.status;
      return reply(502, { error: name + ": " + why + (detail ? " (" + String(detail).slice(0, 160) + ")" : "") });
    }
    const text = textOf(p.kind, await r.json());
    const a = text.indexOf("{"), b = text.lastIndexOf("}");
    if (a < 0 || b <= a) return reply(502, { error: name + " did not answer with JSON" });
    return reply(200, { plan: JSON.parse(text.slice(a, b + 1)), provider: name, model });
  } catch (e) {
    return reply(502, { error: "Could not reach " + name });
  }
};
