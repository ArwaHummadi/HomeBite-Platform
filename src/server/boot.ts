// Startup of the two Node processes (server.ts and src/worker/index.ts). Import it first, right
// after node-env. It is never part of the Next.js bundles (it writes process.env.NODE_ENV).
//   1. loads .env;
//   2. decides how Next.js runs: --development / --production flags from the npm scripts, otherwise
//      development for APP_ENV=development and a production build for test and production;
//   3. runs the startup safety check (src/server/env.ts) and stops the process on any error.
import "dotenv/config";
import { checkEnvironment, resolveAppEnv } from "./env";

const env = process.env as Record<string, string | undefined>;
const args = process.argv.slice(2);
if (args.includes("--production")) env.NODE_ENV = "production";
else if (args.includes("--development")) env.NODE_ENV = "development";
else if (!env.NODE_ENV) env.NODE_ENV = resolveAppEnv(env) === "development" ? "development" : "production";

const who = /[\\/]worker[\\/]/.test(process.argv[1] ?? "") ? "worker" : "web";
const report = checkEnvironment(env);

function box(title: string, lines: string[]): string {
  const body = lines.map((l) => `  - ${l}`).join("\n");
  return `\n[${who}] ${title}\n${body}\n`;
}

if (report.errors.length) {
  console.error(box(`HomeBite cannot start (APP_ENV=${report.appEnv}). Fix these settings in .env or the service variables:`, report.errors));
  if (report.warnings.length) console.error(box("Also note:", report.warnings));
  process.exit(1);
}
if (report.warnings.length) console.warn(box(`APP_ENV=${report.appEnv}: please note`, report.warnings));
console.log(`[${who}] APP_ENV=${report.appEnv}, Next.js ${env.NODE_ENV === "production" ? "production build" : "development server"}`);

export {};
