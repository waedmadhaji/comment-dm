const store = { rules: [{ id: 2, source: "dm", keyword: "beat", dm_text: "dm reply", created_at: new Date(Date.now() - 1000).toISOString() }, { id: 1, keyword: "LINK", post_url: "https://www.instagram.com/p/ABC/", dm_text: "here", button_url: "https://x.test/f", button_label: "Get", public_reply: "check DMs", created_at: new Date(Date.now() - 1000).toISOString() }], log: new Map(), settings: new Map([["cron_secret", { value: "s" }], ["ig_user_id", { value: "999" }]]) };
const sent = [], messages = [];
const now = new Date().toISOString();
const E = { SUPABASE_URL: "http://db", SUPABASE_SERVICE_ROLE_KEY: "k", IG_TOKEN: "tok" };
let handler;
globalThis.Deno = { env: { get: (k) => E[k] }, serve: (h) => (handler = h) };
globalThis.fetch = async (url, init = {}) => {
  const ok = (d) => new Response(d === null ? "" : JSON.stringify(d));
  const body = init.body && JSON.parse(init.body);
  if (url.startsWith("http://db")) {
    if (url.includes("settings")) {
      if (init.method === "POST") { store.settings.set(body.key, body); return ok(null); }
      if (url.includes("key=eq")) return ok([store.settings.get("cron_secret")]);
      return ok([...store.settings].map(([key, v]) => ({ key, ...v })));
    }
    if (url.includes("/rules")) return ok(store.rules);
    if (init.method === "POST") { if (store.log.has(body.comment_id)) return ok([]); store.log.set(body.comment_id, body); return ok([body]); }
    Object.assign(store.log.get(decodeURIComponent(url.split("eq.")[1])), body); return ok(null);
  }
  if (url.includes("999/conversations")) return ok({ data: [{ id: "t1", updated_time: now }] });
  if (url.includes("t1?")) return ok({ messages: { data: [{ id: "x1", message: "send the beat", created_time: now, from: { id: "u9", username: "f" } }] } });
  if (url.includes("999/messages")) { const rid = body.recipient.comment_id ?? body.recipient.id; messages.push([rid, body.message]); if (rid === "c1" && body.message.attachment && store.refuse) return new Response('{"error":{"message":"no button"}}', { status: 400 }); if (!(rid === "c4" && body.message.attachment)) sent.push(rid); return body.recipient.comment_id === "c4" ? new Response('{"error":{"message":"no"}}', { status: 400 }) : ok({ message_id: 1 }); }
  if (url.includes("/replies")) return ok({ id: 1 });
  if (url.includes("999/media")) return ok({ data: [{ id: "m1", permalink: "https://www.instagram.com/reel/ABC/", comments_count: 5 }] });
  if (url.includes("999?")) return ok({ username: "me" });
  return ok({ data: [
    { id: "c1", text: "link please!", username: "a", timestamp: now },
    { id: "c2", text: "blinking", username: "b", timestamp: now },
    { id: "c3", text: "LINK", username: "me", timestamp: now },
    { id: "c4", text: "Link", username: "d", timestamp: now },
    { id: "c5", text: "LINK", username: "e", timestamp: "2020-01-01T00:00:00+0000" },
  ] });
};
const assert = (await import("node:assert")).default;
await import("../supabase/functions/comment-dm/index.ts");
const call = async (h) => handler(new Request("http://f", { headers: h }));
assert.equal((await call({})).status, 401);
const a = await (await call({ "x-cron-secret": "s" })).json();
const b = await (await call({ "x-cron-secret": "s" })).json();
assert.deepEqual(sent, ["c1", "c4", "u9"]);
assert.equal(a.sent, 2); assert.equal(a.failed, 1); assert.equal(b.sent + b.failed, 0);
assert.equal(store.log.get("c1").status, "sent"); assert.equal(store.log.get("dm:x1").status, "sent"); assert.deepEqual(a.errors, []); assert.equal(store.log.get("c4").status, "failed");
assert.equal(messages.find((m) => m[0] === "c1")[1].attachment.payload.buttons[0].url, "https://x.test/f");
assert.equal(messages.find((m) => m[0] === "u9")[1].text, "dm reply");
store.refuse = true; store.log.clear(); messages.length = 0;
await call({ "x-cron-secret": "s" });
assert.equal(messages.filter((m) => m[0] === "c1")[1][1].text, "here\nhttps://x.test/f");
assert.equal(store.log.get("c1").status, "sent"); assert.match(store.log.get("c1").error, /button refused/);
console.log("all checks pass", a);
