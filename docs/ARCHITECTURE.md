# HomeBite — implementation architecture

This document explains how the code of HomeBite is organised. Please read it before adding a file.
What the website does comes from our requirements (Deliverable 2) and our design (Deliverable 3).
The choices we made while building are listed at the end of this file.

## Stack (fixed by D3)

Next.js 15 (App Router, React 19, TypeScript) on Node 22 · PostgreSQL 17 + Prisma 6 ·
iron-session (one cookie per portal) · bcryptjs · Zod · `ws` WebSocket hub on the same port ·
node-cron / setInterval jobs worker · providers: payment (built-in page or Moyasar), mail (files or
Resend), storage (local folder or Cloudflare R2). No Tailwind: the stylesheet is the D3 CSS.

## Folder map

```
server.ts                     custom server: Next + WebSocket hub (/ws)
prisma/schema.prisma          24 ERD tables (ERD v2) + 3 tool_ tables (+ deltas below), snake_case names via @map
prisma/seed.ts                demo data (Jubail) — see "Seed"
scripts/                      ensure-env, setup, embedded-postgres
src/app/                      routes (see "Routes")
  layout.tsx                  <html lang dir> from the hb_lang cookie; imports globals.css
  globals.css                 D3 styles + app shells (.app-phone / .app-desk) + form additions
src/components/               ui.tsx (Btn, Chip, Field, Input, Money, Stars, Kpi…), icons.tsx,
                              LiveClient.tsx (WebSocket/polling), LocationPicker.tsx, LangSwitch.tsx
src/i18n/                     config.ts, server.ts (getT), client.tsx (useT), messages/<portal>.ts
src/lib/                      pure helpers: geo, money, time, validation, slug, pin
src/domain/                   pure business rules: settings, fee, capacity, wallet, waves, names,
                              packages, lists (allergies, categories), statuses
src/server/                   db.ts, session.ts, auth.ts, audit.ts, settings.ts, events.ts, ws.ts
src/server/providers/         payment/ mail/ storage/  (swappable, chosen by env)
src/server/services/          all database writes live here (see "Services")
src/worker/index.ts           the jobs worker
tests/unit, tests/e2e         Vitest (domain), Playwright (two D3 use cases)
data/                         runtime files, git-ignored: uploads/, mail/, audit/, logs/
seed-assets/                  logos and meal photos copied into data/uploads by the seed
```

## Conventions

* **Server first.** Pages are Server Components that read through services. Mutations are Server
  Actions in `actions.ts` next to the page (`"use server"`), validated with Zod, calling a service.
  Client Components only where interaction needs it (cart, calendar, chat, location, toggles).
* **Every action re-checks the session** with `requireCustomer()/requireApprovedCook()/
  requireApprovedDriver()/requireAdmin()` from `src/server/auth.ts` and re-checks ownership of the
  record it touches. Never trust ids from the browser without a `where: { id, customerId }` style
  check.
* **Money and rules are computed on the server** from `getSettings()`; amounts are frozen in the
  order at placement (rule 28). Use `src/domain/*` pure functions; never re-implement a rule inline.
* **Multi-table writes run in one `prisma.$transaction`** (D3 3.4): placing an order, buying a
  package, accepting an offer, delivering, refunds, payouts.
* **Decimal columns** come back as `Prisma.Decimal`; convert with `toNumber()` / `fmtAmount()`
  from `src/lib/money.ts` before arithmetic or display. Write numbers (Prisma accepts them).
* **Dates**: `@db.Date` columns are UTC-midnight `Date`s; use `dateOnly()` / `toDbDate()` from
  `src/lib/time.ts`. Business days are Riyadh days: `riyadhDateString()`. Times of day are
  `"HH:MM"` strings. Weekday 0 = Sunday.
