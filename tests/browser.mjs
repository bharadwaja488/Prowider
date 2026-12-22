import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const base = process.env.TEST_URL;
const browser = await chromium.launch({ channel: "chrome" });
try {
  const ctx = await browser.newContext({
    httpCredentials: {
      username: "review",
      password: process.env.EVALUATOR_PASSWORD,
      origin: base,
    },
  });
  const d = await ctx.newPage(),
    t = await ctx.newPage();
  await d.goto(base + "/dashboard");
  const title = d.getByRole("heading", { name: /Customer enquiries/ });
  await d.getByText("Provider 8", { exact: true }).waitFor({ timeout: 12000 });
  const before = Number((await title.textContent()).match(/\d+/)[0]);
  await t.goto(base + "/test-tools");
  await t.getByLabel("Service", { exact: true }).selectOption("2");
  await t.getByText("Generate 20", { exact: true }).click();
  await t
    .locator("output")
    .filter({ hasText: "assigned" })
    .waitFor({ timeout: 15000 });
  console.log(await t.locator("output").textContent());
  await d
    .getByText("Customer enquiries (" + (before + 20) + ")")
    .waitFor({ timeout: 12000 });
  await d.getByText("Next", { exact: true }).click();
  await d.getByText(/Page 2 of/).waitFor();
  await d.getByLabel("Service", { exact: true }).selectOption("2");
  await d.getByRole("searchbox").fill("Hyderabad");
  assert.equal(await title.textContent(), "Customer enquiries (20)");
  console.log("Polling, paging, search, filter passed");
} finally {
  await browser.close();
}
