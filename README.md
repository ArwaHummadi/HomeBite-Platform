# HomeBite-Platform

Web platform connecting home cooks with customers and drivers.

HomeBite lets home cooks (الأسر المنتجة) sell their meals online. Customers order meals from
cooks near them, drivers deliver the orders, and an administrator manages the platform.
The four sides of the platform are now in this repository: customer, cook, driver and administrator.

A short guide in Arabic is in `README-ar.md`.

## Technology

- Next.js 15 with React and TypeScript
- PostgreSQL 17 database, running in Docker
- Prisma to define the tables and read and write the data

## Run the project on your computer

1. Install Node.js 20 or newer from https://nodejs.org
2. Install Docker Desktop from https://www.docker.com/products/docker-desktop and open it.
3. Download the code and prepare it:

```bash
git clone https://github.com/ArwaHummadi/HomeBite-Platform.git
cd HomeBite-Platform
npm install
npm run setup
npm run dev
```

4. Open http://localhost:3100 in the browser. The home page shows the kitchens near the customer.
   Sign in at `/login` with one of the example customers, or create a new account at `/register`.

`npm run setup` creates the `.env` file, starts the database, creates the tables and adds the
starting data. You only need it the first time (and again if you delete the database).
If you already have the project, run `git pull` and `npm install`, then `npm run setup`.

## The database

The tables follow our ERD (24 tables), plus 3 small helper tables for the test mailbox, the audit
log and the error log. They are written in `prisma/schema.prisma`, and the SQL that creates them is
in `prisma/migrations`. The starting data is added by `prisma/seed.ts`: the cities, the platform
settings, and example accounts, kitchens and meals to try the website with. Every example account
uses the password `HomeBite123`; the seed prints the e-mails when it finishes.

## Accounts

Customers, cooks, drivers and the administrator have separate accounts and separate pages. The
customer account pages are:

| Page | What it does |
|---|---|
| `/register` | Create a customer account |
| `/login` | Sign in |
| `/forgot-password` | Ask for a link to choose a new password |
| `/logout` | Sign out |

The website is in Arabic and English. The texts are in `src/i18n/messages`.

## The customer side

The customer can now do a full order, from choosing a kitchen to paying:

| Page | What it does |
|---|---|
| `/` | Home: the kitchens that deliver to the customer's location, with search and categories |
| `/cooks/[slug]` | The page of one kitchen and its menu |
| `/cart` | The cart: quantities, delivery or self-pickup, now or on a later day |
| `/checkout` | Choose the address and the payment method, then confirm the order |
| `/pay/[paymentId]` | The payment page for card payments |
| `/orders` | The customer's orders |
| `/orders/[id]` | One order: its status, the delivery PIN, the driver card, cancel and rate |
| `/account` | The customer's profile |
| `/account/addresses` | Saved addresses; a new address is chosen on a map |

How an order works:

1. The customer adds meals from one kitchen to the cart and chooses delivery or self-pickup.
2. At checkout the website calculates the delivery fee from the distance and the platform settings.
3. The customer pays by card on the payment page, or chooses cash.
4. The order is sent to the cook, and the customer gets a 4 digit PIN to give to the driver.

To try a card payment use the card number `4111 1111 1111 1111` with any future expiry date and any
3 digits. The number `4000 0000 0000 0002` is refused, to test a failed payment.

## Packages

A cook can sell a package: a number of meals for one price, used over several days. The customer
buys the package once, then books each day from a calendar.

| Page | What it does |
|---|---|
| `/packages` | The packages the customer bought |
| `/packages/buy/[packageId]` | Buy a package from a kitchen |
| `/packages/[purchaseId]` | The calendar of one package: book a day, choose the meal, cancel a day |

## The cook side

Cooks have their own pages under `/cook`. A new cook registers at `/cook/register` and uploads the
documents; the account stays pending until the administrator approves it. To try the pages, sign in
at `/cook/login` with one of the example cooks, for example `khatoon.kitchen@mail.com`.

| Page | What it does |
|---|---|
| `/cook` | Dashboard: open or close the kitchen, today's orders and numbers |
| `/cook/menu` | The meals: add, edit, photo, price, available or not |
| `/cook/hours` | Working hours for each day of the week |
| `/cook/calendar` | The days of the month: close a day or set its capacity |
| `/cook/orders` | The orders: accept, refuse, mark as ready |
| `/cook/packages` | The packages the cook sells |
| `/cook/reports` | Sales by day and by meal, with a CSV download |
| `/cook/wallet` | Earnings after the platform commission |
| `/cook/featured` | Ask for a featured place on the home page |
| `/cook/ratings` | Ratings from customers |
| `/cook/settings` | Kitchen details, location and password |

## The driver side

Drivers have their own pages under `/driver`, made for a phone screen. A new driver registers at
`/driver/register` and waits for the administrator's approval. To try the pages, sign in at
`/driver/login` with one of the example drivers, for example `khalid.alharbi@mail.com`.

| Page | What it does |
|---|---|
| `/driver` | Home: available or not, and the current delivery |
| `/driver/offers` | Delivery offers to accept or refuse |
| `/driver/orders/[id]` | One delivery: the kitchen, the customer, the map link and the PIN entry |
| `/driver/scheduled` | Deliveries booked for a later time |
| `/driver/history` | Past deliveries |
| `/driver/wallet` | Delivery earnings |
| `/driver/account` | The driver's details and password |

