# HomeBite

HomeBite is a web platform that connects home cooks (الأسر المنتجة) with customers and drivers.
Customers order meals from cooks near them, drivers deliver the orders, and an administrator
manages the platform.

This is our graduation project. The Arabic guide is in `README-ar.md`.

## Built with

- Next.js 15, React and TypeScript
- PostgreSQL database with Prisma
- Docker to run the database

## How to run

1. Install Node.js 20 or newer from https://nodejs.org
2. Install Docker Desktop from https://www.docker.com/products/docker-desktop and open it.
3. Run these commands:

```bash
git clone https://github.com/ArwaHummadi/HomeBite-Platform.git
cd HomeBite-Platform
npm install
npm run setup
npm run dev
```

4. Open http://localhost:3100 in the browser.

`npm run setup` is only needed the first time. It creates the `.env` file, starts the database,
creates the tables and adds sample data.

The website has four sides:

| Side | Address |
|---|---|
| Customer | http://localhost:3100 |
| Cook | http://localhost:3100/cook |
| Driver | http://localhost:3100/driver |
| Administrator | http://localhost:3100/admin |

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Start the website |
| `npm run build` then `npm start` | Build the website and start it |
| `npm run db:up` | Start the database |
| `npm run db:down` | Stop the database |
| `npm run db:reset` | Delete the data and add the sample data again |
| `npm test` | Run the tests |

## Project structure

```
prisma/
  schema.prisma        the tables
  migrations/          SQL that creates the tables
  seed.ts              adds the sample data
  seed/data.ts         the cities and the sample data
src/
  app/                 the pages of the website
  app/(customer)/      customer pages (home, cart, checkout, orders, packages)
  app/cook/            cook pages (menu, orders, hours, packages, reports)
  app/driver/          driver pages (offers, deliveries, wallet)
  app/admin/           administrator pages (approvals, orders, refunds, settings)
  app/api/             addresses the pages call in the background
  components/          parts of pages used in more than one place (forms, buttons, navigation)
  components/customer/ the cart, the menu list, the address picker and other customer parts
  components/cook/     parts of the cook pages
  components/driver/   parts of the driver pages
  components/admin/    parts of the administrator pages
  domain/              the rules of the platform (settings, statuses, fees, limits)
  i18n/                the Arabic and English texts
  lib/                 small helpers (money, time, validation)
  server/              sign-in, sessions, e-mail, file storage and the database connection
  server/providers/    e-mail, file storage and payment, each one can be changed in .env
  server/services/     the code that reads and writes the data (orders, payments, refunds, ...)
  worker/              the worker: jobs that run in the background
tests/unit/            unit tests
tests/e2e/             end-to-end tests
scripts/setup.ts       the npm run setup command
server.ts              starts the website
public/                the logo and the fonts
sample-images/         pictures for the sample kitchens and meals
docker-compose.yml     the database server (PostgreSQL in Docker)
Dockerfile             builds the website for a server
.env.example           example settings; copied to .env on your computer
```
