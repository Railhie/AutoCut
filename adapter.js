// Lets the existing handler(event) functions run as Vercel API functions.
module.exports = handler => async (req, res) => {
  let body = req.body;
  if (Buffer.isBuffer(body)) body = body.toString("utf8");
  else if (body && typeof body === "object") body = JSON.stringify(body);
  else if (typeof body !== "string") body = "";
  let out;
  try { out = await handler({ httpMethod: req.method, body, headers: req.headers || {} }); }
  catch (e) { out = { statusCode: 500, headers: { "content-type": "application/json" }, body: JSON.stringify({ error: "Server error" }) }; }
  res.statusCode = out.statusCode || 200;
  for (const [k, v] of Object.entries(out.headers || {})) res.setHeader(k, v);
  res.end(out.body || "");
};
