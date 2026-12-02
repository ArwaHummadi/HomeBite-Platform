// Jobs worker (ARCHITECTURE "Worker", D3 technology table). Runs beside the web process and uses
// the same services, so no rule is duplicated here. The jobs themselves are listed in
// src/worker/jobs.ts (also used by the Test Lab clock to run one job once):
//   every 5 s   dispatch waves, unpaid card payments, cook response timeout
//   every 60 s  day-before reminders, featured expiry, purchase completion, drivers unavailable
//               after the logout grace time
//   00:10 Riyadh (daily)  package expiry, expiry warnings, credit of unbooked packages
import "@/server/boot"; // keep first: .env, NODE_ENV and the startup check
import { schedule } from "node-cron";
import { prisma } from "@/server/db";
import { ensureSettings } from "@/server/settings";
import { logError } from "@/server/audit";
import { jobsOf, type WorkerJob } from "./jobs";

const FAST_MS = 5_000;
const MINUTE_MS = 60_000;

function log(job: string, detail: string): void {
  console.log(`[worker] ${new Date().toISOString()} ${job}: ${detail}`);
}

/** Runs a job and reports what it did; a failing job never stops the loop. */
async function step(job: WorkerJob, now: Date): Promise<void> {
  try {
    const d = await job.run(now);
    if (d) log(job.name, d);
  } catch (err) {
    logError(`worker.${job.name}`, err);
  }
}

let fastBusy = false;
async function fastLoop(): Promise<void> {
  if (fastBusy) return; // never overlap a slow run
  fastBusy = true;
  try {
    const now = new Date();
    for (const job of jobsOf("fast")) await step(job, now);
  } finally {
    fastBusy = false;
  }
}

let minuteBusy = false;
async function minuteLoop(): Promise<void> {
  if (minuteBusy) return;
  minuteBusy = true;
  try {
    const now = new Date();
    for (const job of jobsOf("minute")) await step(job, now);
  } finally {
    minuteBusy = false;
  }
}

async function dailyJobs(): Promise<void> {
  const now = new Date();
  for (const job of jobsOf("daily")) await step(job, now);
}

async function main(): Promise<void> {
  await ensureSettings();
  log("start", "settings ensured, scheduling jobs");

  const fast = setInterval(() => void fastLoop(), FAST_MS);
  const minute = setInterval(() => void minuteLoop(), MINUTE_MS);
  const daily = schedule("10 0 * * *", () => void dailyJobs(), { timezone: "Asia/Riyadh" });

  // one pass at start so a restarted worker catches up at once
  await fastLoop();
  await minuteLoop();

  const shutdown = async (signal: string) => {
    log("stop", `${signal} received, shutting down`);
    clearInterval(fast);
    clearInterval(minute);
    await daily.stop();
    const wait = () => new Promise((r) => setTimeout(r, 200));
    for (let i = 0; i < 50 && (fastBusy || minuteBusy); i++) await wait();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logError("worker.main", err);
  process.exit(1);
});
