import dns from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { Agent } from "undici";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createPinnedExternalLookup,
  fetchSafeExternal,
  isPrivateOrReservedIp
} from "@/server/security/ssrf";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SSRF address restrictions and DNS pinning", () => {
  it.each([
    "0.0.0.0",
    "10.4.2.1",
    "100.100.100.200",
    "127.0.0.1",
    "169.254.169.254",
    "172.20.10.2",
    "192.0.0.9",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.19.1.2",
    "198.51.100.1",
    "203.0.113.4",
    "168.63.129.16",
    "224.0.0.1",
    "::",
    "::1",
    "::ffff:169.254.169.254",
    "fc00::1",
    "fe80::1",
    "2001:db8::1",
    "2001:0db8:0:0::1",
    "2001:1::1",
    "2002:c000:0201::1",
    "3fff::1"
  ])("blocks non-public address %s", (address) => {
    expect(isPrivateOrReservedIp(address)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "2001:4860:4860::8888", "2606:4700:4700::1111"])(
    "allows public address %s",
    (address) => {
      expect(isPrivateOrReservedIp(address)).toBe(false);
    }
  );

  it("rejects a hostname if any DNS result is private before invoking fetch", async () => {
    const dnsLookup = vi.spyOn(dns, "lookup").mockResolvedValue(
      [
        { address: "8.8.8.8", family: 4 },
        { address: "10.0.0.5", family: 4 }
      ] as unknown as LookupAddress
    );
    const fetcher = vi.fn<typeof fetch>();

    await expect(
      fetchSafeExternal(
        "https://mixed.example.test/resource",
        { method: "GET" },
        async () => "unexpected",
        fetcher
      )
    ).rejects.toMatchObject({ code: "SSRF_BLOCKED_RESOLVED_IP" });

    expect(dnsLookup).toHaveBeenCalledTimes(1);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses the pinned Undici dispatcher and disables redirects for outbound fetches", async () => {
    const dnsLookup = vi.spyOn(dns, "lookup").mockResolvedValue(
      [{ address: "8.8.8.8", family: 4 }] as unknown as LookupAddress
    );
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("pinned response")
    );

    const result = await fetchSafeExternal(
      "https://public.example.test/resource",
      { method: "GET", redirect: "follow" },
      async (response) => response.text(),
      fetcher
    );

    expect(result).toBe("pinned response");
    expect(dnsLookup).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const requestInit = fetcher.mock.calls[0]?.[1] as
      | (RequestInit & { dispatcher?: Agent })
      | undefined;
    expect(requestInit?.redirect).toBe("manual");
    expect(requestInit?.dispatcher).toBeInstanceOf(Agent);
  });

  it("returns only the validated address set without performing another DNS lookup", async () => {
    const addresses: LookupAddress[] = [
      { address: "8.8.8.8", family: 4 }
    ];
    const lookup = createPinnedExternalLookup("api.example.test", addresses);

    const resolved = await new Promise<LookupAddress[]>((resolve, reject) => {
      lookup(
        "api.example.test",
        { all: true, family: 0 },
        (error, result) => {
          if (error) return reject(error);
          resolve(Array.isArray(result) ? result : [{ address: result, family: 0 }]);
        }
      );
    });
    expect(resolved).toEqual([{ address: "8.8.8.8", family: 4 }]);
  });

  it("refuses a hostname that differs from the one whose addresses were validated", async () => {
    const lookup = createPinnedExternalLookup("api.example.test", [
      { address: "8.8.8.8", family: 4 }
    ]);

    await expect(
      new Promise((resolve, reject) => {
        lookup("attacker.example.test", {}, (error, address) => {
          if (error) return reject(error);
          resolve(address);
        });
      })
    ).rejects.toMatchObject({ code: "ENOTFOUND" });
  });

  it("selects the validated address family and fails closed if none match", async () => {
    const lookup = createPinnedExternalLookup("api.example.test", [
      { address: "8.8.8.8", family: 4 }
    ]);

    await expect(
      new Promise((resolve, reject) => {
        lookup("api.example.test", { family: 6 }, (error, address) => {
          if (error) return reject(error);
          resolve(address);
        });
      })
    ).rejects.toMatchObject({ code: "ENOTFOUND" });
  });
});
