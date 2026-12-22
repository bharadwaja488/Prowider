import { authorized, denied } from "../../../lib/access";
import {
  createHmac,
  timingSafeEqual,
  randomUUID,
  randomInt,
} from "node:crypto";
const json = (data: unknown, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private,no-store" },
  });
const bad = () => json({ result: "Check your input" }, 400);
async function db(op: string, b: object = {}) {
  const res = await fetch(
    process.env.SUPABASE_URL?.trim() + "/rest/v1/rpc/prowider",
    {
      method: "POST",
      headers: {
        apikey: process.env.SUPABASE_KEY!.trim(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: process.env.DB_TOKEN?.trim(), op, b }),
      cache: "no-store",
    },
  );
  if (!res.ok) throw Error("Database unavailable");
  return res.json();
}
async function lead(b: object, fail = false) {
  const saved = await db("lead", b);
  if (saved.result === "assigned")
    await db("notify", { id: saved.id, fail }).catch(() => null);
  return saved;
}
function sign(raw: string) {
  return createHmac("sha256", process.env.WEBHOOK_SECRET!.trim())
    .update(raw)
    .digest("hex");
}
async function callback(raw: string, sig: string) {
  if (
    !/^[a-f0-9]{64}$/.test(sig) ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(sign(raw)))
  )
    return json({ result: "Invalid signature" }, 401);
  const b = JSON.parse(raw);
  const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  if (
    !uuid.test(b?.payment) ||
    !uuid.test(b?.event) ||
    !["success", "failed"].includes(b.status)
  )
    return bad();
  return json(await db("callback", b));
}
export async function GET(r: Request) {
  if (!authorized(r)) return denied();
  try {
    return json(await db("state"));
  } catch {
    return json({ result: "Database unavailable" }, 503);
  }
}
export async function POST(r: Request) {
  const path = new URL(r.url).pathname;
  if (
    !["/api/leads", "/api/webhook/payment-success"].includes(path) &&
    !authorized(r)
  )
    return denied();
  if (
    r.headers.get("content-type")?.split(";")[0] !== "application/json" ||
    r.headers.get("sec-fetch-site") === "cross-site"
  )
    return bad();
  try {
    const raw = await r.text();
    if (raw.length > 5000) return bad();
    if (path === "/api/webhook/payment-success")
      return await callback(raw, r.headers.get("x-signature") || "");
    const b = JSON.parse(raw);
    if (!b || typeof b !== "object") return bad();
    const { action, provider, service } = b;
    if (path === "/api/leads") {
      const { name, mobile, city, description } = b;
      if (
        ![name, mobile, city, description].every(
          (x) => typeof x === "string" && x.trim(),
        ) ||
        name.length > 80 ||
        city.length > 80 ||
        description.length > 500 ||
        ![1, 2, 3].includes(service)
      )
        return bad();
      const phone = mobile
        .replace(/[ ()-]/g, "")
        .replace(/^(?:[+]?91|0)(?=\d{10}$)/, "");
      if (!/^[6-9]\d{9}$/.test(phone)) return bad();
      const saved = await lead({
        name: name.trim(),
        mobile: phone,
        city: city.trim(),
        description: description.trim(),
        service,
      });
      return json(
        { result: saved.result },
        saved.result === "duplicate" ? 409 : 201,
      );
    }
    if (
      path === "/api/subscribe" &&
      Number.isInteger(provider) &&
      provider >= 1 &&
      provider <= 8
    )
      return json(await db("subscribe", { provider }), 201);
    if (path !== "/api/tools") return bad();
    if (action === "retry") {
      const result = await db("retry");
      await db("notify", { queued: true });
      return json(result);
    }
    if (action === "notify") return json(await db("notify", { all: true }));
    if (
      action === "generate" &&
      [1, 10, 20].includes(b.count) &&
      [1, 2, 3].includes(service)
    ) {
      const rows = await Promise.all(
        Array.from({ length: b.count }, () =>
          lead(
            {
              service,
              name: "Demo " + randomInt(10000),
              mobile: String(randomInt(6000000000, 9999999999)),
              city: "Hyderabad",
              description: "Synthetic test enquiry",
            },
            b.fail === true,
          ),
        ),
      );
      return json({
        assigned: rows.filter((x) => x.result === "assigned").length,
        pending: rows.filter((x) => x.result === "pending").length,
        duplicates: rows.filter((x) => x.result === "duplicate").length,
      });
    }
    if (
      ["success", "failed", "duplicate", "invalid"].includes(action) &&
      typeof b.payment === "string"
    ) {
      const payload = JSON.stringify({
        payment: b.payment,
        event: action === "duplicate" ? b.payment : randomUUID(),
        status: action === "failed" ? "failed" : "success",
      });
      if (action === "duplicate") await callback(payload, sign(payload));
      return await callback(
        payload,
        action === "invalid" ? "0".repeat(64) : sign(payload),
      );
    }
    return bad();
  } catch (e) {
    return e instanceof SyntaxError
      ? bad()
      : json(
          {
            result:
              "Could not process request. Check saved state before retrying.",
          },
          503,
        );
  }
}
