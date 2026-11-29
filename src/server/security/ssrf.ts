import dns from "node:dns/promises";
import net from "node:net";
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

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1 or ::ffff:a9fe:a9fe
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
    const [a, b, c] = octets;

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT & Alibaba metadata 100.100.100.200
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return true; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
    if (a === 198 && b === 51 && c === 100) return true; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return true; // TEST-NET-3
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (version === 6) {
    if (ip === "::" || ip === "::1") return true;
    if (ip.startsWith("fc") || ip.startsWith("fd")) return true; // fc00::/7 unique local
    if (
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb")
    ) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith("ff")) return true; // multicast
    if (ip.startsWith("2001:db8")) return true; // documentation
    return false;
  }

  return true;
}

export async function validateSafeExternalUrl(
  rawUrl: string,
  options?: { skipDnsLookup?: boolean }
): Promise<URL> {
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

  const hostname = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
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

  // Reject numeric/octal/hex IPv4 obfuscation tricks like 0x7f000001 or 2130706433
  if (/^(0x[0-9a-f]+|\d+)$/i.test(hostname)) {
    throw new AppError(
      400,
      "SSRF_BLOCKED_IP",
      "Numeric or obfuscated IP literals are prohibited"
    );
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new AppError(
        400,
        "SSRF_BLOCKED_PRIVATE_IP",
        "Access to private, loopback, or cloud metadata IP addresses is prohibited"
      );
    }
    return parsed;
  }

  if (!options?.skipDnsLookup) {
    let records: Array<{ address: string; family: number }>;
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

    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new AppError(
          400,
          "SSRF_BLOCKED_RESOLVED_IP",
          "Hostname resolves to a restricted private or metadata IP address"
        );
      }
    }
  }

  return parsed;
}

export async function safeFetchWebsiteSummary(rawUrl: string): Promise<{
  url: string;
  title: string;
  description: string;
  headings: string[];
}> {
  const safeUrl = await validateSafeExternalUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(safeUrl.toString(), {
      method: "GET",
      redirect: "manual",
      signal: controller.signal,
      headers: {
        "User-Agent": "AdPilotSiteInspector/1.0",
        Accept: "text/html,application/xhtml+xml"
      }
    });

    if (response.status >= 300 && response.status < 400) {
      const loc = response.headers.get("location");
      if (loc) {
        const nextUrl = new URL(loc, safeUrl).toString();
        await validateSafeExternalUrl(nextUrl);
      }
      throw new AppError(
        400,
        "REDIRECT_REQUIRES_DIRECT_URL",
        "Target URL redirected; please provide the final canonical destination URL"
      );
    }

    const html = (await response.text()).slice(0, 120_000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(
        /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i
      ) ||
      html.match(
        /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i
      );
    const hMatches = [...html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)]
      .slice(0, 6)
      .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
      .filter(Boolean);

    return {
      url: safeUrl.toString(),
      title: titleMatch
        ? titleMatch[1].replace(/\s+/g, " ").trim().slice(0, 160)
        : safeUrl.hostname,
      description: descMatch ? descMatch[1].trim().slice(0, 400) : "",
      headings: hMatches
    };
  } finally {
    clearTimeout(timeout);
  }
}
