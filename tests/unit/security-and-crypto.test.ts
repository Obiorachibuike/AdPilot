import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  computeContentHash,
  decryptSecret,
  encryptSecret,
  generatePkcePair,
  hashPassword,
  verifyHmacSignature,
  verifyPassword,
  verifyStripeWebhookSignature
} from "@/server/security/crypto";
import { validateSafeExternalUrl } from "@/server/security/ssrf";
import { verifyUploadMagicBytes } from "@/server/security/sanitize";

describe("Security, Cryptography & SSRF Hardening", () => {
  it("hashes and verifies passwords with scrypt timing-safe comparison", () => {
    const hash = hashPassword("StrongPass#2026");
    expect(verifyPassword("StrongPass#2026", hash)).toBe(true);
    expect(verifyPassword("WrongPassword", hash)).toBe(false);
  });

  it("encrypts and decrypts secrets symmetrically with AES-256-GCM", () => {
    const raw = "sk-live-secret-oauth-token-998877";
    const cipher = encryptSecret(raw);
    expect(cipher).not.toContain(raw);
    expect(decryptSecret(cipher)).toBe(raw);
  });

  it("produces deterministic canonical SHA-256 content hashes regardless of key order", () => {
    const h1 = computeContentHash({ b: 2, a: { y: "hi", x: [1, 2] } });
    const h2 = computeContentHash({ a: { x: [1, 2], y: "hi" }, b: 2 });
    expect(h1).toBe(h2);

    const modified = computeContentHash({ a: { x: [1, 3], y: "hi" }, b: 2 });
    expect(modified).not.toBe(h1);
  });

  it("generates RFC 7636 PKCE verifier, state, and S256 challenge", () => {
    const pair = generatePkcePair();
    expect(pair.state.length).toBeGreaterThanOrEqual(24);
    expect(pair.codeVerifier.length).toBeGreaterThanOrEqual(40);
    expect(pair.codeChallenge.length).toBeGreaterThan(20);
  });

  it("Critical Test #9: blocks SSRF targets including localhost, private ranges, and cloud metadata", async () => {
    const blockedUrls = [
      "http://localhost:3000/api/admin",
      "http://127.0.0.1:5433/",
      "http://169.254.169.254/latest/meta-data/",
      "http://metadata.google.internal/computeMetadata/v1/",
      "http://10.0.0.15/internal",
      "http://192.168.1.1/admin",
      "http://172.16.5.4/secret",
      "file:///etc/passwd"
    ];

    for (const bad of blockedUrls) {
      await expect(
        validateSafeExternalUrl(bad, { skipDnsLookup: true })
      ).rejects.toThrow();
    }
  });

  it("verifies Paystack HMAC-SHA512 and Stripe timestamped webhook signatures", () => {
    const secret = "whsec_unit_test_secret";
    const body = JSON.stringify({ event: "charge.success", data: { id: 1 } });

    const validPaystackSig = crypto
      .createHmac("sha512", secret)
      .update(body)
      .digest("hex");
    expect(
      verifyHmacSignature({
        rawBody: body,
        signature: validPaystackSig,
        secret,
        algorithm: "sha512"
      })
    ).toBe(true);
    expect(
      verifyHmacSignature({
        rawBody: body,
        signature: "deadbeef",
        secret,
        algorithm: "sha512"
      })
    ).toBe(false);

    const ts = Math.floor(Date.now() / 1000);
    const stripeDigest = crypto
      .createHmac("sha256", secret)
      .update(`${ts}.${body}`)
      .digest("hex");
    expect(
      verifyStripeWebhookSignature(body, `t=${ts},v1=${stripeDigest}`, secret)
    ).toBe(true);
    expect(
      verifyStripeWebhookSignature(body, `t=${ts},v1=invalid`, secret)
    ).toBe(false);
  });

  it("verifies authentic image magic bytes and rejects disguised executables", async () => {
    const pngBuffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 16, g: 185, b: 129 }
      }
    })
      .png()
      .toBuffer();

    const verified = verifyUploadMagicBytes(pngBuffer, "banner.png");
    expect(verified.mediaType).toBe("IMAGE");
    expect(verified.mimeType).toBe("image/png");

    const fakeExecutable = Buffer.from("#!/bin/sh\nrm -rf /", "utf8");
    expect(() =>
      verifyUploadMagicBytes(fakeExecutable, "malicious.png")
    ).toThrow();
  });
});
