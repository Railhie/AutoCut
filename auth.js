// Vercel API function logic: sign in, create account, change password, and the admin tools. One endpoint, the body says what to do.
const A = require("../auth");

const reply = (status, body) => ({ statusCode: status, headers: { "content-type": "application/json", "cache-control": "no-store" }, body: JSON.stringify(body) });

const actions = {
  // public: what the sign-in screen needs
  async config(db) {
    const s = await A.getSettings(db);
    const users = await A.allUsers(db);
    return { openSignup: s.openSignup, firstAccountIsAdmin: !process.env.ADMIN_EMAIL && users.length === 0 };
  },

  async register(db, req) {
    const s = await A.getSettings(db), users = await A.allUsers(db);
    const first = !process.env.ADMIN_EMAIL && users.length === 0; // no ADMIN_EMAIL set: the very first account becomes the admin
    if (!s.openSignup && !first) throw new A.HttpError(403, "New accounts are closed. Ask the admin to create one for you.");
    const u = await A.newUser(db, { email: req.email, name: req.name, password: req.password, role: first ? "admin" : "user" });
    u.lastLogin = Date.now(); await A.saveUser(db, u);
    return { token: A.makeToken(u), user: A.publicUser(u) };
  },

  async login(db, req) {
    const email = A.cleanEmail(req.email), pw = typeof req.password === "string" ? req.password : "";
    let u = await A.getUser(db, email);
    const envAdmin = process.env.ADMIN_EMAIL && A.cleanEmail(process.env.ADMIN_EMAIL) === email && process.env.ADMIN_PASSWORD && A.sameText(pw, process.env.ADMIN_PASSWORD);
    if (envAdmin) { // the owner can always get in with the Vercel settings
      const h = await A.hashPassword(pw);
      u = Object.assign(u || { email, name: "Admin", created: Date.now() }, { role: "admin", disabled: false, salt: h.salt, hash: h.hash, fails: 0, lockUntil: 0 });
    } else {
      if (u && u.lockUntil > Date.now()) throw new A.HttpError(429, "Too many wrong tries. Wait a few minutes and try again.");
      const ok = await A.checkPassword(pw, u);
      if (!ok) {
        if (u) { u.fails = (u.fails || 0) + 1; if (u.fails >= A.MAX_FAILS) { u.lockUntil = Date.now() + A.LOCK_MS; u.fails = 0; } await A.saveUser(db, u); }
        throw new A.HttpError(401, "Wrong email or password.");
      }
      if (u.disabled) throw new A.HttpError(403, "This account is disabled. Ask the admin.");
      u.fails = 0; u.lockUntil = 0;
    }
    u.lastLogin = Date.now(); await A.saveUser(db, u);
    return { token: A.makeToken(u), user: A.publicUser(u) };
  },

  async me(db, req, event) {
    const u = await A.requireUser(event, db);
    return { user: A.publicUser(u) };
  },

  async changePassword(db, req, event) {
    const u = await A.requireUser(event, db);
    if (!(await A.checkPassword(String(req.current || ""), u))) throw new A.HttpError(401, "Your current password is wrong.");
    A.checkNewPassword(req.password);
    Object.assign(u, await A.hashPassword(req.password)); await A.saveUser(db, u);
    return { ok: true };
  },

  /* ---- admin only ---- */
  async adminList(db, req, event) {
    await A.requireUser(event, db, "admin");
    return { users: (await A.allUsers(db)).map(A.publicUser), settings: await A.getSettings(db) };
  },

  async adminCreate(db, req, event) {
    await A.requireUser(event, db, "admin");
    const u = await A.newUser(db, req);
    return { user: A.publicUser(u) };
  },

  async adminUpdate(db, req, event) {
    const me = await A.requireUser(event, db, "admin");
    const u = await A.getUser(db, A.cleanEmail(req.email));
    if (!u) throw new A.HttpError(404, "No such user.");
    const self = u.email === me.email;
    if (typeof req.role === "string") {
      if (self && req.role !== "admin") throw new A.HttpError(400, "You cannot remove your own admin rights.");
      u.role = req.role === "admin" ? "admin" : "user";
    }
    if (typeof req.disabled === "boolean") {
      if (self && req.disabled) throw new A.HttpError(400, "You cannot disable your own account.");
      u.disabled = req.disabled;
    }
    if (typeof req.name === "string" && req.name.trim()) u.name = req.name.trim().slice(0, 60);
    if (req.password) { A.checkNewPassword(req.password); Object.assign(u, await A.hashPassword(req.password)); u.fails = 0; u.lockUntil = 0; }
    const others = (await A.allUsers(db)).filter(x => x.email !== u.email && x.role === "admin" && !x.disabled);
    if (!others.length && !(u.role === "admin" && !u.disabled)) throw new A.HttpError(400, "There must always be one active admin.");
    await A.saveUser(db, u);
    return { user: A.publicUser(u) };
  },

  async adminDelete(db, req, event) {
    const me = await A.requireUser(event, db, "admin");
    const email = A.cleanEmail(req.email);
    if (email === me.email) throw new A.HttpError(400, "You cannot delete your own account.");
    if (!(await A.getUser(db, email))) throw new A.HttpError(404, "No such user.");
    await db.del("user/" + encodeURIComponent(email));
    // remove the person's saved projects too
    const idx = (await db.get("projidx/" + encodeURIComponent(email))) || [];
    for (const x of idx) await db.del("proj/" + encodeURIComponent(email) + "/" + x.id);
    await db.del("projidx/" + encodeURIComponent(email));
    return { ok: true };
  },

  async adminSettings(db, req, event) {
    await A.requireUser(event, db, "admin");
    const s = Object.assign(await A.getSettings(db), { openSignup: !!req.openSignup });
    await db.set("settings", s);
    return { settings: s };
  }
};
// actions that need no sign in
const PUBLIC = new Set(["config", "register", "login"]);

exports.handler = async event => {
  if (event.httpMethod !== "POST") return reply(405, { error: "POST only" });
  let req;
  try { req = JSON.parse(event.body || "{}"); } catch { return reply(400, { error: "Bad JSON" }); }
  const fn = typeof req.action === "string" && Object.prototype.hasOwnProperty.call(actions, req.action) ? actions[req.action] : null;
  if (!fn) return reply(400, { error: "Unknown action" });
  try {
    const db = await A.getDb(event);
    return reply(200, await fn(db, req, event));
  } catch (e) {
    if (e instanceof A.HttpError) return reply(e.status, { error: e.message });
    return reply(500, { error: "Server error" });
  }
};
