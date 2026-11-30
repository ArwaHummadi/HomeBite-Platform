// Must be the first import of server.ts. Next.js reads `globalThis.AsyncLocalStorage` when its
// server modules are evaluated; when the server starts through tsx that global is not yet set,
// so every request fails with "AsyncLocalStorage accessed in runtime where it is not available".
import { AsyncLocalStorage } from "node:async_hooks";

const g = globalThis as unknown as { AsyncLocalStorage?: typeof AsyncLocalStorage };
g.AsyncLocalStorage ??= AsyncLocalStorage;

export {};
