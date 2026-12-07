// Customer portal (D3 use cases 1 and 2, D2 I.5 and I.6): place an instant self-pickup order paid in
// cash, book a package day (then cancel it so the demo credit is kept), and open every customer page.
// Expects the running server and the demo seed (README): ahmed.alqahtani@mail.com / HomeBite123, who lives
// near Homey Loaf (homey-loaf). The seed has finished packages only, so the booking test runs after a package is bought.
import { PrismaClient } from "@prisma/client";
import { expect, test, type Page } from "@playwright/test";

const EMAIL = "ahmed.alqahtani@mail.com";
const PASSWORD = "HomeBite123";
const COOK_SLUG = "homey-loaf";
const COOK_NAME = "Homey Loaf";
const MEAL = "فوكاشيا بالزيتون";

test.describe.configure({ mode: "serial" });

async function login(page: Page): Promise<void> {
  await page.goto("/login", { timeout: 90_000 });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 90_000 });
}

async function noAppError(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Unhandled Runtime Error");
}

test.describe("customer use cases", () => {
  test("Place Instant Order (self-pickup, cash)", async ({ page }) => {
    test.setTimeout(240_000);
    // An instant order needs the kitchen open now (D2 I.5 rule). Outside its working hours the test opens
    // it for today the way the cook's "open now" switch does, and puts the previous state back afterwards.
    // The order is kept waiting for the kitchen (auto-accept off while the test runs) so that the test can
    // cancel it at the end (D2 I.5: cancel while pending) and the demo data does not fill with test orders.
    const db = new PrismaClient();
    const before = await db.homeCook.findUnique({ where: { slug: COOK_SLUG }, select: { id: true, isOpenNow: true, openOverrideAt: true, autoAccept: true } });
    expect(before, "seeded kitchen").not.toBeNull();
    // The demo database is shared with the cook portal tests, which may switch the meal off for a while.
    const mealBefore = await db.meal.findFirst({ where: { cookId: before!.id, name: MEAL }, select: { id: true, isActive: true, isAvailableToday: true, unavailableOn: true } });
    expect(mealBefore, "seeded meal").not.toBeNull();
    try {
      if (!mealBefore!.isActive || !mealBefore!.isAvailableToday) await db.meal.update({ where: { id: mealBefore!.id }, data: { isActive: true, isAvailableToday: true, unavailableOn: null } });
      if (before!.autoAccept) await db.homeCook.update({ where: { id: before!.id }, data: { autoAccept: false } });
      await login(page);
      await page.goto(`/cooks/${COOK_SLUG}?lat=27.146&lng=49.551`, { timeout: 90_000 });
      await noAppError(page);
      // a closed kitchen shows the amber "closed now" card
      if (await page.getByTestId("closed-card").count()) {
        await db.homeCook.update({ where: { slug: COOK_SLUG }, data: { isOpenNow: true, openOverrideAt: new Date() } });
        await page.reload();
      }
      await expect(page.getByTestId("closed-card")).toHaveCount(0);

      // add one kabsa to the cart (the menu add button carries the meal name)
      const meal = page.locator(`.menu .li[data-meal="${MEAL}"]`);
      await expect(meal).toBeVisible();
      const add = meal.locator("button.plus");
      if (await add.count()) await add.click();
      else await meal.locator(".stepper button").first().click();
      await expect(page.getByTestId("cart-bar")).toBeVisible();

      // cart: self-pickup, then continue to checkout
      await page.goto("/cart", { timeout: 90_000 });
      await noAppError(page);
      await expect(page.locator(`.li[data-meal="${MEAL}"]`)).toBeVisible();
      await page.locator(".seg button", { hasText: "استلام بنفسي" }).click();
      await expect(page.locator(".seg button.on", { hasText: "استلام بنفسي" })).toBeVisible();
      const next = page.locator("a.btn", { hasText: "متابعة" });
      await expect(next).toBeVisible({ timeout: 30_000 });
      await next.click();
      await page.waitForURL(/\/checkout/, { timeout: 90_000 });
      await noAppError(page);

      // checkout: pickup is chosen, pay in cash, confirm
      await expect(page.locator('[data-address="pickup"] .rd.on')).toBeVisible();
      await page.locator('input[name="paymentMethod"][value="cash"]').check();
      const confirm = page.locator('button[type="submit"]', { hasText: "تأكيد الطلب" });
      await expect(confirm).toBeEnabled({ timeout: 30_000 });
      await confirm.click();
      await page.waitForURL(/\/orders\/\d+\?placed=1/, { timeout: 90_000 });
      await noAppError(page);
      await expect(page.getByText("تم إرسال الطلب")).toBeVisible();
      await expect(page.getByTestId("pin").locator(".code")).toHaveText(/^\d{4}$/);

      // 4-2 / 4-3 / 4-4: open the order and cancel it while it waits for the kitchen
      const orderPath = new URL(page.url()).pathname;
      await page.goto(orderPath, { timeout: 90_000 });
      await noAppError(page);
      await page.locator("button", { hasText: "إلغاء الطلب" }).first().click();
      await page.locator(".sheet button", { hasText: "نعم، إلغاء الطلب" }).click();
      await page.waitForURL(/cancelled=1/, { timeout: 90_000 });
      await expect(page.getByText("تم إلغاء الطلب")).toBeVisible();
    } finally {
      if (before) await db.homeCook.update({ where: { id: before.id }, data: { isOpenNow: before.isOpenNow, openOverrideAt: before.openOverrideAt, autoAccept: before.autoAccept } });
      if (mealBefore) await db.meal.update({ where: { id: mealBefore.id }, data: { isActive: mealBefore.isActive, isAvailableToday: mealBefore.isAvailableToday, unavailableOn: mealBefore.unavailableOn } });
      await db.$disconnect();
    }
  });

  test("Book a Package Day (then cancel it)", async ({ page }) => {
    test.setTimeout(240_000);
    await login(page);
    await page.goto("/packages", { timeout: 90_000 });
    await noAppError(page);
    const card = page.locator("[data-purchase]", { hasText: COOK_NAME }).filter({ has: page.getByTestId("book-day") }).first();
    test.skip((await card.count()) === 0, "no active package of this kitchen (the seed has finished packages only)");
    await card.getByTestId("book-day").click();
    await page.waitForURL(/\/packages\/\d+$/, { timeout: 90_000 });
    await noAppError(page);
    const purchaseUrl = page.url();
    await expect(page.getByTestId("calendar")).toBeVisible();

    // tap bookable days until one offers a window and an available meal (the next month when this one has none)
    let booked: string | null = null;
    let bookedMonth = 0;
    for (const month of [0, 1]) {
      bookedMonth = month;
      if (month === 1) {
        await page.goto(`${purchaseUrl}?m=1`, { timeout: 90_000 });
        await expect(page.getByTestId("calendar")).toBeVisible();
      }
      const days = page.locator('.calg button.d[data-state="bookable"]');
      const count = await days.count();
      for (let i = 0; i < count && !booked; i++) {
        const day = days.nth(i);
        const date = await day.getAttribute("data-date");
        await day.click();
        const sheet = page.locator(".sheet");
        await expect(sheet).toBeVisible();
        const win = sheet.locator("button[data-window]:not([disabled])").first();
        const food = sheet.locator('.mpick button[data-available="1"]').first();
        if ((await win.count()) && (await food.count())) {
          await win.click();
          await food.click();
          await sheet.locator("button.btn.g", { hasText: "حجز هذا اليوم" }).click();
          // the service re-checks everything; the shared demo data may change meanwhile (then try the next day)
          const outcome = await Promise.race([
            page.waitForURL(/booked=\d+/, { timeout: 90_000 }).then(() => "booked" as const, () => "timeout" as const),
            sheet.locator(".form-err").waitFor({ timeout: 90_000 }).then(() => "error" as const, () => "timeout" as const),
          ]);
          expect(outcome, "booking answered").not.toBe("timeout");
          if (outcome === "booked") booked = date;
          else {
            await page.keyboard.press("Escape");
            await expect(sheet).toHaveCount(0);
          }
        } else {
          await page.keyboard.press("Escape");
          await expect(sheet).toHaveCount(0);
        }
      }
      if (booked) break;
    }
    expect(booked, "a bookable day with a window and an available meal").not.toBeNull();

    // 2-4: the confirmation, then the calendar shows the day as booked
    await page.waitForURL(/booked=\d+/, { timeout: 90_000 });
    await noAppError(page);
    await expect(page.getByTestId("booked")).toBeVisible();
    await expect(page.getByText("تم حجز اليوم")).toBeVisible();
    await page.getByTestId("back-to-calendar").click();
    await page.waitForURL(/\/packages\/\d+$/, { timeout: 90_000 });
    if (bookedMonth === 1) await page.goto(`${purchaseUrl}?m=1`, { timeout: 90_000 });
    const cell = page.locator(`.calg button.d[data-date="${booked}"]`);
    await expect(cell).toHaveAttribute("data-state", "booked");
    await expect(cell).toHaveClass(/\bbk\b/);

    // 2-7 / 2-8 / 2-9: open the booked day and cancel it, which returns the meal to the package credit
    await cell.click();
    await page.locator(".sheet button", { hasText: "إلغاء الحجز" }).click();
    await page.locator(".sheet button", { hasText: "نعم، إلغاء الحجز" }).click();
    await expect(page.getByText(/تم إلغاء حجز/)).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(`.calg button.d[data-date="${booked}"]`)).not.toHaveAttribute("data-state", "booked", { timeout: 30_000 });
  });

  test("every customer page renders", async ({ page }) => {
    test.setTimeout(300_000);
    await login(page);
    const pages: [string, RegExp][] = [
      ["/", /الموقع/],
      ["/orders", /طلباتي/],
      ["/packages", /باقاتي/],
      ["/chats", /المحادثات/],
      ["/notifications", /الإشعارات/],
      ["/account", /حسابي/],
      ["/account/addresses", /عناويني/],
      ["/account/addresses/new", /عنوان جديد/],
    ];
    for (const [path, heading] of pages) {
      const res = await page.goto(path, { timeout: 90_000 });
      expect(res?.ok(), path).toBeTruthy();
      await noAppError(page);
      await expect(page.getByText(heading).first(), path).toBeVisible();
    }
    // an order of the history opens from the orders list
    await page.goto("/orders", { timeout: 90_000 });
    await page.locator('a[href^="/orders/"]').first().click();
    await page.waitForURL(/\/orders\/\d+$/, { timeout: 90_000 });
    await noAppError(page);
    // the kitchen chat opens from the kitchen page
    await page.goto(`/cooks/${COOK_SLUG}`, { timeout: 90_000 });
    await page.getByTestId("chat-cook").click();
    await page.waitForURL(/\/chats\/\d+$/, { timeout: 90_000 });
    await noAppError(page);
    await expect(page.getByText("محادثة الأسرة").first()).toBeVisible();
    // a purchase calendar and the buy page of a package open from the packages list and the kitchen page
    await page.goto("/packages");
    const purchase = page.locator('[data-purchase] a[href^="/packages/"]').first();
    if (await purchase.count()) {
      await purchase.click();
      await page.waitForURL(/\/packages\/\d+/, { timeout: 90_000 });
      await noAppError(page);
      await expect(page.getByTestId("credit")).toBeVisible();
    }
    await page.goto(`/cooks/${COOK_SLUG}?tab=packages`, { timeout: 90_000 });
    const buy = page.locator('a[href^="/packages/buy/"]').first();
    if (await buy.count()) {
      await buy.click();
      await page.waitForURL(/\/packages\/buy\/\d+/, { timeout: 90_000 });
      await noAppError(page);
      await expect(page.getByTestId("package-total")).toBeVisible();
    }
  });
});
