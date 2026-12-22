import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { loadEnvFile } from "node:process";
loadEnvFile(".env.local");
const base = process.env.TEST_URL || "http://localhost:3188";
const auth =
  "Basic " +
  Buffer.from("review:" + process.env.EVALUATOR_PASSWORD).toString("base64");
async function call(path, body, code = 200, access = true, extra = {}) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(access ? { Authorization: auth } : {}),
      ...extra,
    },
    body: JSON.stringify(body),
  });
  assert.equal(r.status, code, path + " got " + r.status);
  return r.headers.get("content-type")?.includes("json") ? r.json() : r.text();
}
const state = () => call("/api/state");
const tools = (action, args = {}) => call("/api/tools", { action, ...args });
const subscribe = async () =>
  (await call("/api/subscribe", { provider: 1 }, 201)).id;
const lead = (i, service = 1) => ({
  name: "Demo " + i,
  city: "Pune",
  description: "Fixture",
  mobile: String(7000000000 + i),
  service,
});
test("public form and protected routes", async () => {
  assert.match(await call("/request-service"), /Request a service/);
  for (const p of ["/dashboard", "/test-tools", "/api/state"]) {
    await call(p, undefined, 401, false);
    await call(p);
  }
  for (const p of [
    "/api/tools",
    "/api/subscribe",
    "/api/webhook/payment-success",
  ])
    await call(p, {}, 401, false);
  await call("/api/leads", { ...lead(0), service: null }, 400, false);
  assert.equal((await state()).providers.length, 8);
});
test(
  "empty test database only: rotation, concurrent writes, retries and payments",
  { skip: process.env.RUN_FIXTURES !== "1" },
  async () => {
    assert.equal((await state()).leads.length, 0);
    const submit = (b) => call("/api/leads", b, 201, false);
    await submit(lead(1));
    await call(
      "/api/leads",
      { ...lead(1), mobile: "+91 70000-00001" },
      409,
      false,
    );
    await submit(lead(1, 2));
    await Promise.all(
      Array.from({ length: 19 }, (_, i) => submit(lead(i + 2))),
    );
    const snapshot = await state();
    const rows = snapshot.leads.filter((l) => l.service === 1).reverse();
    assert.equal(rows.length, 20);
    for (const [i, l] of rows.entries()) {
      assert.deepEqual(
        l.assigned,
        i < 10
          ? [
              [1, 2, 3],
              [1, 4, 2],
              [1, 3, 4],
            ][i % 3]
          : [],
      );
      if (i >= 10) assert.match(l.reason, /exhausted/);
    }
    assert.deepEqual(
      snapshot.leads.find((l) => l.service === 2).assigned,
      [5, 6, 7],
    );
    const failed = await subscribe();
    await tools("failed", { payment: failed });
    await tools("success", { payment: failed });
    assert.equal((await state()).providers[0].used, 10);
    const payment = await subscribe();
    const event = { payment, event: randomUUID(), status: "success" };
    const send = (body, valid = true) =>
      call("/api/webhook/payment-success", body, valid ? 200 : 401, false, {
        "x-signature": valid
          ? createHmac("sha256", process.env.WEBHOOK_SECRET)
              .update(JSON.stringify(body))
              .digest("hex")
          : "0".repeat(64),
      });
    await send(event, false);
    assert.equal((await state()).providers[0].used, 10);
    assert.equal((await send(event)).result, "success");
    assert.equal((await state()).providers[0].used, 0);
    await tools("generate", { count: 1, service: 3, fail: true });
    const after = await state();
    assert.deepEqual(after.leads[0].assigned, [1, 4, 2]);
    assert.equal(after.leads[0].unsent, 3);
    assert.equal((await send(event)).result, "ignored");
    assert.equal(
      (await send({ ...event, event: randomUUID() })).result,
      "ignored",
    );
    assert.equal((await tools("notify")).processed, 3);
    assert.equal((await tools("notify")).processed, 0);
    assert.deepEqual((await state()).providers, after.providers);
    assert.ok((await tools("retry")).allocated > 0);
    assert.equal((await tools("retry")).allocated, 0);
    for (const l of (await state()).leads)
      assert.equal(new Set(l.assigned).size, l.reason ? 0 : 3);
  },
);
