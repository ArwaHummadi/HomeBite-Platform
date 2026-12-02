// Test Lab "Reset data": reloads the demo seed. prisma/seed.ts runs itself when imported
// (and ends the process), so it cannot be imported safely; it runs as a child process instead
// (npx tsx prisma/seed.ts) and its output is kept here for the lab console to read. One run at a
// time. Refused in production here again, besides labRoute and the seed's own check.
import { spawn } from "node:child_process";
import { appEnv, isProduction } from "@/server/env";
import { invalidateSettings } from "@/server/settings";
import { rateWindow } from "@/server/rate-limit";
import { LabError } from "./errors";
import { labAudit } from "./audit";
import { releaseAllLabHolds } from "./hold";

export const RESET_WORD = "RESET";

export interface ResetState {
  running: boolean;
  startedAt: string | null;
  endedAt: string | null;
  exitCode: number | null;
  /** all output lines so far (the seed prints about 30) */
  lines: string[];
}

const g = globalThis as unknown as { hbLabReset?: ResetState };
const state = (g.hbLabReset ??= { running: false, startedAt: null, endedAt: null, exitCode: null, lines: [] });

export function readReset(since = 0): ResetState & { from: number } {
  return { ...state, lines: state.lines.slice(since), from: since };
}

/** True only when the typed word is exactly RESET. */
export function confirmedWord(word: unknown): boolean {
  return word === RESET_WORD;
}

export async function startReset(word: unknown, withHistory = false): Promise<void> {
  if (isProduction() || appEnv() === "production") throw new LabError("not_found", 404); // asserted again on purpose
  if (!confirmedWord(word)) throw new LabError("type_reset", 400, { hint: `type ${RESET_WORD} in the box` });
  if (state.running) throw new LabError("already_running", 409);
  state.running = true;
  state.startedAt = new Date().toISOString();
  state.endedAt = null;
  state.exitCode = null;
  state.lines = [`$ npx tsx prisma/seed.ts${withHistory ? "" : " --clean"}`];
  await labAudit("reset.start", undefined, { appEnv: appEnv(), withHistory });

  const child = spawn("npx", ["tsx", "prisma/seed.ts"], { cwd: process.cwd(), env: { ...process.env, SEED_HISTORY: withHistory ? "1" : "0" }, shell: true, windowsHide: true });
  let carry = "";
  const take = (chunk: Buffer) => {
    const parts = (carry + chunk.toString("utf8")).split(/\r?\n/);
    carry = parts.pop() ?? "";
    for (const line of parts) if (line.trim()) state.lines.push(line);
  };
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  const finish = (code: number | null, why?: string) => {
    if (!state.running) return;
    if (carry.trim()) state.lines.push(carry);
    if (why) state.lines.push(why);
    state.running = false;
    state.exitCode = code;
    state.endedAt = new Date().toISOString();
    // what the app remembers in memory is stale after a reload of the data
    invalidateSettings();
    rateWindow.clear();
    releaseAllLabHolds();
    state.lines.push(code === 0 ? "done: the demo data is loaded again" : `failed with exit code ${code}`);
    void labAudit("reset.end", undefined, { exitCode: code }).catch(() => undefined);
  };
  child.on("error", (err) => finish(-1, `could not start the seed: ${err.message}`));
  child.on("close", (code) => finish(code));
}