* **i18n**: every visible string goes through `t("key")`. Common keys are in
  `src/i18n/messages/common.ts`; each portal has its own table (`customer.ts`, `cook.ts`,
  `driver.ts`, `admin.ts`) with keys prefixed by the portal (`cust.`, `cook.`, `drv.`, `adm.`).
  Server: `const { t, locale } = await getT(customerMessages)`. Client: wrap in
  `<I18nProvider locale messages={pickLocale({...common, ...customerMessages}, locale)}>` once in
  the portal layout and call `useT()`. User-entered content is shown as typed. Western digits
  everywhere (`fmtAmount`, `fmtDate` already do this).
* **Styling**: use the D3 class names from `globals.css` (`glass`, `card`, `btn g`, `chip gr`,
  `seg`, `field`/`in`, `list`/`li`, `tbl`, `kpi`, `ord`/`odet`, `calg`, `sheet`, `bub`…). Phone
  portals render inside `.app-phone` (`PhoneShell`): the window itself scrolls, the `.topbar` is
  sticky and the `.tabbar` is docked to the bottom with the safe area; floating bars and sheets are
  portalled with `Overlay`. Desktop portals render inside `.app-desk` with `.side` + `.main`. Do not add CSS
  frameworks; small page-specific styles go in a `page.module.css` only when a D3 class is missing.
* **Images**: plain `<img>`; URLs come from `fileUrl(key)` (`src/server/providers/storage`).
* **Audit**: call `audit({...})` from `src/server/audit.ts` for logins, approvals, suspensions,
  refunds, payouts, adjustments, setting changes (D3 3.3 table). Business events are the ERD
  timestamps themselves.
* **Live updates**: after a mutation that others should see, `publish({type, rooms, data})` from
  `src/server/events.ts`. Pages that must update live render `<LiveClient rooms types />`.
* **Errors**: services throw `ServiceError(code)` (see `src/server/services/errors.ts`); actions
  catch it and return `{ error: code }` to the form; the page maps codes to `t("err.<code>")`.
* **Comments**: short, in English, explain the rule and cite its source (`// D2 I.5 step 8`).

## Portals and routes

Four portals, four account tables, four session cookies (`hb_customer`, `hb_cook`, `hb_driver`,
`hb_admin`). The same e-mail may exist once per table.

### Customer (`/`, phone-first, tab bar: الرئيسية · طلباتي · الباقات · المحادثات · حسابي)

| Route | D3 | Content |
|---|---|---|
| `/` | 01, 02, 1-10..1-13 | Browse: address picker (saved addresses / locate me / pickup), search by kitchen or dish, category pills, list sorted nearest with featured first, closed cooks shown but not orderable. Visitors browse from "locate me". |
| `/cooks/[slug]` | 03, 3-1..3-3, 1-14, 1-15 | Kitchen page: tabs menu / packages / ratings, add to cart (one cook per cart, conflict sheet), allergy flags, chat button. |
| `/cart` | 04, 1-17, 3-4 | Cart (localStorage, key `hb_cart`), delivery or pickup, scheduled day + window, notes. |
| `/checkout` | 06, 1-18, 1-21, 3-5 | Login required (redirect back). Address choice recomputes the fee; totals; card or cash; place order. |
| `/pay/[paymentId]` | 1-19, 3-6 | Payment page (provider). Shared by orders, packages, featured ads. |
| `/orders`, `/orders/[id]` | 07, 4-1..4-5, 4-7 | My orders (active / previous), detail with PIN, timeline, cancel while pending, switch to pickup when no driver, call driver (`tel:`) while on_the_way, "wait or cancel" prompt after `order_pending_prompt_minutes`. |
| `/orders/[id]/chat` | 4-6 | Chat with the driver (open from assignment, read-only after delivered/cancelled). |
| `/orders/[id]/rate` | 4-8, 4-9 | Rate cook and driver once each. |
| `/packages`, `/packages/[purchaseId]` | 08, 2-7..2-12 | My packages, calendar (current + next month), book a day (window + meal), reschedule/cancel before cut-off. |
| `/packages/buy/[packageId]` | 1-14 | Buy: «كلها توصيل» (address + fees) or «كلها استلام» (no fee), totals update at once, pay. |
| `/chats`, `/chats/[cookId]` | 5-2, 1-16 | Chats with cooks (any time). |
| `/notifications` | 5-1 | Derived notifications; opening marks seen. |
| `/account`, `/account/addresses` | 5-3, 5-4 | Profile, allergies, dietary notes, language, addresses CRUD, logout. |
| `/login`, `/register`, `/forgot-password`, `/reset-password/[token]` | 05, 5-5 | Auth. |

