// Client address behind proxies and the WebSocket Origin check.
import { describe, expect, it } from "vitest";
import { normalizeIp, originAllowed, resolveClientIp, trustedProxyHops } from "@/server/http-guards";

describe("resolveClientIp", () => {
  it("ignores X-Forwarded-For without a trusted proxy", () => {
    expect(resolveClientIp("6.6.6.6", "::ffff:127.0.0.1", 0)).toBe("127.0.0.1");
    expect(resolveClientIp(undefined, "::1", 0)).toBe("::1");
  });

  it("takes the entry written by the outermost trusted proxy", () => {
    // the client wrote "6.6.6.6"; Railway appended the real address
    expect(resolveClientIp("6.6.6.6, 203.0.113.7", "10.0.0.2", 1)).toBe("203.0.113.7");
    // Cloudflare then Railway: client, Cloudflare's address
    expect(resolveClientIp("6.6.6.6, 203.0.113.7, 172.68.1.1", "10.0.0.2", 2)).toBe("203.0.113.7");
    expect(resolveClientIp(["203.0.113.7", "172.68.1.1"], "10.0.0.2", 2)).toBe("203.0.113.7");
  });

  it("falls back on the socket when the header is missing or broken", () => {
    expect(resolveClientIp(undefined, "10.0.0.2", 1)).toBe("10.0.0.2");
    expect(resolveClientIp("<script>", "10.0.0.2", 1)).toBe("10.0.0.2");
  });

  it("normalises addresses", () => {
    expect(normalizeIp("::ffff:192.168.1.5")).toBe("192.168.1.5");
    expect(normalizeIp("[2001:db8::1]:443")).toBe("2001:db8::1");
    expect(normalizeIp("1.2.3.4:5678")).toBe("1.2.3.4");
    expect(normalizeIp("not an ip")).toBeNull();
    expect(normalizeIp("")).toBeNull();
  });

  it("reads TRUST_PROXY_HOPS safely", () => {
    expect(trustedProxyHops({})).toBe(0);
    expect(trustedProxyHops({ TRUST_PROXY_HOPS: "1" })).toBe(1);
    expect(trustedProxyHops({ TRUST_PROXY_HOPS: "-1" })).toBe(0);
    expect(trustedProxyHops({ TRUST_PROXY_HOPS: "abc" })).toBe(0);
    expect(trustedProxyHops({ RAILWAY_ENVIRONMENT: "production" })).toBe(1); // Railway's edge proxy
    expect(trustedProxyHops({ RAILWAY_ENVIRONMENT: "production", TRUST_PROXY_HOPS: "2" })).toBe(2);
  });
});

describe("originAllowed", () => {
  const app = "https://homebite.example.com";

  it("accepts the public address and the host the browser connected to", () => {
    expect(originAllowed("https://homebite.example.com", [undefined], app)).toBe(true);
    expect(originAllowed("http://192.168.1.20:3100", ["192.168.1.20:3100"], "http://localhost:3100")).toBe(true);
    expect(originAllowed("https://homebite.example.com", ["internal:8080", "homebite.example.com"], "http://localhost:3100")).toBe(true);
  });

  it("refuses other sites, a missing Origin and other schemes", () => {
    expect(originAllowed("https://evil.example", ["homebite.example.com"], app)).toBe(false);
    expect(originAllowed(undefined, ["homebite.example.com"], app)).toBe(false);
    expect(originAllowed("null", ["homebite.example.com"], app)).toBe(false);
    expect(originAllowed("file://homebite.example.com", ["homebite.example.com"], app)).toBe(false);
  });
});
