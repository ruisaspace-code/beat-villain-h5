// 转发计数 · Cloudflare Pages Functions + KV
// GET  /api/counter?code=ABCD1234          -> {"ok":true,"count":3}
// POST /api/counter  body {"code":"ABCD1234","vid":"v-xxxx"} -> 同一 vid 去重后 +1，返回同上
//
// KV 绑定：Dashboard > Workers & Pages > patpat55 > Settings > Functions >
//          KV namespace bindings，变量名必须为 REFERRALS
// 存储：key = "ref:<CODE>" -> {"c":<次数>,"v":{"<vid>":1}}
// 说明：KV 非强一致，极端并发下可能少计 1~2 次，对本场景可接受；
//       缺少 KV 绑定时返回 500，前端自动降级为本地计数。

const CODE_RE = /^[A-Z0-9]{4,16}$/;
const VID_RE = /^[A-Za-z0-9_-]{4,40}$/;

function json(data, status) {
  return new Response(JSON.stringify(data), {
    status: status || 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

async function readRec(env, code) {
  const raw = await env.REFERRALS.get("ref:" + code);
  if (!raw) return { c: 0, v: {} };
  try {
    const o = JSON.parse(raw);
    return { c: o.c || 0, v: o.v || {} };
  } catch (e) {
    return { c: 0, v: {} };
  }
}

export async function onRequestGet(context) {
  const env = context.env;
  if (!env.REFERRALS) return json({ ok: false, error: "kv not bound" }, 500);
  const code = (new URL(context.request.url).searchParams.get("code") || "").toUpperCase();
  if (!CODE_RE.test(code)) return json({ ok: false, error: "bad code" }, 400);
  const rec = await readRec(env, code);
  return json({ ok: true, count: rec.c });
}

export async function onRequestPost(context) {
  const env = context.env;
  if (!env.REFERRALS) return json({ ok: false, error: "kv not bound" }, 500);
  let body = {};
  try {
    body = await context.request.json();
  } catch (e) {
    return json({ ok: false, error: "bad body" }, 400);
  }
  const code = String(body.code || "").toUpperCase();
  const vid = String(body.vid || "");
  if (!CODE_RE.test(code)) return json({ ok: false, error: "bad code" }, 400);
  if (!VID_RE.test(vid)) return json({ ok: false, error: "bad vid" }, 400);
  const rec = await readRec(env, code);
  if (!rec.v[vid]) {
    rec.v[vid] = 1;
    rec.c += 1;
    await env.REFERRALS.put("ref:" + code, JSON.stringify(rec));
  }
  return json({ ok: true, count: rec.c });
}
