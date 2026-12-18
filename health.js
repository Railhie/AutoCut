// Setup check: open /api/health after deploying. It reports only yes/no answers, never any secret value.
const A = require("../auth");

exports.handler = async event => {
  if (event.httpMethod !== "GET") return { statusCode: 405, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "GET only" }) };
  const out = {
    sessionSecret: !!process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16,
    databaseVariables: !!((process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && (process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN)),
    databaseWorks: false,
    adminFromVariables: !!(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD),
    aiKeyOnServer: ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "XAI_API_KEY", "DEEPSEEK_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY", "MISTRAL_API_KEY"].some(k => !!process.env[k])
  };
  const todo = [];
  try {
    const db = await A.getDb();
    await db.set("health/check", { t: Date.now() });
    out.databaseWorks = !!(await db.get("health/check"));
    await db.del("health/check");
  } catch (e) { out.databaseError = String(e.message || e).slice(0, 160); }
  if (!out.sessionSecret) todo.push("Add SESSION_SECRET (16+ random characters) in Project Settings > Environment Variables, then redeploy.");
  if (!out.databaseVariables) todo.push("Connect Upstash Redis: Storage > Marketplace > Upstash Redis > connect to this project, then redeploy.");
  else if (!out.databaseWorks) todo.push("The database variables exist but the database did not answer. Check it in the Upstash dashboard, then redeploy.");
  out.ready = out.sessionSecret && out.databaseWorks;
  out.todo = todo;
  return { statusCode: 200, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(out, null, 2) };
};