When an order is ready, the website offers it to the nearest available drivers first. If nobody
accepts, it offers it to more drivers. The driver's phone sends its location while a delivery is on
the way, so the customer can follow it.

## Chat and notifications

The customer can chat with the cook and with the driver of an order. Each side has a chats page
(`/chats`, `/cook/chats`, `/driver/chats`) and a notifications page (`/notifications`,
`/cook/notifications`, `/driver/notifications`). New messages and order updates appear without
refreshing the page.

## The worker

Some jobs do not belong to a page: sending the next round of driver offers, cancelling an order
nobody accepted in time, reminders, and ending a package when its time is over. A second small
program, the worker (`src/worker`), does these jobs. `npm run dev` starts the website and the worker
together.

## Testing tools

These tools exist only on our computers, never on a real website:

- `/dev/mail` shows the e-mails the website would send (for example the password reset link), so no
  real e-mail is needed.
- `/testlab` is the Test Lab. From it we can sign in as any example account, move the example
  drivers on a map, offer an order to drivers, skip a waiting time, see the e-mails and the card
  payments, and start again with fresh example data.

## The administrator side

The administrator signs in at `/admin/login`. There is no registration page for administrators; the
example administrator is `nawaf.alsaeed@homebite.sa`.

| Page | What it does |
|---|---|
| `/admin` | Dashboard: today's numbers and what is waiting |
| `/admin/approvals` | New cooks and drivers: see their documents, approve or reject with a reason |
| `/admin/orders` | All orders, with filters by day, cook, driver, status and type |
| `/admin/refunds` | Approve refunds and record compensations |
| `/admin/settlement` | What the platform owes each cook and driver, and the transfers made |
| `/admin/reports` | Platform reports for a period, with a CSV download |
| `/admin/featured` | The featured places on the home page |
| `/admin/accounts` | Search every account, suspend or reactivate it |
| `/admin/settings` | The platform settings |
| `/admin/cities` | The cities |
| `/admin/audit` | The audit log: who did what and when |

Every number of the platform (commission, delivery fee, distances, waiting times, package validity)
is a setting the administrator can change at `/admin/settings`. The code does not fix any of them.

## Tests

| Command | What it does |
|---|---|
| `npm test` | Unit tests of the rules of the platform (fees, capacity, packages, driver offers, sessions) |
| `npm run test:e2e` | End-to-end tests in a real browser: they open the pages of the four sides |
| `npm run typecheck` | Checks the TypeScript types |

The end-to-end tests need the website running (`npm run dev`) with the example data, and they use
Microsoft Edge. Some of them change the example data, so run `npm run db:reset` after them.

## More documents

- `docs/ARCHITECTURE.md` explains how the code is organised, the pages of each side, the services,
  the life of an order and the small differences between the database and our ERD.
- `docs/ARABIC-STYLE.md` has the rules we follow for the Arabic texts of the website.

## Putting the website online

The `Dockerfile` builds the website. `railway.json` and `railway.worker.json` are for Railway: one
service for the website and one for the worker, with a PostgreSQL database. The settings of
`.env.example` are added as variables of the services. On a real website `APP_ENV` is `production`,
and then the testing tools do not exist.

## Database commands

| Command | What it does |
|---|---|
| `npm run db:up` | Start the database |
| `npm run db:down` | Stop the database (the data stays) |
| `npm run db:migrate` | Create any missing tables |
| `npm run db:seed` | Add the starting data again |
| `npm run db:reset` | Delete everything and start again with the starting data |
| `npm run db:studio` | Open Prisma Studio in the browser to see the tables and their rows |

## Project structure

```
prisma/
  schema.prisma        the tables
  migrations/          SQL that creates the tables
  seed.ts              adds the starting data
  seed/data.ts         the cities and the example data
scripts/setup.ts       the npm run setup command
server.ts              starts the website
src/worker/            the worker: jobs that run in the background
tests/unit/            unit tests
tests/e2e/             end-to-end tests
docs/                  more documents about the code
Dockerfile             builds the website for a server
src/
  app/                 the pages of the website
  components/          parts of pages used in more than one place (forms, buttons, navigation)
  components/customer/ the cart, the menu list, the address picker and other customer parts
  components/cook/     parts of the cook pages (registration steps, switches, PIN entry)
  components/driver/   parts of the driver pages (offers, location sharing, PIN entry)
  components/testlab/  the Test Lab screens
  components/admin/    parts of the administrator pages
  domain/              the rules of the platform (settings, statuses, fees, limits)
  i18n/                the Arabic and English texts
  lib/                 small helpers (money, time, validation)
  server/              sign-in, sessions, e-mail, file storage and the database connection
  server/providers/    e-mail, file storage and payment, each one can be changed in .env
  server/services/     the code that reads and writes the data (orders, payments, refunds, ...)
public/                the logo and the fonts
seed-assets/           example pictures for the kitchens and meals
docker-compose.yml     the database server (PostgreSQL in Docker)
.env.example           example settings; copied to .env on your computer
```
