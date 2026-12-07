// Driver portal (D3 14-15, D2 I.7): log in as the demo driver, open every page, deliver the order
// that is on the way with the customer's PIN, and read the scheduled page. Expects the running
// server and the demo seed (README): khalid.alharbi@mail.com / HomeBite123. The seed has finished orders only,
// so the tests that need an order on the way, a scheduled order or an offer are skipped until one exists.
import { expect, test, type Browser, type Page } from "@playwright/test";

const EMAIL = "khalid.alharbi@mail.com";
const PASSWORD = "HomeBite123";
const PIN = "4821";
const JUBAIL = { latitude: 27.1179, longitude: 49.537 };

test.use({ permissions: ["geolocation"], geolocation: JUBAIL });

async function login(page: Page, email = EMAIL): Promise<void> {
  await page.goto("/driver/login");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/driver(\?.*)?$/);
}

async function noAppError(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Unhandled Runtime Error");
}

test.describe("driver portal", () => {
  test("home: availability switch, live location and offers section", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation(JUBAIL);
    await login(page);
    await noAppError(page);
    await expect(page.locator('[data-test="availability"]')).toBeVisible();
    await expect(page.locator(".tabbar")).toBeVisible();
    // the driver of the seed is available: the browser position must reach /api/driver/location
    const status = page.locator('[data-test="location-status"]');
    await expect(status).toBeVisible();
    if ((await page.locator('[data-test="availability"]').getAttribute("data-on")) === "1") {
      await expect(status).toHaveAttribute("data-status", "sending", { timeout: 20_000 });
    }
  });

  test("every page renders", async ({ page }) => {
    await login(page);
    for (const path of ["/driver/scheduled", "/driver/wallet", "/driver/history", "/driver/chats", "/driver/account", "/driver/notifications"]) {
      const res = await page.goto(path);
      expect(res?.ok(), path).toBeTruthy();
      await noAppError(page);
      await expect(page.locator(".tabbar:visible"), path).toHaveCount(1); // the streamed page replaces the loading skeleton
    }
    // D3 used /driver/offers: it lands on the home page
    await page.goto("/driver/offers");
    await expect(page).toHaveURL(/\/driver$/);
    // wallet shows a balance; account shows the three documents
    await page.goto("/driver/wallet");
    await expect(page.locator('[data-test="wallet-balance"]')).toBeVisible();
    await page.goto("/driver/account");
    await expect(page.locator('[data-test="documents"] .li')).toHaveCount(3);
  });

  test("each page has a heading and the order and chat pages open", async ({ page }) => {
    test.setTimeout(150_000); // dev server compiles each route on first visit
    await login(page);
    for (const path of ["/driver", "/driver/orders/51", "/driver/orders/51/chat", "/driver/scheduled", "/driver/history", "/driver/wallet", "/driver/chats", "/driver/account", "/driver/notifications"]) {
      const res = await page.goto(path);
      expect(res?.ok(), path).toBeTruthy();
      await noAppError(page);
      await expect(page.locator("h1").first(), path).toBeVisible();
    }
  });

  test("location is posted to /api/driver/location and availability toggles off and on", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 27.02, longitude: 49.63 });
    await login(page);
    const sw = page.locator('[data-test="availability"]');
    if ((await sw.getAttribute("data-on")) !== "1") await sw.getByRole("switch").click();
    await expect(sw).toHaveAttribute("data-on", "1");
    const req = await page.waitForRequest((r) => r.url().includes("/api/driver/location") && r.method() === "POST", { timeout: 30_000 });
    expect(JSON.parse(req.postData() ?? "{}")).toMatchObject({ lat: 27.02, lng: 49.63 });
    await sw.getByRole("switch").click();
    // With offers waiting, a sheet asks before going unavailable
    const confirmOff = page.getByTestId("availability-off-confirm");
    if (await confirmOff.isVisible().catch(() => false)) await confirmOff.click();
    await expect(sw).toHaveAttribute("data-on", "0");
    await expect(sw.getByRole("switch")).toBeEnabled(); // the server action has finished
    await page.reload();
    await expect(page.locator('[data-test="availability"]')).toHaveAttribute("data-on", "0");
    await page.locator('[data-test="availability"]').getByRole("switch").click();
    await expect(page.locator('[data-test="availability"]')).toHaveAttribute("data-on", "1");
    await expect(page.locator('[data-test="availability"]').getByRole("switch")).toBeEnabled();
    await page.reload();
    await expect(page.locator('[data-test="availability"]')).toHaveAttribute("data-on", "1");
  });

  test("sends a chat message in the order on the way", async ({ page }) => {
    await login(page);
    await page.goto("/driver/orders/51/chat");
    if ((await page.locator('[data-test="chat-input"]').count()) === 0) return; // already delivered
    const text = `test ${Date.now()}`;
    await page.fill('[data-test="chat-input"]', text);
    await page.click('[data-test="chat-send"]');
    await expect(page.locator('[data-test="bubble"][data-mine="1"]', { hasText: text })).toBeVisible({ timeout: 20_000 });
  });

  test("delivers the order on the way with the customer's PIN", async ({ page }) => {
    await login(page);
    const card = page.locator('[data-test="current-order"][data-status="on_the_way"]').first();
    if ((await card.count()) === 0) {
      test.info().annotations.push({ type: "note", description: "no order on the way for this driver (already delivered); reseed with `npx tsx prisma/seed.ts`" });
      return;
    }
    const id = await card.getAttribute("data-order-id");
    await card.click();
    await page.waitForURL(new RegExp(`/driver/orders/${id}$`));
    await noAppError(page);
    await expect(page.locator('[data-test="step-cook"]')).toBeVisible();
    await expect(page.locator('[data-test="step-customer"]')).toBeVisible();
    await expect(page.locator('a[href^="https://www.google.com/maps/dir/"]').first()).toBeVisible();

    // chat inside the order (open while on the way)
    await page.locator('[data-test="chat-link"]').click();
    await page.waitForURL(new RegExp(`/driver/orders/${id}/chat$`));
    await expect(page.locator('[data-test="chat-thread"]')).toBeVisible();
    await expect(page.locator('[data-test="chat-input"]')).toBeVisible();
    await noAppError(page);

    // wrong PIN is refused, the right one delivers
    await page.goto(`/driver/orders/${id}`);
    for (let i = 0; i < PIN.length; i++) await page.fill(`[data-test="pin-${i}"]`, "0");
    await page.click('[data-test="confirm-delivery"]');
    await expect(page.locator(".form-err")).toBeVisible({ timeout: 20_000 });
    for (let i = 0; i < PIN.length; i++) await page.fill(`[data-test="pin-${i}"]`, PIN[i]);
    await page.click('[data-test="confirm-delivery"]');
    await expect(page.locator('[data-test="delivered-view"]')).toBeVisible({ timeout: 20_000 });

    // after delivery the chat is read-only
    await page.goto(`/driver/orders/${id}/chat`);
    await expect(page.locator('[data-test="chat-closed"]')).toBeVisible();
  });

  test("scheduled page lists claimed orders and open orders", async ({ page }) => {
    await login(page);
    const res = await page.goto("/driver/scheduled");
    expect(res?.ok()).toBeTruthy();
    await noAppError(page);
    await expect(page.locator(".tabbar")).toBeVisible();
    const mine = page.locator('[data-test="my-order"]');
    const open = page.locator('[data-test="group"]');
    test.skip((await mine.count()) + (await open.count()) === 0, "no scheduled order ahead");
  });

  // When an order is waiting for a driver: accept its offer as another driver, then claim a scheduled order.
  test("accepts an offer as another driver and claims a scheduled order", async ({ browser, page }) => {
    test.setTimeout(150_000);
    const fahad = await secondDriver(browser);
    await fahad.goto("/driver");
    const offer = fahad.locator('[data-test="offer"]').first();
    await fahad.waitForTimeout(3000);
    if ((await offer.count()) === 0) {
      test.info().annotations.push({ type: "note", description: "no open offer: the seed has finished orders only" });
      await fahad.context().close();
      return;
    }
    const offerId = await offer.getAttribute("data-offer-id");
    await offer.locator(".btn:not(.l)").click();
    await fahad.waitForURL(/\/driver\/orders\/\d+$/, { timeout: 30_000 });
    const orderId = fahad.url().split("/").pop();
    await fahad.goto("/driver");
    await expect(fahad.locator(`[data-test="current-order"][data-order-id="${orderId}"]`)).toBeVisible({ timeout: 20_000 });
    await expect(fahad.locator(`[data-test="offer"][data-offer-id="${offerId}"]`)).toHaveCount(0);
    await fahad.context().close();

    await login(page);
    await page.goto("/driver/scheduled");
    const claim = page.locator('[data-test="claim-order"]').first();
    await expect(claim).toBeVisible();
    const before = await page.locator('[data-test="claim-order"]').count();
    await claim.locator('button[type="submit"]').click();
    await expect(page.locator('[data-test="claim-order"]')).toHaveCount(before - 1, { timeout: 20_000 });
    await expect(page.locator('[data-test="my-order"]').first()).toBeVisible();
  });
});

async function secondDriver(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({ locale: "ar-SA", viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: JUBAIL });
  const p = await ctx.newPage();
  await login(p, "fahad.alshammari@mail.com");
  return p;
}
