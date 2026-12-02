// Custom Node server: Next.js plus the WebSocket hub on the same port (/ws).
//   npm run dev                  development server (APP_ENV=development)
//   npm run build && npm start   production build (any APP_ENV; Railway runs `npx tsx server.ts`)
// src/server/boot.ts loads .env, chooses the Next.js mode and runs the startup safety check.
import "./src/server/node-env"; // keep first: prepares globals Next.js expects (see the file)
import "./src/server/boot"; // keep second: .env, NODE_ENV and the startup check
import fs from "node:fs";
import path from "node:path";
import { createServer } from "node:http";
import next from "next";
import { attachWebSocketServer } from "./src/server/ws";
import { appBaseUrl, appEnv, appPort, isProduction, testingToolsEnabled } from "./src/server/env";
import { trackRequest } from "./src/server/testlab/timings";
import { CLIENT_IP_HEADER, resolveClientIp, trustedProxyHops } from "./src/server/http-guards";

const dev = process.env.NODE_ENV !== "production";
// No HOST: Node listens on every interface, IPv4 and IPv6, so "localhost" on Windows (::1 first)
// connects at once instead of waiting for the IPv4 fallback.
const hostname = process.env.HOST || undefined;
const port = appPort();

if (!dev && !fs.existsSync(path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "BUILD_ID"))) {
  console.error("[web] No production build was found. Run `npm run build` first, then `npm start` (or use `npm run dev`).");
  process.exit(1);
}

async function main() {
  const app = next({ dev, hostname: hostname ?? "localhost", port });
  await app.prepare();
  const handle = app.getRequestHandler();
  const upgrade = app.getUpgradeHandler();
  const hops = trustedProxyHops();
  // Test Lab timings: outside production only; one clock read and one array push per request
  const timings = testingToolsEnabled();
  const hsts = isProduction() && appBaseUrl().startsWith("https://");

  const server = createServer((req, res) => {
    // Only this server and the middleware may set these headers; whatever a visitor sends is dropped.
    // The client address comes from the socket, or from X-Forwarded-For behind trusted proxies only.
    delete req.headers["x-pathname"];
    const ip = resolveClientIp(req.headers["x-forwarded-for"], req.socket.remoteAddress, hops);
    if (ip) req.headers[CLIENT_IP_HEADER] = ip;
    else delete req.headers[CLIENT_IP_HEADER];
    if (hsts) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    if (timings) trackRequest(req, res);
    void handle(req, res);
  });

  // Next.js (HMR in development) keeps its own upgrade handler; /ws goes to the HomeBite hub.
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") void upgrade(req, socket, head);
  });
  attachWebSocketServer(server);

  server.listen(port, hostname, () => {
    console.log(`[web] HomeBite ready on http://localhost:${port} (APP_ENV=${appEnv()}, ${dev ? "development server" : "production build"})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
