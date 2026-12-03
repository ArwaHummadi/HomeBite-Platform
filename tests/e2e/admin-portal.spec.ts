// Administrator portal end-to-end (D2 I.10 use cases on the demo seed): login, every page renders,
// approve the pending driver, change a setting and back, record a payout, download a CSV.
// Expects the dev server on APP_URL (default http://localhost:3100) with the demo seed loaded.
import { expect as baseExpect, test, type Locator, type Page } from "@playwright/test";

// the shared dev server compiles pages on first visit and may be busy: allow a longer assertion wait
const expect = baseExpect.configure({ timeout: 20_000 });

const ADMIN = { email: "nawaf.alsaeed@homebite.sa", password: "HomeBite123" };
const PAGES = ["/admin", "/admin/approvals", "/admin/orders", "/admin/refunds", "/admin/refunds?tab=all", "/admin/settlement", "/admin/reports", "/admin/featured", "/admin/accounts", "/admin/cities", "/admin/settings", "/admin/audit"];

test.use({ viewport: { width: 1400, height: 900 } });
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

async function login(page: Page): Promise<void> {
  await page.goto("/admin/login");
  await page.fill('input[name="email"]', ADMIN.email);
  await page.fill('input[name="password"]', ADMIN.password);
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/admin(\?.*)?$/);
  await expect(page.locator("main h1").first()).toBeVisible();
}

/**
 * Submits a money form: its save button opens a confirmation sheet (ConfirmSubmit) that shows
 * the names and the balance; the sheet's first button confirms. Plain forms are submitted directly.
 */
async function submitWithConfirm(page: Page, scope: Locator): Promise<void> {
  const trigger = scope.locator('button[aria-haspopup="dialog"]');
  if ((await trigger.count()) > 0) {
    await trigger.first().click();
    await page.locator('[role="dialog"] .stack button').first().click();
    return;
  }
  await scope.locator('button[type="submit"]').first().click();
}

async function expectRendered(page: Page): Promise<void> {
  await expect(page.locator("main h1").first()).toBeVisible();
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("Unhandled Runtime Error");
}

test("logs in and every administrator page renders", async ({ page }) => {
  await login(page);
  for (const path of PAGES) {
    await page.goto(path, { timeout: 90_000 });
    await expectRendered(page);
    await expect(page.locator(".side .nav a.on, .side .nav a").first()).toBeVisible();
  }
});

test("an order expands and opens its full page", async ({ page }) => {
  await login(page);
  await page.goto("/admin/orders");
  const first = page.locator(".ord[role=button]").first();
  await expect(first).toBeVisible();
  await first.click();
  await expect(page.locator(".odet").first()).toBeVisible();
  await page.locator(".odet a", { hasText: /الصفحة الكاملة|Full page/ }).first().click();
  await page.waitForURL(/\/admin\/orders\/\d+$/);
  await expectRendered(page);
  await expect(page.locator("main h1").first()).toContainText("#");
});

test("approves the pending driver", async ({ page }) => {
  await login(page);
  await page.goto("/admin/approvals");
  const drivers = page.locator('tr[data-kind="driver"]');
  const before = await drivers.count();
  if (before === 0) {
    test.info().annotations.push({ type: "note", description: "no pending driver in the database (already approved by an earlier run)" });
    return;
  }
  const row = drivers.first();
  const id = await row.getAttribute("data-id");
  await row.locator('form button[type="submit"]').click();
  await expect(page.locator(".alert.gr")).toBeVisible();
  await expect(page.locator(`tr[data-kind="driver"][data-id="${id}"]`)).toHaveCount(0);
  await page.goto("/admin/accounts?kind=driver&q=");
  await expect(page.locator(`tr[data-kind="driver"][data-id="${id}"] .chip`, { hasText: /معتمد|Approved/ })).toBeVisible();
});

