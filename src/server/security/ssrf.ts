import dns from "node:dns/promises";
import type { LookupAddress, LookupOptions } from "node:dns";
import net from "node:net";
import { Agent } from "undici";
import { AppError } from "@/server/errors";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "kube-dns"
]);

type SafeExternalTarget = {
  url: URL;
  hostname: string;
  addresses: LookupAddress[];
};

type PinnedLookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number
) => void;

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
}

function isInIpv6Range(ip: string, firstGroup: number, secondGroup?: number): boolean {
  const groups = ip.split(":").filter(Boolean);
  const first = Number.parseInt(groups[0] ?? "", 16);
  const second = Number.parseInt(groups[1] ?? "0", 16);
  return first === firstGroup && (secondGroup === undefined || second <= secondGroup);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:a9fe:a9fe.
  if (ip.startsWith("::ffff:")) {
    const tail = ip.slice(7);
    if (net.isIPv4(tail)) {
      return isPrivateOrReservedIp(tail);
    }
    return true;
  }

  const version = net.isIP(ip);
  if (version === 4) {
    const octets = ip.split(".").map((n) => Number(n));
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n))) return true;
    const [a, b, c, d] = octets;

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // link-local and cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 0 && c === 0) return true; // IETF protocol assignments
    if (a === 192 && b === 0 && c === 2) return true; // TEST-NET-1
    if (a === 192 && b === 88 && c === 99) return true; // deprecated 6to4 relay anycast
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a === 168 && b === 63 && c === 129 && d === 16) return true; // Azure WireServer
    if (a >= 224) return true; // multicast and reserved
    return false;
  }

  if (version === 6) {
    // Only global-unicast IPv6 (2000::/3) is eligible for external requests.
    const firstGroup = Number.parseInt(ip.split(":")[0] ?? "", 16);
    if (!Number.isFinite(firstGroup) || firstGroup < 0x2000 || firstGroup > 0x3fff) {
      return true;
    }

    // Exclude special-purpose, documentation, transition, and benchmarking ranges.
    if (isInIpv6Range(ip, 0x2001, 0x01ff)) return true; // 2001::/23 IETF assignments
    const groups = ip.split(":").filter(Boolean);
    if (
      Number.parseInt(groups[0] ?? "", 16) === 0x2001 &&
      Number.parseInt(groups[1] ?? "", 16) === 0x0db8
    ) {
      return true; // 2001:db8::/32 documentation
    }
    if (ip.startsWith("2002:")) return true; // 2002::/16 6to4 transition
    if (isInIpv6Range(ip, 0x3fff, 0x0fff)) return true; // 3fff::/20 documentation
    return false;
  }

  return true;
}

async function resolveSafeExternalTarget(
  rawUrl: string
): Promise<SafeExternalTarget> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError(400, "INVALID_URL", "Invalid URL format");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new AppError(
      400,
      "SSRF_BLOCKED_PROTOCOL",
      "Only http and https URLs are permitted"
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      400,
      "SSRF_BLOCKED_CREDENTIALS",
      "URLs containing embedded credentials are not permitted"
    );
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".arpa")
  ) {
    throw new AppError(
      400,
      "SSRF_BLOCKED_HOST",
      "Access to local, private, or internal hostnames is prohibited"
    );
  }

  // Reject numeric/octal/hex IPv4 obfuscation tricks such as 0x7f000001 and 2130706433.
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    throw new AppError(
      400,
      "SSRF_BLOCKED_IP",
      "Numeric or obfuscated IP literals are prohibited"
    );
  }

  const version = net.isIP(hostname);
  if (version) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new AppError(
        400,
        "SSRF_BLOCKED_PRIVATE_IP",
        "Access to private, loopback, or cloud metadata IP addresses is prohibited"
      );
    }
    return {
      url: parsed,
      hostname,
      addresses: [{ address: hostname, family: version }]
    };
  }

  let records: LookupAddress[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new AppError(
      400,
      "DNS_LOOKUP_FAILED",
      `Unable to resolve public DNS records for ${hostname}`
    );
  }

  if (!records.length) {
    throw new AppError(400, "DNS_LOOKUP_EMPTY", "Hostname did not resolve");
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new AppError(
        400,
        "SSRF_BLOCKED_RESOLVED_IP",
        "Hostname resolves to a restricted private or metadata IP address"
      );
    }
  }

  return { url: parsed, hostname, addresses: records };
}

