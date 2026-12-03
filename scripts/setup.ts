// One-command local setup: .env, database container, migrations and demo seed.
import { execSync, spawnSync } from "node:child_process";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const run = (cmd: string) => {
  console.log(`\n$ ${cmd}`);
  execSync(cmd, { stdio: "inherit", cwd: root, env: process.env });
};

run("npx tsx scripts/create-env.ts");

const docker = spawnSync("docker", ["info"], { stdio: "ignore" });
if (docker.status === 0) {
  run("docker compose up -d db");
  process.stdout.write("[db] waiting for PostgreSQL ");
  for (let i = 0; i < 40; i++) {
    const ok = spawnSync("docker", ["exec", "homebite-db", "pg_isready", "-U", "homebite", "-d", "homebite"], { stdio: "ignore" });
    if (ok.status === 0) break;
    process.stdout.write(".");
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
  }
  console.log(" ready");
} else {
  console.log(
    "\n[db] Docker is not running. Either start Docker Desktop and run `npm run setup` again,\n" +
      "     or run `npm run db:embedded` in another terminal and set DATABASE_URL in .env to\n" +
      "     postgresql://homebite:homebite@127.0.0.1:5433/homebite, then run `npm run setup` again.",
  );
  process.exit(1);
}

run("npx prisma migrate deploy");
run("npx tsx prisma/seed.ts");
console.log("\nHomeBite is ready. Start it with: npm run dev  (then open http://localhost:3100)");