test("changes a setting and puts it back", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settings");
  const input = page.locator('input[name="offer_wave_size"]');
  const form = page.locator('form:has(input[name="offer_wave_size"])');
  if ((await input.inputValue()) !== "3") {
    // a previous interrupted run left another value: restore the default first
    await input.fill("3");
    await form.locator('button[type="submit"]').click();
    await expect(form.locator(".form-ok")).toBeVisible();
    await page.reload();
  }
  await expect(input).toHaveValue("3");
  await input.fill("4");
  await form.locator('button[type="submit"]').click();
  await expect(form.locator(".form-ok")).toBeVisible();
  await page.reload();
  await expect(page.locator('input[name="offer_wave_size"]')).toHaveValue("4");
  await expect(page.locator('form:has(input[name="offer_wave_size"]) tr:has(input[name="offer_wave_size"])')).toContainText(/آخر تعديل|Last changed/);
  // a value outside the setting's range (1 to 20) is refused with a message next to the field
  await page.locator('input[name="offer_wave_size"]').fill("999");
  await page.locator('form:has(input[name="offer_wave_size"]) button[type="submit"]').click();
  await expect(page.locator('form:has(input[name="offer_wave_size"]) .err').first()).toBeVisible();
  await page.locator('input[name="offer_wave_size"]').fill("3");
  await page.locator('form:has(input[name="offer_wave_size"]) button[type="submit"]').click();
  await expect(page.locator('form:has(input[name="offer_wave_size"]) .form-ok')).toBeVisible();
  await page.reload();
  await expect(page.locator('input[name="offer_wave_size"]')).toHaveValue("3");
  await page.goto("/admin/audit?event=settings");
  await expect(page.locator("tbody tr", { hasText: "offer_wave_size" }).first()).toContainText("settings.update");
});

test("records a payout for a cook with a bank reference", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settlement?party=cook");
  const payLink = page.locator("a[data-pay]").first();
  await expect(payLink).toBeVisible();
  const pay = await payLink.getAttribute("data-pay");
  await payLink.click();
  await page.waitForURL(/pay=cook%3A\d+|pay=cook:\d+/);
  const ref = `E2E-${Date.now()}`;
  const amountInput = page.locator('input[name="amount"]');
  await expect(amountInput).toBeVisible();
  const amount = await amountInput.inputValue();
  expect(Number(amount)).toBeGreaterThan(0);
  await amountInput.fill("1.00");
  await page.fill('input[name="transferReference"]', ref);
  await submitWithConfirm(page, page.locator('form:has(input[name="transferReference"])'));
  await expect(page.locator(".form-ok")).toBeVisible();
  await expect(page.locator('[data-testid="payout-history"]')).toContainText(ref);
  // the balance of that cook went down by the payout
  const id = pay?.split(":")[1];
  await expect(page.locator(`tr[data-party="cook"][data-id="${id}"]`)).toBeVisible();
  const after = await page.locator(`tr[data-party="cook"][data-id="${id}"] td`).nth(8).innerText();
  const num = (x: string) => Number(x.replace(/[^\d.\-٠-٩٫]/g, "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace("٫", "."));
  if (Number.isFinite(num(after))) expect(num(after)).toBeCloseTo(Number(amount) - 1, 1);
});

test("a TRF-TEST-01 payout reference appears in the history", async ({ page }) => {
  await login(page);
  await page.goto("/admin/settlement?party=cook");
  const payLink = page.locator("a[data-pay]").first();
  await expect(payLink).toBeVisible();
  await payLink.click();
  await page.waitForURL(/pay=cook/);
  await page.fill('input[name="amount"]', "1.00");
  await page.fill('input[name="transferReference"]', "TRF-TEST-01");
  await submitWithConfirm(page, page.locator('form:has(input[name="transferReference"])'));
  await expect(page.locator(".form-ok")).toBeVisible();
  await expect(page.locator('[data-testid="payout-history"]')).toContainText("TRF-TEST-01");
});

test("approves the pending refund", async ({ page }) => {
  await login(page);
  await page.goto("/admin/refunds?tab=pending");
  const rows = page.locator("tr[data-refund]");
  if ((await rows.count()) === 0) {
    test.info().annotations.push({ type: "note", description: "no pending refund (already processed)" });
    return;
  }
  const id = await rows.first().getAttribute("data-refund");
  await submitWithConfirm(page, rows.first().locator("form").first());
  await page.waitForURL(/tab=all/);
  await expect(page.locator(`tr[data-refund="${id}"]`)).toContainText(/نجح|Succeeded/);
});

test("adds a city and edits it", async ({ page }) => {
  await login(page);
  await page.goto("/admin/cities");
  const stamp = Date.now().toString().slice(-6);
  const add = page.locator('form:has(button:has-text("إضافة")), form:has(button:has-text("Add"))').last();
  await add.locator('input[name="nameAr"]').fill(`مدينة ${stamp}`);
  await add.locator('input[name="nameEn"]').fill(`City ${stamp}`);
  await add.locator('button[type="submit"]').click();
  await expect(page.locator(`input[name="nameEn"][value="City ${stamp}"]`).first()).toBeVisible();
  const row = page.locator("form.ord", { has: page.locator(`input[name="nameEn"][value="City ${stamp}"]`) });
  await row.locator('input[name="nameEn"]').fill(`City ${stamp} X`);
  await row.locator('button[type="submit"]').click();
  await page.reload();
  await expect(page.locator(`input[name="nameEn"][value="City ${stamp} X"]`)).toBeVisible();
});

test("creates and ends a featured subscription", async ({ page }) => {
  await login(page);
  await page.goto("/admin/featured");
  const form = page.locator('form:has(select[name="cookId"])');
  const opts = await form.locator('select[name="cookId"] option:not([disabled])').count();
  expect(opts).toBeGreaterThan(0);
  const before = await page.locator("tbody tr").count();
  await form.locator('select[name="cookId"]').selectOption({ index: 1 });
  // the free ad asks for a confirmation first: a window saying a cash payment of 0 is recorded
  await form.locator('button[type="button"]').click();
  await expect(page.locator("[role=dialog]")).toBeVisible();
  await page.locator("[role=dialog] .stack button").first().click(); // «تأكيد الإنشاء»
  await expect(page.locator("tbody tr")).toHaveCount(before + 1, { timeout: 30_000 });
  const ids = (await page.locator("tbody tr td.n").allInnerTexts()).map((x) => Number(x.replace(/\D/g, ""))).filter(Boolean);
  const newId = Math.max(...ids);
  const row = page.locator("tbody tr", { has: page.locator("td.n", { hasText: new RegExp(`^#${newId}$`) }) });
  await row.locator("button", { hasText: /إنهاء|End/ }).first().click();
  await page.locator('[role=dialog] button[type="submit"]').click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0, { timeout: 30_000 });
  await page.reload();
  await expect(page.locator("tbody tr", { has: page.locator("td.n", { hasText: new RegExp(`^#${newId}$`) }) })).not.toContainText(/نشط|Active/);
});

