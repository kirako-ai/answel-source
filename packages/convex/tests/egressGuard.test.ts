import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EgressRefusedError,
  createDohResolver,
  fetchPublic,
  isBlockedAddress,
  isBlockedHost,
  publicUrlRefusal,
  setHostResolverForTests,
  urlRefusal,
} from "../convex/lib/egressGuard";

/** Guard on the requests sent to addresses chosen by customers or visitors (#267). */

const PUBLIC_V4 = "93.184.215.14";
const PUBLIC_V6 = "2606:4700:4700::1111";

/** A resolver from a fixed table: unknown names do not exist. */
function useDns(table: Record<string, string[]>) {
  setHostResolverForTests(async (hostname) => table[hostname] ?? []);
}

function refusalOf(url: string) {
  return urlRefusal(new URL(url));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("addresses", () => {
  it("refuses private, loopback, link-local, CGNAT and reserved IPv4 addresses", () => {
    for (const address of [
      "0.0.0.0",
      "0.1.2.3",
      "10.0.0.1",
      "10.255.255.255",
      "100.64.0.1",
      "100.127.255.254",
      "127.0.0.1",
      "127.255.255.255",
      "169.254.169.254",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.0.1",
      "192.0.0.170",
      "198.18.0.1",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
    for (const address of [PUBLIC_V4, "8.8.8.8", "100.128.0.1", "172.32.0.1", "11.0.0.1"]) {
      expect(isBlockedAddress(address), address).toBe(false);
    }
  });

  it("refuses loopback, unique-local, link-local and IPv4-mapped IPv6 addresses", () => {
    for (const address of [
      "::",
      "::1",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:10.0.0.1",
      "::ffff:a9fe:a9fe", // 169.254.169.254
      "::127.0.0.1",
      "64:ff9b::a00:1", // NAT64 of 10.0.0.1
      "2002:a00:1::1", // 6to4 of 10.0.0.1
      "2001:db8::1",
    ]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
    expect(isBlockedAddress(PUBLIC_V6)).toBe(false);
  });

  it("refuses what is not an address at all", () => {
    for (const address of ["", "localhost", "1.2.3", "999.1.1.1", "::g", "1::2::3"]) {
      expect(isBlockedAddress(address), address).toBe(true);
    }
  });

  it("refuses local and internal host names", () => {
    for (const host of [
      "localhost",
      "localhost.",
      "app.localhost",
      "printer.local",
      "metadata.google.internal",
      "1.0.0.10.in-addr.arpa",
      "intranet",
      "[::1]",
    ]) {
      expect(isBlockedHost(host), host).toBe(true);
    }
    expect(isBlockedHost("hooks.example.com")).toBe(false);
  });

  it("reads decimal, octal and hexadecimal spellings of an IPv4 address as the address", () => {
    for (const url of [
      "https://2130706433/", // 127.0.0.1 in decimal
      "https://0177.0.0.1/", // octal
      "https://0x7f000001/", // hexadecimal
      "https://0x7f.1/",
      "https://127.1/",
      "https://0300.0250.0.1/", // 192.168.0.1
      "https://0xa9.0xfe.0xa9.0xfe/", // 169.254.169.254
      "https://017700000001/",
      "https://[::ffff:127.0.0.1]/",
      "https://[::ffff:169.254.169.254]/",
      "https://[0:0:0:0:0:0:0:1]/",
    ]) {
      expect(refusalOf(url), url).toBe("blocked_host");
    }
  });

  it("refuses http, other ports and credentials, and reads the real host behind userinfo", () => {
    expect(refusalOf("http://example.com/")).toBe("not_https");
    expect(refusalOf("ftp://example.com/")).toBe("not_https");
    expect(refusalOf("https://example.com:8443/")).toBe("port");
    expect(refusalOf("https://example.com:80/")).toBe("port");
    expect(refusalOf("https://example.com:443/")).toBeNull();
    expect(refusalOf("https://user:secret@example.com/")).toBe("credentials");
    expect(refusalOf("https://user@example.com/")).toBe("credentials");
    // The host is what follows the last @: credentials, and a private host anyway
    expect(refusalOf("https://example.com@127.0.0.1/")).toBe("credentials");
    expect(urlRefusal(new URL("https://127.0.0.1#@example.com/"))).toBe("blocked_host");
    expect(urlRefusal(new URL("https://127.0.0.1\\@example.com/"))).toBe("blocked_host");
  });
});

describe("DNS", () => {
  it("refuses a public name that resolves to a private address", async () => {
    useDns({
      "rebound.example": ["127.0.0.1"],
      "metadata.example": ["169.254.169.254"],
      "lan.example": ["192.168.1.20"],
      "cgnat.example": ["100.64.1.1"],
      "v6.example": ["::1"],
      "mapped.example": ["::ffff:10.0.0.1"],
      "ula.example": ["fd00::1"],
      // One private address among public ones is enough
      "mixed.example": [PUBLIC_V4, "10.0.0.7"],
      "public.example": [PUBLIC_V4, PUBLIC_V6],
    });
    for (const host of [
      "rebound.example",
      "metadata.example",
      "lan.example",
      "cgnat.example",
      "v6.example",
      "mapped.example",
      "ula.example",
      "mixed.example",
    ]) {
      expect(await publicUrlRefusal(new URL(`https://${host}/`)), host).toBe("private_address");
    }
    expect(await publicUrlRefusal(new URL("https://public.example/"))).toBeNull();
  });

  it("fails closed when the name does not resolve or DNS is down", async () => {
    useDns({});
    expect(await publicUrlRefusal(new URL("https://missing.example/"))).toBe("unresolved");
    setHostResolverForTests(async () => {
      throw new Error("DNS down");
    });
    expect(await publicUrlRefusal(new URL("https://public.example/"))).toBe("unresolved");
  });

  it("does not resolve an IP literal, and checks it directly", async () => {
    const resolver = vi.fn(async () => [PUBLIC_V4]);
    setHostResolverForTests(resolver);
    expect(await publicUrlRefusal(new URL(`https://${PUBLIC_V4}/`))).toBeNull();
    expect(await publicUrlRefusal(new URL("https://10.0.0.1/"))).toBe("blocked_host");
    expect(resolver).not.toHaveBeenCalled();
  });

  it("reads A and AAAA answers over HTTPS, skipping CNAME records", async () => {
    const requested: string[] = [];
    const resolve = createDohResolver(async (input) => {
      const url = String(input);
      requested.push(url);
      const type = new URL(url).searchParams.get("type");
      const answer =
        type === "A"
          ? [
              { type: 5, data: "alias.example." },
              { type: 1, data: "10.0.0.9" },
            ]
          : [{ type: 28, data: "fd00::9" }];
      return new Response(JSON.stringify({ Status: 0, Answer: answer }), { status: 200 });
    });
    expect(await resolve("www.example.com")).toEqual(["10.0.0.9", "fd00::9"]);
    expect(requested.every((url) => url.startsWith("https://cloudflare-dns.com/dns-query?name=www.example.com&type="))).toBe(true);
  });

  it("answers no address for a name that does not exist, and falls back to the second resolver", async () => {
    const nxdomain = createDohResolver(
      async () => new Response(JSON.stringify({ Status: 3 }), { status: 200 })
    );
    expect(await nxdomain("missing.example")).toEqual([]);

    const fallback = createDohResolver(async (input) => {
      if (String(input).startsWith("https://cloudflare-dns.com/")) {
        return new Response("busy", { status: 503 });
      }
      return new Response(JSON.stringify({ Status: 0, Answer: [{ type: 1, data: PUBLIC_V4 }] }), {
        status: 200,
      });
    });
    expect(await fallback("public.example")).toEqual([PUBLIC_V4]);

    const down = createDohResolver(async () => new Response("busy", { status: 503 }));
    await expect(down("public.example")).rejects.toThrow(/503/);
  });
});

describe("fetchPublic", () => {
  type Answer = { status?: number; location?: string; body?: string };

  function stubFetch(answers: Record<string, Answer>) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string, init?: RequestInit) => {
        calls.push({ url: input, init });
        const answer = answers[input] ?? { status: 404 };
        return new Response(answer.body ?? "", {
          status: answer.status ?? 200,
          headers: answer.location ? { location: answer.location } : {},
        });
      })
    );
    return calls;
  }

  async function refusalReason(promise: Promise<unknown>) {
    try {
      await promise;
    } catch (error) {
      if (error instanceof EgressRefusedError) return error.reason;
      throw error;
    }
    return null;
  }

  it("never lets fetch follow redirects itself", async () => {
    useDns({ "public.example": [PUBLIC_V4] });
    const calls = stubFetch({ "https://public.example/": { body: "hello" } });
    const { response, url } = await fetchPublic("https://public.example/");
    expect(await response.text()).toBe("hello");
    expect(url).toBe("https://public.example/");
    expect(calls[0].init?.redirect).toBe("manual");
  });

  it("refuses before any request when the name resolves to a private address", async () => {
    useDns({ "rebound.example": ["127.0.0.1"] });
    const calls = stubFetch({});
    expect(await refusalReason(fetchPublic("https://rebound.example/hook"))).toBe("private_address");
    expect(calls).toHaveLength(0);
  });

  it("checks every redirect target, and stops at one that leads inside", async () => {
    useDns({ "public.example": [PUBLIC_V4], "inside.example": ["10.0.0.5"] });
    const cases: Array<[string, string]> = [
      ["https://inside.example/", "private_address"],
      ["https://169.254.169.254/latest/meta-data/", "blocked_host"],
      ["https://[::ffff:127.0.0.1]/", "blocked_host"],
      ["https://2130706433/", "blocked_host"],
      ["http://public.example/plain", "not_https"],
      ["https://public.example:8443/", "port"],
      ["https://user:pw@public.example/", "credentials"],
    ];
    for (const [target, reason] of cases) {
      const calls = stubFetch({ "https://public.example/start": { status: 302, location: target } });
      expect(await refusalReason(fetchPublic("https://public.example/start", { maxRedirects: 3 })), target).toBe(reason);
      // The first request only: the target is never reached
      expect(calls.map((call) => call.url), target).toEqual(["https://public.example/start"]);
    }
  });

  it("follows public redirects up to the limit, relative ones included", async () => {
    useDns({ "public.example": [PUBLIC_V4], "other.example": [PUBLIC_V4] });
    stubFetch({
      "https://public.example/a": { status: 301, location: "/b" },
      "https://public.example/b": { status: 307, location: "https://other.example/c" },
      "https://other.example/c": { body: "done" },
    });
    const { response, url } = await fetchPublic("https://public.example/a", { maxRedirects: 2 });
    expect(url).toBe("https://other.example/c");
    expect(await response.text()).toBe("done");
    expect(await refusalReason(fetchPublic("https://public.example/a", { maxRedirects: 1 }))).toBe(
      "too_many_redirects"
    );
  });

  it("returns a redirect as is when none may be followed", async () => {
    useDns({ "public.example": [PUBLIC_V4] });
    const calls = stubFetch({
      "https://public.example/hook": { status: 302, location: "https://10.0.0.1/" },
    });
    const { response } = await fetchPublic("https://public.example/hook", { method: "POST" });
    expect(response.status).toBe(302);
    expect(calls).toHaveLength(1);
  });

  it("applies the caller's own check to each address of the chain", async () => {
    useDns({ "public.example": [PUBLIC_V4] });
    const calls = stubFetch({
      "https://public.example/a": { status: 302, location: "/private" },
    });
    const isAllowed = (url: URL) => url.pathname !== "/private";
    expect(
      await refusalReason(fetchPublic("https://public.example/a", { maxRedirects: 3, isAllowed }))
    ).toBe("not_allowed");
    expect(calls).toHaveLength(1);
  });
});