/**
 * Creates a resolver that returns only addresses already validated for this URL.
 * Undici uses this at socket-connect time, so a second DNS lookup cannot rebind
 * the hostname between validation and the outbound connection.
 */
export function createPinnedExternalLookup(
  validatedHostname: string,
  validatedAddresses: LookupAddress[]
): (
  hostname: string,
  options: LookupOptions,
  callback: PinnedLookupCallback
) => void {
  const expectedHostname = normalizeHostname(validatedHostname);

  return (hostname, options, callback) => {
    if (normalizeHostname(hostname) !== expectedHostname) {
      callback(Object.assign(new Error("Unvalidated outbound hostname"), { code: "ENOTFOUND" }), "");
      return;
    }

    const family =
      options.family === "IPv4" ? 4 : options.family === "IPv6" ? 6 : options.family;
    const available = validatedAddresses.filter(
      (address) => !family || address.family === family
    );
    if (available.length === 0) {
      callback(Object.assign(new Error("No validated address for requested family"), { code: "ENOTFOUND" }), "");
      return;
    }

    if (options.all) {
      callback(null, available);
      return;
    }

    callback(null, available[0]!.address, available[0]!.family);
  };
}

/**
 * Runs an outbound request using a per-request Undici dispatcher pinned to the
 * address set that passed SSRF checks. The response callback must consume what
 * it needs; any remaining response body is cancelled before closing the agent.
 */
export async function fetchSafeExternal<T>(
  rawUrl: string,
  init: RequestInit,
  consume: (response: Response, safeUrl: URL) => Promise<T>,
  fetcher: typeof fetch = fetch
): Promise<T> {
  const target = await resolveSafeExternalTarget(rawUrl);
  const dispatcher = new Agent({
    connections: 1,
    pipelining: 0,
    connect: {
      lookup: createPinnedExternalLookup(target.hostname, target.addresses)
    }
  });
  let response: Response | undefined;

  try {
    const requestInit = {
      ...init,
      redirect: "manual" as const,
      dispatcher
    } as RequestInit;
    response = await fetcher(target.url, requestInit);
    return await consume(response, target.url);
  } finally {
    if (response?.body && !response.bodyUsed) {
      await response.body.cancel().catch(() => undefined);
    }
    await dispatcher.close().catch(() => undefined);
  }
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  return (await resolveSafeExternalTarget(rawUrl)).url;
}

export async function readResponseTextLimited(
  response: Response,
  maxBytes: number
): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let remaining = maxBytes;
  let text = "";

  try {
    while (remaining > 0) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, remaining);
      text += decoder.decode(chunk, { stream: true });
      remaining -= chunk.byteLength;
      if (chunk.byteLength < value.byteLength) break;
    }
    text += decoder.decode();
    return text;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

export async function safeFetchWebsiteSummary(rawUrl: string): Promise<{
  url: string;
  title: string;
  description: string;
  headings: string[];
}> {
  return fetchSafeExternal(
    rawUrl,
    {
      method: "GET",
      headers: {
        "User-Agent": "AdPilotSiteInspector/1.0",
        Accept: "text/html,application/xhtml+xml"
      },
      signal: AbortSignal.timeout(8000)
    },
    async (response, safeUrl) => {
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (location) {
          const nextUrl = new URL(location, safeUrl).toString();
          await validateSafeExternalUrl(nextUrl);
        }
        throw new AppError(
          400,
          "REDIRECT_REQUIRES_DIRECT_URL",
          "Target URL redirected; please provide the final canonical destination URL"
        );
      }

      const html = await readResponseTextLimited(response, 120_000);
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const descriptionMatch =
        html.match(
          /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
        ) ||
        html.match(
          /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i
        );
      const headings = [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)]
        .slice(0, 6)
        .map((match) => match[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
        .filter(Boolean);

      return {
        url: safeUrl.toString(),
        title: titleMatch
          ? titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 160)
          : safeUrl.hostname,
        description: descriptionMatch ? descriptionMatch[1].trim().slice(0, 400) : "",
        headings
      };
    }
  );
}
