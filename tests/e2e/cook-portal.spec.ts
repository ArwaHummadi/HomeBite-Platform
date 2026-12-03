// Home cook portal: log in as the demo cook, open every page, then exercise the main actions.
// Expects the running server and the demo seed: khatoon.kitchen@mail.com / HomeBite123.
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "khatoon.kitchen@mail.com";
const PASSWORD = "HomeBite123";

test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(120_000);

async function login(page: Page): Promise<void> {
  await page.goto("/cook/login", { timeout: 90_000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/cook(\?.*)?$/, { timeout: 90_000 });
}

async function checkPage(page: Page, path: string): Promise<void> {
  const res = await page.goto(path, { timeout: 90_000 });
  expect(res?.status(), path).toBe(200);
  const body = page.locator("body");
  await expect(body, path).not.toContainText("Application error");
  await expect(body, path).not.toContainText("Unhandled Runtime Error");
  await expect(body, path).not.toContainText("خطأ");
  await expect(page.locator("h1").first(), path).toBeVisible();
}

async function hrefs(page: Page, prefix: string, url: string): Promise<string[]> {
  await page.goto(url, { timeout: 90_000 });
  const all = await page.locator(`a[href^="${prefix}"]`).evaluateAll((els) => els.map((e) => e.getAttribute("href") ?? ""));
  return [...new Set(all)].filter((h) => !h.slice(prefix.length).includes("/") && h.length > prefix.length && !h.includes("?") && !h.endsWith("/new"));
}

test("every cook page renders", async ({ page }) => {
  await login(page);
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  await page.goto("/cook/orders", { timeout: 90_000 });
  const orders = (await page.locator(".ord b.n").allInnerTexts()).map((x) => `/cook/orders/${x.replace("#", "").trim()}`);
  const meals = await hrefs(page, "/cook/menu/", "/cook/menu");
  const pkgs = await hrefs(page, "/cook/packages/", "/cook/packages");
  const chats = await hrefs(page, "/cook/chats/", "/cook/chats");
  expect(orders.length, "orders").toBeGreaterThan(0);
  expect(meals.length, "meals").toBeGreaterThan(0);
  const paths = [
    "/cook", "/cook/orders", orders[0], "/cook/calendar", `/cook/calendar/${today}`, "/cook/menu", "/cook/menu/new", meals[0],
    "/cook/packages", "/cook/packages/new", ...(pkgs[0] ? [pkgs[0]] : []), "/cook/hours", "/cook/wallet", "/cook/reports",
    "/cook/chats", ...(chats[0] ? [chats[0]] : []), "/cook/featured", "/cook/settings", "/cook/ratings", "/cook/notifications",
  ];
  for (const p of paths) await checkPage(page, p);

  const from = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const csv = await page.request.get(`/cook/reports/csv?from=${from}&to=${today}`);
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
});

test("accept a pending order", async ({ page }) => {
  await login(page);
  await page.goto("/cook/orders?status=pending", { timeout: 90_000 });
  const accept = page.locator("form").filter({ has: page.locator('input[name="orderId"]') }).locator("button", { hasText: "قبول" }).first();
  test.skip((await accept.count()) === 0, "no pending order in the seed");
  const id = await accept.locator("xpath=ancestor::form[1]").locator('input[name="orderId"]').inputValue();
  await accept.click();
  await expect.poll(async () => {
    await page.goto(`/cook/orders/${id}`);
    return page.locator("body").innerText();
  }, { timeout: 30_000 }).toMatch(/قيد التحضير|Preparing/);
});

test("ready on a preparing order", async ({ page }) => {
  await login(page);
  await page.goto("/cook/orders?status=preparing", { timeout: 90_000 });
  test.skip((await page.locator(".ord[role=button]").count()) === 0, "no preparing order");
  await expect(async () => {
    if ((await page.locator(".odet").count()) === 0) await page.locator(".ord[role=button]").first().click();
    await expect(page.locator(".odet")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  const form = page.locator(".odet form").filter({ has: page.locator('input[name="orderId"]') }).last();
  const id = await form.locator('input[name="orderId"]').inputValue();
  await form.locator('button[type="submit"]').first().click();
  await expect.poll(async () => {
    await page.goto(`/cook/orders/${id}`);
    return page.locator("body").innerText();
  }, { timeout: 30_000 }).toMatch(/جاهز|Ready/);
});

test("toggle a meal and back", async ({ page }) => {
  await login(page);
  const meals = await hrefs(page, "/cook/menu/", "/cook/menu");
  const row = () => page.locator("tr", { has: page.locator(`a[href="${meals[0]}"]`) });
  const sw = () => row().locator('button[role="switch"]');
  const before = (await sw().getAttribute("aria-checked")) === "true";
  const flip = async (to: boolean) => {
    await sw().click();
    await expect(sw()).toHaveAttribute("aria-checked", String(to));
    await page.waitForTimeout(1500);
    await page.reload();
    await expect(sw()).toHaveAttribute("aria-checked", String(to));
  };
  await flip(!before);
  await flip(before);
});

test("pause a meal for today and resume", async ({ page }) => {
  await login(page);
  await page.goto("/cook/menu", { timeout: 90_000 });
  const pause = page.getByRole("button", { name: "إيقاف اليوم" }).first();
  test.skip((await pause.count()) === 0, "no meal scheduled today");
  await pause.click();
  await expect(page.getByRole("button", { name: "إلغاء الإيقاف" }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "إلغاء الإيقاف" }).first().click();
  await expect(page.getByRole("button", { name: "إلغاء الإيقاف" })).toHaveCount(0, { timeout: 20_000 });
});

test("send a chat message", async ({ page }) => {
  await login(page);
  const chats = await hrefs(page, "/cook/chats/", "/cook/chats");
  test.skip(chats.length === 0, "no chat thread");
  await page.goto(chats[0], { timeout: 90_000 });
  const msg = `اختبار ${Date.now()}`;
  await page.locator("form input.in").last().fill(msg);
  await page.locator('form button[type="submit"]').last().click();
  await expect(page.locator("body")).toContainText(msg, { timeout: 20_000 });
  await page.reload();
  await expect(page.locator("body")).toContainText(msg);
});

test("change daily capacity and back", async ({ page }) => {
  await login(page);
  await page.goto("/cook/hours", { timeout: 90_000 });
  const input = page.locator('input[name="dailyCapacity"]');
  const orig = await input.inputValue();
  const form = input.locator("xpath=ancestor::form[1]");
  await input.fill(String(Number(orig) + 1));
  await form.getByRole("button", { name: /حفظ|Save/ }).last().click(); //: CapacityGuard's save button
  await page.waitForTimeout(2000);
  await page.reload();
  await expect(page.locator('input[name="dailyCapacity"]')).toHaveValue(String(Number(orig) + 1));
  await page.locator('input[name="dailyCapacity"]').fill(orig);
  await page.locator('input[name="dailyCapacity"]').locator("xpath=ancestor::form[1]").getByRole("button", { name: /حفظ|Save/ }).last().click();
  await page.waitForTimeout(2000);
  await page.reload();
  await expect(page.locator('input[name="dailyCapacity"]')).toHaveValue(orig);
});

test("screenshots", async ({ page }) => {
  await login(page);
  for (const [p, n] of [["/cook/orders", "orders"], ["/cook/calendar", "calendar"], ["/cook/menu", "menu"]]) {
    await page.goto(p, { timeout: 90_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `data/screens/cook-${n}.png`, fullPage: true });
  }
});