test("suspends and reactivates a customer", async ({ page }) => {
  await login(page);
  await page.goto("/admin/accounts?kind=customer&q=");
  const row = page.locator('tr[data-kind="customer"]').first();
  const id = await row.getAttribute("data-id");
  const sel = `tr[data-kind="customer"][data-id="${id}"]`;
  await page.locator(sel).locator("button.btn").first().click();
  // The suspension reason is required and is sent to the account
  await page.locator("[role=dialog] textarea").fill("E2E test: suspension and reactivation");
  await page.locator('[role=dialog] button[type="submit"]').click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0, { timeout: 30_000 });
  await page.reload();
  await expect(page.locator(sel + " button.g")).toBeVisible();
  await page.locator(sel + " button.g").click();
  await page.locator('[role=dialog] button[type="submit"]').click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0, { timeout: 30_000 });
  await page.reload();
  await expect(page.locator(sel + " button.g")).toHaveCount(0);
});

test("the series CSV route returns text/csv", async ({ page }) => {
  await login(page);
  const res = await page.request.get("/admin/reports/csv?table=series&from=2026-01-01&to=2026-12-31");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("text/csv");
});

test("downloads a CSV of the report", async ({ page }) => {
  await login(page);
  await page.goto("/admin/reports");
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator('a[data-csv="series"]').click()]);
  expect(download.suggestedFilename()).toMatch(/^homebite-series-.*\.csv$/);
  const path = await download.path();
  expect(path).toBeTruthy();
});

test("the CSV route refuses anonymous requests", async ({ request }) => {
  // A visitor without a session is sent to the admin login page (no file)
  const res = await request.get("/admin/reports/csv?table=cooks", { maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"] ?? "").toContain("/admin/login");
});
