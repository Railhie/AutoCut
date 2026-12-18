// Vercel API function logic: saved projects for the signed-in user. Every project belongs to one account and is stored in the Redis database.
// A project holds text and settings only (niche, prompts, dialogue, timeline edits). Video files stay in the browser.
const crypto = require("crypto");
const A = require("../auth");

const MAX_PROJECTS = 50, MAX_BYTES = 200000;
const idxKey = e => "projidx/" + encodeURIComponent(e);
const pKey = (e, id) => "proj/" + encodeURIComponent(e) + "/" + id;
const okId = id => typeof id === "string" && /^[a-f0-9]{6,24}$/.test(id);
const cleanName = n => String(n || "").replace(/\s+/g, " ").trim().slice(0, 80) || "Untitled project";
const reply = (status, body) => ({ statusCode: status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) });
const index = async (db, email) => (await db.get(idxKey(email))) || [];

const actions = {
  async list(db, req, u) {
    return { projects: (await index(db, u.email)).sort((a, b) => b.updated - a.updated) };
  },

  async load(db, req, u) {
    if (!okId(req.id)) throw new A.HttpError(400, "Bad project id.");
    const p = await db.get(pKey(u.email, req.id));
    if (!p) throw new A.HttpError(404, "That project was not found.");
    return { project: p };
  },

  async save(db, req, u) {
    if (!req.data || typeof req.data !== "object" || Array.isArray(req.data)) throw new A.HttpError(400, "Nothing to save.");
    if (JSON.stringify(req.data).length > MAX_BYTES) throw new A.HttpError(413, "This project is too big to save.");
    const idx = await index(db, u.email);
    let entry = okId(req.id) ? idx.find(x => x.id === req.id) : null;
    if (!entry) {
      if (idx.length >= MAX_PROJECTS) throw new A.HttpError(400, "You have " + MAX_PROJECTS + " projects. Delete one first.");
      entry = { id: crypto.randomBytes(9).toString("hex") };
      idx.push(entry);
    }
    entry.name = cleanName(req.name); entry.updated = Date.now();
    await db.set(pKey(u.email, entry.id), { id: entry.id, name: entry.name, updated: entry.updated, data: req.data });
    await db.set(idxKey(u.email), idx);
    return { id: entry.id, name: entry.name, updated: entry.updated };
  },

  async rename(db, req, u) {
    const idx = await index(db, u.email), entry = okId(req.id) && idx.find(x => x.id === req.id);
    if (!entry) throw new A.HttpError(404, "That project was not found.");
    const p = await db.get(pKey(u.email, entry.id));
    entry.name = cleanName(req.name);
    if (p) { p.name = entry.name; await db.set(pKey(u.email, entry.id), p); }
    await db.set(idxKey(u.email), idx);
    return { id: entry.id, name: entry.name };
  },

  async remove(db, req, u) {
    const idx = await index(db, u.email);
    if (!okId(req.id) || !idx.some(x => x.id === req.id)) throw new A.HttpError(404, "That project was not found.");
    await db.del(pKey(u.email, req.id));
    await db.set(idxKey(u.email), idx.filter(x => x.id !== req.id));
    return { ok: true };
  }
};

exports.handler = async event => {
  if (event.httpMethod !== "POST") return reply(405, { error: "POST only" });
  let req;
  try { req = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "Bad JSON" }); }
  const fn = typeof req.action === "string" && Object.prototype.hasOwnProperty.call(actions, req.action) ? actions[req.action] : null;
  if (!fn) return reply(400, { error: "Unknown action" });
  try {
    const db = await A.getDb(event);
    const u = await A.requireUser(event, db);
    return reply(200, await fn(db, req, u));
  } catch (e) {
    if (e instanceof A.HttpError) return reply(e.status, { error: e.message });
    return reply(500, { error: "Server error" });
  }
};