### Home cook (`/cook`, desktop-first, sidebar: لوحة المعلومات · الطلبات · تقويم الإنتاج · المنيو · الباقات · ساعات العمل · المحفظة · التقارير · المحادثات · الإعلانات المميزة · الإعدادات)

`/cook/login`, `/cook/register` (kitchen name, bio, city, permit upload, location), `/cook/pending`
(not yet approved), `/cook` (dashboard: today's numbers, new orders, capacity), `/cook/orders`
(+ `[id]`: accept/reject, ready, pickup PIN entry), `/cook/calendar` (+ `[date]`: preparation list
per window, close day, capacity override), `/cook/menu` (+ `new`, `[id]`: meal CRUD, weekdays,
allergens, photo, available today, active), `/cook/packages` (+ `new`, `[id]`), `/cook/hours`
(working hours, open-now toggle, capacity, auto-accept, cut-off), `/cook/wallet` (balance,
history, payouts), `/cook/reports` (period filters, sales, top meals, orders by status, ratings,
CSV export), `/cook/chats` (+ `[customerId]`), `/cook/featured` (buy 1–4 weeks, history),
`/cook/settings` (profile, logo, location, password, language), `/cook/ratings`, `/cook/notifications`.

### Driver (`/driver`, phone-first, tab bar: العروض · المجدولة · المحفظة · المحادثات · حسابي)

`/driver/login`, `/driver/register` (vehicle, plate, three documents), `/driver/pending`,
`/driver` (availability toggle, live location sender, instant offers with countdown, current
delivery card), `/driver/orders/[id]` (maps links to cook then customer, collected, PIN entry),
`/driver/orders/[id]/chat`, `/driver/scheduled` (coming days grouped cook/day/window; claim
orders one at a time; my claimed list), `/driver/wallet`, `/driver/chats`,
`/driver/account`, `/driver/notifications`, `/driver/history`.

### Administrator (`/admin`, desktop-first, sidebar: لوحة التحكم · الموافقات · الطلبات · الاسترداد والتعويضات · التسوية والتحويلات · التقارير · الإعلانات المميزة · الحسابات · إعدادات المنصة)

`/admin/login` (no registration), `/admin` (dashboard), `/admin/approvals` (documents via signed
links, approve/reject with reason), `/admin/orders` (filters day/cook/driver/status/type, detail),
`/admin/refunds` (approve pending refunds → provider → succeeded/failed; record compensation;
manual adjustment), `/admin/settlement` (per cook/driver: period orders, gross, deductions, cash,
balance; record payout with transfer reference; history), `/admin/reports` (platform reports with
period filters and CSV), `/admin/featured` (list, create, end), `/admin/accounts` (search all four
types, suspend/reactivate), `/admin/settings` (every key of `SETTING_DEFS`, grouped), `/admin/cities`
(add/edit cities), `/admin/audit` (read the audit log).

### Shared

`/dev/mail` (viewer of the kept test mailbox, `MAIL_PROVIDER=inbox`; only when `APP_ENV=development`, 404 otherwise; in test the Test Lab MAIL tab shows it), `/files/[...key]`,
`/api/health`, `/api/locale`, `/api/driver/location` (POST), `/api/payments/moyasar/callback`,
`/api/payments/moyasar/webhook`, `/api/chat/[thread]` (GET polling fallback).

## Services (src/server/services)

All functions take plain ids/numbers and return plain objects (Decimals converted). They throw
`ServiceError` codes: `not_found`, `forbidden`, `invalid_state`, `capacity_full`, `cook_closed`,
`out_of_radius`, `lead_time`, `cutoff_passed`, `no_credit`, `meal_unavailable`, `quantity_used`,
`bad_pin`, `already_rated`, `payment_pending`, `amount_exceeds`, `validation`.

```
accounts.ts    registerCustomer(data) / registerCook(data+files) / registerDriver(data+files),
               updateProfile(portal,id,data), addresses CRUD (customer), approveAccount(kind,id,adminId),
               rejectAccount(kind,id,adminId,reason), setAccountStatus(kind,id,status,adminId), searchAccounts(q)
browse.ts      listCooks({lat,lng,query,category,sort}) within radius, featured first, with distance,
               openNow (working hours + manual toggle), ratings; getCookPage(slug, customer?)
cart/checkout  quoteOrder({customerId?, cookId, items, fulfillment, addressId?, scheduledDate?, window?})
               -> subtotal, distanceKm, deliveryFee, commission, total, prepMinutes, allergyFlags, errors
orders.ts      placeOrder(customerId, quoteInput, {paymentMethod, notes}) -> {orderId, paymentId, redirectUrl?}
               acceptOrder(cookId, orderId) / rejectOrder(cookId, orderId, reason) / markReady(cookId, orderId)
               confirmPickup(cookId, orderId, pin) / collectOrder(driverId, orderId) / deliverOrder(driverId, orderId, pin)
               cancelOrder(customerId, orderId) / switchToPickup(customerId, orderId)
               listCustomerOrders(customerId, scope) / getOrderForCustomer / getOrderForCook / getOrderForDriver / adminListOrders(filters)
payments.ts    createPayment({orderId | purchaseId | featured}) (inside the placing transaction; a featured payment is created first, the subscription after it),
               startCardPayment(paymentId, returnUrl) -> redirectUrl, completeMockPayment(paymentId, card),
               markPaymentPaid(paymentId, {cardType,last4,reference}) idempotent -> triggers onPaid (order confirm,
               purchase activate, featured activate), expireUnpaid()
dispatch.ts    startDispatch(orderId) (first wave), respondToOffer(driverId, offerId, accept) atomic,
               tick() for the worker: expire offers, next wave, restart cycle after timeout,
               notify customer+cook once per cycle; claimOrder(driverId, orderId) (one order at a time, no trips),
               listScheduledForDriver(driverId) -> groups + my claimed orders, listOffersForDriver(driverId),
               countOffersForDriver, withdrawDriverOffers(driverId), previewWave(orderId) (Test Lab),
               noDriverYetFor(orderIds). Offer rules (radius, freshness, max active deliveries) are pure in
               src/domain/dispatch-rules.ts + waves.ts; a wave runs in a transaction that locks the order row
availability.ts setAvailability(driverId, on), markLoggedOut / clearLoggedOut, applyLogoutGrace(now) (worker)
vehicles.ts    plateTaken(plate, exceptId?), getDriverVehicle, adminUpdateVehicle(adminId, driverId, data)
packages.ts    cook package CRUD; buyPackage(customerId, packageId, fulfillment, addressId?) -> paymentId;
               calendar(purchaseId, customerId) -> days with state; bookDay(purchaseId, date, window, mealId);
               rescheduleBooking / cancelBooking (cut-off); creditCookIfDue(purchaseId) (first acceptance or
               package_unbooked_credit_days); expirePackages(); warnExpiring()
               packageBuyOptions (all-delivery per address / all-pickup); bookDay(..., {method,
               addressId}) and switchPackageDay(customerId, orderId, to, addressId?) until the change cut-off;
               a delivery day of a pickup package gets one card PAYMENT on the package order (rule 20
               exception), dispatched only once paid (deliveryReleasedWhere / deliveryReleasable);
               dayFeePaid (markPaymentPaid), revertUnpaidDayFee (expireUnpaid: back to pickup),
               settleDayFee (refund or drop on cancel / reject / back to pickup); rules in domain/package-day.ts
wallet.ts      balance(party,id), history, recordDeliveryTransactions(tx, order), recordPayout(adminId, party, id, amount, ref),
               recordAdjustment(adminId, party, id, amount, description), recordCompensation(adminId, refundId, party, id, amount)
refunds.ts     createPendingRefund(paymentId, amount, reason, {orderId?, purchaseId?, orderItemId?}) (system or admin),
               approveRefund(adminId, refundId) -> provider.refund -> succeeded/failed, payment status derived
notifications.ts listNotifications(role, id) derived from data; markSeen(role, id); notify(role, id, kind, data) =
               e-mail via templates + publish() live event
chat.ts        threadsForCustomer / threadsForCook / threadsForDriver, messages(thread), sendMessage(sender, thread, body)
               (driver thread only inside an order, open from assignment until delivered/cancelled), markRead,
               unread e-mail alert (email_sent)
ratings.ts     rateOrder(customerId, orderId, {cookStars, cookComment, driverStars, driverComment}) once each; recompute avg
reports.ts     cookReport(cookId, range), adminReport(range), toCsv(rows)
featured.ts    buyFeatured(cookId, weeks) -> paymentId (starts after the cook's running ad); adminCreate(adminId, cookId, start, end) = free ad with a cash payment of 0; adminEnd; nextFeaturedStart; activeFeaturedCookIds()
locations.ts   reportDriverLocation(driverId, lat, lng) (stores only while available or delivering, links the
               orders on the way, publishes `location`), locationTracking(driverId), trackingForCustomer(customerId, orderId)
```

### Exact signatures shared between the pages and the services

```ts
// accounts.ts
registerCustomer(i: { firstName; lastName; email; phone; password; preferredLanguage: "ar"|"en"; allergies?: string[]; dietaryNotes?: string }): Promise<{ id: number }>
registerCook(i: { firstName; lastName; email; phone; password; preferredLanguage; kitchenName; bio; cityId: number; district; latitude: number; longitude: number; mapsLink; permitFile: File; slug?: string }): Promise<{ id: number }>
registerDriver(i: { firstName; lastName; email; phone; password; preferredLanguage; vehicleType; plateNumber; idFile: File; licenseFile: File; registrationFile: File }): Promise<{ id: number }>
// a taken e-mail throws new ServiceError("validation", { field: "email", code: "taken" })

// payments.ts
getPaymentForPayPage(paymentId: number): Promise<{
  id: number; amount: number; status: "pending"|"paid"|"failed"|"partially_refunded"|"refunded"; method: "card"|"cash";
  description: { ar: string; en: string }; target: { kind: "order"|"purchase"|"featured"; id: number };
  payer: { role: "customer"|"cook"; id: number }; returnUrl: string; provider: "mock"|"moyasar";
  moyasar?: ReturnType<typeof moyasarFormConfig>; expired: boolean } | null>
completeMockPayment(paymentId: number, card: { number: string; name: string; expiry: string; cvc: string }): Promise<{ ok: true; redirectUrl: string } | { ok: false; error: "invalid_card"|"already_paid"|"expired"|"not_found" }>
markPaymentPaid(paymentId: number, info: { cardType?: string; last4?: string; reference: string }): Promise<void>  // idempotent
```

`src/i18n/messages/mail.ts` holds the e-mail texts.

## Worker (src/worker/index.ts)

Every 5 s: `dispatch.tick()`, `payments.expireUnpaid()`, pending-order timeout
(`order_response_timeout_minutes` → auto-reject + refund + notify), pending prompt marker.
Every minute: scheduled/package orders reminders (day before), claimed orders due today,
featured subscriptions expiry, drivers unavailable after the logout grace time
(`availability.applyLogoutGrace`), open/closed derivation is computed at read time (no job).
Daily 00:10 Riyadh: expire packages, expiry warnings, package credit after `package_unbooked_credit_days`.
The worker uses the same services; it never duplicates rules.
The jobs are listed once in `src/worker/jobs.ts` (`WORKER_JOBS`); `index.ts` schedules them and the
Test Lab clock runs one of them once (`findJob(name).run(now)`).

## Test Lab (development and test only)

`/testlab` (tabs MAP, DISPATCH, DRIVE, CLOCK) and `/api/testlab/*`. In production every page and route
answers 404 and the root layout does not render the floating launcher. In `test` the passcode
`TESTLAB_KEY` is typed once (sealed, httpOnly, SameSite=Strict cookie `hb_lab`, 12 h; wrong tries are
rate-limited); in development there is no passcode unless `TESTLAB_KEY` is set. Every route handler is
made with `labRoute()` (`src/server/testlab/route.ts`: 404 in production, same-origin JSON for changes,
unlock check, error mapping) and every change writes a `testlab.*` audit row. The tools only call the
real services: `reportDriverLocation` (with an in-memory hold, `src/server/testlab/hold.ts`, that the
phone's points respect), `setAvailability`, `previewWave`, `startDispatch`, `tick`, `stopDispatch`,
`respondToOffer`, `markReady`, `collectOrder`, `deliverOrder` and the worker jobs. Code:
`src/server/testlab/*` (server), `src/components/testlab/*` (UI, tab registry in `registry.tsx`),
`src/lib/route-sim.ts` (simulator step math). Leaflet + OpenStreetMap tiles load on the lab pages only.

## Order life cycle (summary of D2 I.5 / I.6 / I.12)

1. Visitor browses from a located position; login is asked at checkout.
2. `placeOrder` validates radius, capacity, open-now for instant, lead time for scheduled,
   meal availability (weekday + today), computes fee and commission, freezes them, generates
   the PIN, creates ORDER (status pending) + ORDER_ITEMs + PAYMENT in one transaction.
   Cash: order visible to the cook at once. Card: order waits for `markPaymentPaid`; unpaid orders are
   cancelled after `unpaid_order_timeout_minutes` and never shown to the cook.
3. On confirmation: if the cook has auto-accept and capacity allows → preparing (accepted_at) and dispatch
   starts for delivery orders (instant now; scheduled/package only when the cook presses ready).
   Package orders follow the same auto-accept flag.
4. Cook accepts → preparing (+ package credit on the first accepted order of a purchase) / rejects →
   rejected (+ pending refund for card, credit returned for package). Pending orders not answered within
   `order_response_timeout_minutes` are rejected by the worker.
5. Ready → waits for the driver or the customer. Driver collected → on_the_way. PIN → delivered →
   wallet transactions (order_credit, delivery_credit, cash_share) in the same transaction, payment of a
   cash order marked paid.
6. No driver: waves of `offer_wave_size` nearest available drivers, each wave `offer_timeout_seconds`;
   when exhausted, wait one timeout and restart excluding explicit rejecters, notify customer and cook
   once per cycle. The customer may switch to pickup (delivery fee refund for card).
7. Chat customer↔cook any time; customer↔driver from assignment to delivered/cancelled.
8. Ratings after delivery, once for cook and once for driver.

## Schema deltas (vs D2 ERD v2)

ERD v2 (migration `20261128120000_erd_v2`): delivery trips removed (table, enum, `order.trip_id`,
two settings); `first_name` + `last_name` instead of `full_name` in the four account tables (old names split: first word
= first name, the rest = last name, a single word is used for both); `admin_id` in `refund`, `wallet_transaction` and
`platform_setting`; payment status `failed` (set by `expireUnpaid` when the payment time limit runs out; a declined card
keeps `pending`); `refund` has no `order_id` / `purchase_id` (derived from the payment and the order item);
`rating` = one row per side (`rated_side` cook | driver, unique with the order, linked to the order only);
`featured_subscription.payment_id` required and unique (a free ad by the administrator has a cash payment of 0);
`driver.logged_out_at` and `meal.daily_quantity` (nullable). The daily quantity is enforced by the quote (`portionsLeftOn` in `quotes.ts`, rule in `src/domain/daily-quantity.ts`) for the cart, the checkout and the order placement, which locks the kitchen row so two orders cannot take the same last portions.
Three `tool_` tables (`tool_mail`, `tool_audit_log`, `tool_error_log`) sit outside the ERD.

Older deltas, still valid:

* Four account tables: `failed_login_attempts`, `locked_until`, `reset_token_hash`, `reset_token_expires_at`.
* `home_cook`: `slug` (unique, for `/cooks/<slug>`), `logo`, `rejection_reason`, `open_override_at`.
* `driver`: `rejection_reason`. `address`: `is_deleted` (soft delete keeps past orders intact).
* `customer`: `dietary_notes` (D2 I.3 free-text dietary notes).
* `meal`: `unavailable_on` (the date "not available today" applies to, so it resets automatically).
* `package_purchase`: `commission_rate`, `commission_amount`, `distance_km`, `cook_credited_at`,
  `expiry_warned_at`; status gains `pending` (awaiting card payment).
* `order`: `dispatch_state`, `dispatch_cycles`, `no_driver_notified_at`, `reminder_sent_at`, `pending_prompt_at`.
* `payment`: `created_at`. `refund`: `admin_id` nullable (system-created pending refunds), `failure_reason`.
* `delivery_offer`: `cycle`.
* `featured_subscription.status` gains `pending`.
* Time-of-day columns are `VARCHAR(5)` "HH:MM"; the audit log and the test mailbox are in the `tool_` tables.

## Seed (prisma/seed.ts)

Cities (20, Jubail first), every setting with its default, admin نواف السعيد
(`nawaf.alsaeed@homebite.sa`), 8 approved kitchens in Jubail with the D3 names, logos
(`seed-assets/logos`) and meals with photos (`seed-assets/meals`), working hours, packages, 5
customers with addresses (أحمد القحطاني `ahmed.alqahtani@mail.com` …), 6 drivers (خالد الحربي
`khalid.alharbi@mail.com` …) with recent locations, orders in every status across the last weeks
and today, two active package purchases with bookings, refunds (pending and succeeded), wallet
transactions and payouts, one active featured subscription, ratings, chats, one pending cook and
one pending driver for the approvals page. Every account's password is `HomeBite123` (README).

## Choices we made while building

- The database runs in Docker; there is also a database that runs without Docker.
- Payment, e-mail and file storage can each be changed in `.env`. By default the website uses its
  own payment page, keeps the e-mails in a test mailbox and saves uploads in a local folder.
- Arabic is the default language, and every page also has English.
- A visitor can browse without an account; sign-in is asked at checkout.
- Customer and driver pages are made for a phone first; cook and administrator pages for a computer.
- Search is by kitchen or dish. The list shows the nearest kitchens, with featured kitchens first.
- The call button for the driver appears only while the order is on the way.
- Package orders follow the cook's automatic acceptance. The cook is credited at the first accepted
  order of a package, or after `package_unbooked_credit_days` without any booking.
- When no driver accepts, the offers start again, and the customer and the cook are told.
- A scheduled or package order nobody booked is offered to drivers when the cook presses ready.
- Every refund is created as pending and the administrator approves it.
- A pending order has a time limit (a setting), and the customer is asked to wait or cancel.
- A featured place is paid per week, from 1 to 4 weeks.
- An account is locked for a while after too many wrong passwords. A reset link works for a limited time.
- The capacity of a kitchen does not count rejected or cancelled orders.
- The driver chat is open from the moment the driver takes the order until it is delivered.
- Times are in Asia/Riyadh, amounts in SAR with 2 decimals, the week starts on Sunday.
- Each of the four sides has its own session cookie.
- Unit tests use Vitest and end-to-end tests use Playwright.
