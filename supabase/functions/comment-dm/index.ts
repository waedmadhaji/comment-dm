// Polls Instagram comments and messages and sends the matching reply.
const IG = "https://graph.facebook.com/v25.0"; // Instagram API with Unified login
const MAX_SENDS_PER_RUN = 12; // stays under 750 per hour
const MAX_AGE_MS = 6.9 * 24 * 3600 * 1000; // private replies close after 7 days

const DM_WINDOW_MS = 23 * 3600 * 1000; // replies close 24h after their message

const env = (k: string) => Deno.env.get(k) ?? "";

async function db(path: string, init: RequestInit = {}) {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${env("SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`db ${res.status}: ${await res.text()}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const save = (key: string, value: string) =>
  db("settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
  });

async function ig(token: string, path: string, body?: unknown) {
  const res = await fetch(path.startsWith("http") ? path : `${IG}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`instagram ${res.status}: ${JSON.stringify(json.error ?? json)}`);
  return json;
}

export function matches(text: string, keyword: string) {
  const k = keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${k}($|[^\\p{L}\\p{N}])`, "iu").test(text);
}

export async function run() {
  // deno-lint-ignore no-explicit-any
  const settings = new Map<string, any>((await db("settings?select=*")).map((s: any) => [s.key, s]));
  const rules = await db("rules?active=is.true&select=*&order=id");
  const token = env("IG_TOKEN").trim();
  const account = settings.get("ig_user_id")?.value;
  if (!token) return { skipped: "no IG_TOKEN yet" };
  if (!account) return { skipped: "no ig_user_id in settings" };
  if (!rules.length) return { skipped: "no active rules" };

  const me = await ig(token, `${account}?fields=username`);
  // deno-lint-ignore no-explicit-any
  const commentRules = rules.filter((r: any) => r.source !== "dm");
  // deno-lint-ignore no-explicit-any
  const dmRules = rules.filter((r: any) => r.source === "dm");
  const result = { posts: 0, comments: 0, sent: 0, failed: 0, errors: [] as string[] };
  const code = (url?: string | null) => url?.match(/\/(?:p|reel|reels|tv)\/([\w-]+)/)?.[1] ?? "";
  const postIds = new Set<string>();
  const codes = new Map<string, string>(); // media id -> post shortcode
  if (commentRules.length) {
    const media = (await ig(token, `${account}/media?fields=id,permalink,comments_count&limit=50`)).data;
    // deno-lint-ignore no-explicit-any
    media.forEach((m: any, i: number) => {
      const c = code(m.permalink);
      codes.set(m.id, c);
      // deno-lint-ignore no-explicit-any
      const wanted = commentRules.some((r: any) => (r.post_url ? code(r.post_url) === c : i < 5));
      if (wanted && m.comments_count > 0) postIds.add(m.id);
    });
    for (const r of commentRules) {
      if (r.post_url && ![...codes.values()].includes(code(r.post_url))) result.errors.push(`post not found: ${r.post_url}`);
    }
  }
  result.posts = postIds.size;

  // Claim the id first so overlapping runs can never send twice, then send
  // deno-lint-ignore no-explicit-any
  async function deliver(id: string, rule: any, extra: Record<string, unknown>, recipient: unknown) {
    const claimed = await db("dm_log?on_conflict=comment_id", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ comment_id: id, rule_id: rule.id, ...extra }),
    });
    if (!claimed.length) return false;
    const mark = (patch: unknown) =>
      db(`dm_log?comment_id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
    const send = (message: unknown) => ig(token, `${account}/messages`, { recipient, message });
    let note: string | null = null;
    try {
      if (rule.button_url) {
        try {
          await send({ attachment: { type: "template", payload: { template_type: "button", text: rule.dm_text,
            buttons: [{ type: "web_url", url: rule.button_url, title: rule.button_label || "Open link" }] } } });
        } catch (e) {
          // Instagram refused the button, so send the link as plain text instead
          note = `button refused: ${e}`;
          const inText = rule.dm_text.includes(rule.button_url);
          await send({ text: inText ? rule.dm_text : `${rule.dm_text}\n${rule.button_url}` });
        }
      } else {
        await send({ text: rule.dm_text });
      }
    } catch (e) {
      result.failed++;
      await mark({ status: "failed", error: String(e) });
      return false;
    }
    result.sent++;
    await mark({ status: "sent", error: note });
    return true;
  }
  const full = () => result.sent + result.failed >= MAX_SENDS_PER_RUN;

  for (const postId of postIds) {
    let url: string | undefined = `${postId}/comments?fields=id,text,username,timestamp&limit=50`;
    try {
      for (let page = 0; url && page < 4; page++) {
        // deno-lint-ignore no-explicit-any
        const batch: any = await ig(token, url);
        url = batch.paging?.next;
        for (const c of batch.data) {
          result.comments++;
          if (full()) return result;
          const at = Date.parse(c.timestamp);
          if (c.username === me.username || Date.now() - at > MAX_AGE_MS) continue;
          // A rule for this exact post wins over a rule for any recent post
          // deno-lint-ignore no-explicit-any
          const fits = commentRules.filter((r: any) =>
            (!r.post_url || code(r.post_url) === codes.get(postId)) && at >= Date.parse(r.created_at) && matches(c.text ?? "", r.keyword)
          );
          // deno-lint-ignore no-explicit-any
          const rule = fits.find((r: any) => r.post_url) ?? fits[0];
          if (!rule) continue;
          const ok = await deliver(c.id, rule, { post_id: postId, username: c.username, comment_text: c.text }, { comment_id: c.id });
          if (ok && rule.public_reply) {
            try {
              await ig(token, `${c.id}/replies`, { message: rule.public_reply });
            } catch (e) {
              await db(`dm_log?comment_id=eq.${encodeURIComponent(c.id)}`, { method: "PATCH", body: JSON.stringify({ error: `public reply failed: ${e}` }) });
            }
          }
        }
      }
    } catch (e) {
      result.errors.push(`${postId}: ${e}`);
    }
  }
  if (dmRules.length) {
    try {
      const list = await ig(token, `${account}/conversations?platform=instagram&fields=id,updated_time&limit=20`);
      for (const conv of list.data) {
        if (full()) break;
        if (Date.now() - Date.parse(conv.updated_time) > DM_WINDOW_MS) continue;
        const last = (await ig(token, `${conv.id}?fields=messages.limit(1){id,from,message,created_time}`)).messages?.data?.[0];
        if (!last?.from || last.from.username === me.username) continue; // only answer if they wrote last
        const at = Date.parse(last.created_time);
        if (Date.now() - at > DM_WINDOW_MS) continue;
        // deno-lint-ignore no-explicit-any
        const rule = dmRules.find((r: any) => at >= Date.parse(r.created_at) && matches(last.message ?? "", r.keyword));
        if (rule) await deliver(`dm:${last.id}`, rule, { username: last.from.username, comment_text: last.message }, { id: last.from.id });
      }
    } catch (e) {
      result.errors.push(`messages: ${e}`);
    }
  }
  return result;
}

Deno.serve(async (req: Request) => {
  const [row] = await db("settings?key=eq.cron_secret&select=value");
  if (req.headers.get("x-cron-secret") !== row?.value) return new Response("forbidden", { status: 401 });
  let out: unknown;
  try {
    out = await run();
  } catch (e) {
    out = { error: String(e) };
  }
  await save("last_run", JSON.stringify(out));
  return Response.json(out);
});
