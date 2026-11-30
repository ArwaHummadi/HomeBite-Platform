// Fallback when Docker is not available: runs PostgreSQL from the embedded-postgres
// package on port 5433. Keep this terminal open; in a second terminal set
// DATABASE_URL=postgresql://homebite:homebite@127.0.0.1:5433/homebite in .env and run
// `npm run db:migrate && npm run db:seed && npm run dev`.
import path from "node:path";
import EmbeddedPostgres from "embedded-postgres";

async function main() {
  const dataDir = path.resolve(__dirname, "..", "data", "embedded-postgres");
  const pg = new EmbeddedPostgres({
    databaseDir: dataDir,
    user: "homebite",
    password: "homebite",
    port: 5433,
    persistent: true,
  });
  const fs = await import("node:fs");
  if (!fs.existsSync(path.join(dataDir, "PG_VERSION"))) {
    console.log("[db] initialising embedded PostgreSQL in", dataDir);
    await pg.initialise();
  }
  await pg.start();
  try {
    await pg.createDatabase("homebite");
  } catch {
    /* already exists */
  }
  console.log("[db] embedded PostgreSQL listening on 127.0.0.1:5433");
  console.log("[db] DATABASE_URL=postgresql://homebite:homebite@127.0.0.1:5433/homebite");
  const stop = async () => {
    console.log("\n[db] stopping");
    await pg.stop();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
