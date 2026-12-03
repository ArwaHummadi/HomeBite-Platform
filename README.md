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

## Folders

```
src/app/          the pages
src/components/   parts used inside the pages
src/server/       sign-in, database and the code that reads and writes the data
src/domain/       the rules of the platform (fees, statuses, limits)
src/i18n/         the Arabic and English texts
src/worker/       jobs that run in the background
prisma/           the database tables and the sample data
sample-images/    pictures used by the sample data
public/           the logo and the fonts
scripts/          the setup commands
tests/            the tests
```
