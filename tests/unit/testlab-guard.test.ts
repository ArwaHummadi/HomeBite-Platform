// The Test Lab server guard: in production every /api/testlab/* route answers 404
// before it reads anything, the lab pages call notFound(), and the location hold is never read.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { labRoute } from "@/server/testlab/route";
import { labHold, releaseAllLabHolds, setLabHold } from "@/server/testlab/hold";

const ROOT = path.resolve(__dirname, "../..");
const API_DIR = path.join(ROOT, "src/app/api/testlab");

function routeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) out.push(...routeFiles(p));
    else if (name === "route.ts") out.push(p);
  }
  return out;
}

const saved = { APP_ENV: process.env.APP_ENV, TESTLAB_KEY: process.env.TESTLAB_KEY };

beforeEach(() => {
  delete process.env.TESTLAB_KEY;
});

afterEach(() => {
  process.env.APP_ENV = saved.APP_ENV;
  if (saved.TESTLAB_KEY === undefined) delete process.env.TESTLAB_KEY;
  else process.env.TESTLAB_KEY = saved.TESTLAB_KEY;
  releaseAllLabHolds();
});

const req = (method: string, url = "http://localhost:3100/api/testlab/map") => new NextRequest(url, { method, headers: method === "GET" ? {} : { "content-type": "application/json", origin: "http://localhost:3100", host: "localhost:3100" }, body: method === "GET" ? undefined : "{}" });

describe("labRoute", () => {
  it("production: 404 and the handler never runs", async () => {
    process.env.APP_ENV = "production";
    const handler = vi.fn(async () => ({}));
    const h = labRoute(handler);
    for (const method of ["GET", "POST", "DELETE"]) {
      const res = await h(req(method), { params: Promise.resolve({}) });
      expect(res.status).toBe(404);
    }
    const unlock = labRoute(handler, { allowLocked: true });
    expect((await unlock(req("POST"), { params: Promise.resolve({}) })).status).toBe(404);
    expect(handler).not.toHaveBeenCalled();
  });

  it("test without TESTLAB_KEY: locked (401 no_key), the handler never runs", async () => {
    process.env.APP_ENV = "test";
    const handler = vi.fn(async () => ({}));
    const res = await labRoute(handler)(req("GET"), { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: "no_key" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("test with a key but no unlock cookie: locked (401)", async () => {
    process.env.APP_ENV = "test";
    process.env.TESTLAB_KEY = "k-123";
    const handler = vi.fn(async () => ({}));
    const res = await labRoute(handler)(req("GET"), { params: Promise.resolve({}) });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ ok: false, error: "locked" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("a change from another site is refused (403) before anything else", async () => {
    process.env.APP_ENV = "development";
    const handler = vi.fn(async () => ({}));
    const bad = new NextRequest("http://localhost:3100/api/testlab/drivers/1", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example", host: "localhost:3100" }, body: "{}" });
    expect((await labRoute(handler)(bad, { params: Promise.resolve({}) })).status).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });

  it("development without a key: the handler runs and its answer is wrapped", async () => {
    process.env.APP_ENV = "development";
    const res = await labRoute(async () => ({ hello: "lab" }))(req("POST"), { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, hello: "lab" });
  });
});

describe("every Test Lab route and page is guarded", () => {
  const files = routeFiles(API_DIR);

  it("finds the routes", () => {
    expect(files.length).toBeGreaterThanOrEqual(8);
  });

  it("each route exports its handlers only through labRoute()", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const exported = [...src.matchAll(/export\s+(?:const|async\s+function|function)\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b(.*)/g)];
      expect(exported.length, path.relative(ROOT, f)).toBeGreaterThan(0);
      for (const m of exported) expect(m[0], `${path.relative(ROOT, f)} ${m[1]}`).toMatch(/=\s*labRoute(<[^>]*>)?\(/);
    }
  });

  it("production: every exported handler of every route answers 404", async () => {
    process.env.APP_ENV = "production";
    for (const f of files) {
      const mod = (await import(f)) as Record<string, unknown>;
      const methods = ["GET", "POST", "DELETE"].filter((m) => typeof mod[m] === "function");
      expect(methods.length, path.relative(ROOT, f)).toBeGreaterThan(0);
      for (const m of methods) {
        const res = await (mod[m] as (r: NextRequest, c: { params: Promise<Record<string, string>> }) => Promise<Response>)(req(m), { params: Promise.resolve({ id: "1" }) });
        expect(res.status, `${path.relative(ROOT, f)} ${m}`).toBe(404);
      }
    }
  }, 30_000);

  it("the /testlab layout refuses to render when testing tools are off", () => {
    const layout = readFileSync(path.join(ROOT, "src/app/testlab/layout.tsx"), "utf8");
    expect(layout).toMatch(/if \(!testingToolsEnabled\(\)\) notFound\(\)/);
    const page = readFileSync(path.join(ROOT, "src/app/testlab/page.tsx"), "utf8");
    expect(page).toMatch(/access === "not_found"\) notFound\(\)/);
  });

  it("the root layout renders the launcher only when testing tools are on", () => {
    const root = readFileSync(path.join(ROOT, "src/app/layout.tsx"), "utf8");
    expect(root).toMatch(/testingToolsEnabled\(\) \? <TestLabMount/);
  });
});

describe("location hold", () => {
  it("is never read in production", () => {
    process.env.APP_ENV = "development";
    setLabHold(7, { lat: 27, lng: 49.6, mode: "pin", by: "map" });
    expect(labHold(7)?.mode).toBe("pin");
    process.env.APP_ENV = "production";
    expect(labHold(7)).toBeNull();
  });
});
