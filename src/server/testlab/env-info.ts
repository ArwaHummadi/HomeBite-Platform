// The Test Lab's environment bar: APP_ENV, the database (name and host, never the password) and the
// build time, so a screenshot always says which site it comes from.
import { statSync } from "node:fs";
import path from "node:path";
import { appEnv, type AppEnv } from "@/server/env";
import { labKey } from "./guard";
import { labKeyRequired } from "./access";

export interface LabEnvInfo {
  appEnv: AppEnv;
  nodeEnv: string;
  /** database name and host from DATABASE_URL */
  database: string;
  /** "build <ISO time>" for a production build, "dev server since <ISO time>" in development */
  build: string;
  commit: string | null;
  keyRequired: boolean;
}

function databaseLabel(url: string | undefined): string {
  if (!url) return "(DATABASE_URL not set)";
  try {
    const u = new URL(url);
    const name = decodeURIComponent(u.pathname.replace(/^\//, "")) || "(no name)";
    return `${name} @ ${u.hostname}${u.port ? `:${u.port}` : ""}`;
  } catch {
    return "(unreadable DATABASE_URL)";
  }
}

function buildLabel(): string {
  if (process.env.NODE_ENV === "production") {
    try {
      // next build writes .next/BUILD_ID at the end of every build
      return `build ${statSync(path.join(process.cwd(), ".next", "BUILD_ID")).mtime.toISOString()}`;
    } catch {
      return "build time unknown";
    }
  }
  return `dev server since ${new Date(Date.now() - process.uptime() * 1000).toISOString()}`;
}

export function labEnvInfo(): LabEnvInfo {
  const env = appEnv();
  const commit = (process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.GIT_COMMIT ?? "").trim();
  return {
    appEnv: env,
    nodeEnv: process.env.NODE_ENV ?? "",
    database: databaseLabel(process.env.DATABASE_URL),
    build: buildLabel(),
    commit: commit ? commit.slice(0, 7) : null,
    keyRequired: labKeyRequired(env, labKey()),
  };
}
