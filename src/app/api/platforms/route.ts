import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { AppError, handleApiError } from "@/server/errors";
import {
  ADS_CAPABILITY_REGISTRY,
  evaluateMultiPlatformCompatibility,
  isProviderCredentialsConfigured,
  SOCIAL_CAPABILITY_REGISTRY,
  type AdsProviderKey,
  type SocialProviderKey
} from "@/server/providers/capabilities";
import { getSocialPublishingProvider } from "@/server/providers/social/adapters";
import { getAdvertisingProvider } from "@/server/providers/ads/adapters";
import { isSandboxProviderSimulationEnabled } from "@/server/providers/integration-safety";
import { encryptSecret } from "@/server/security/crypto";
import { recordAuditLog } from "@/server/services/audit";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );

    const [socialConnections, socialAccounts, advertisingAccounts] =
      await Promise.all([
        prisma.socialConnection.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            provider: true,
            status: true,
            scopes: true,
            isSandbox: true,
            externalUserName: true,
            revokedAt: true,
            createdAt: true
          }
        }),
        prisma.socialAccount.findMany({
          where: { organizationId },
          include: {
            socialConnection: {
              select: { id: true, status: true, isSandbox: true }
            },
            client: { select: { id: true, name: true } },
            brand: { select: { id: true, name: true } }
          },
          orderBy: { createdAt: "desc" }
        }),
        prisma.advertisingAccount.findMany({
          where: { organizationId },
          select: {
            id: true,
            provider: true,
            externalAccountId: true,
            accountName: true,
            currency: true,
            timezone: true,
            status: true,
            dailySpendLimit: true,
            isSandbox: true,
            createdAt: true
          },
          orderBy: { createdAt: "desc" }
        })
      ]);

    const socialCapabilities = Object.values(SOCIAL_CAPABILITY_REGISTRY).map(
      (cap) => ({
        ...cap,
        liveCredentialsConfigured: isProviderCredentialsConfigured(
          cap.requiredEnvVars
        )
      })
    );

    const adsCapabilities = Object.values(ADS_CAPABILITY_REGISTRY).map(
      (cap) => ({
        ...cap,
        liveCredentialsConfigured: isProviderCredentialsConfigured(
          cap.requiredEnvVars
        )
      })
    );

    return NextResponse.json({
      socialConnections,
      socialAccounts,
      advertisingAccounts: advertisingAccounts.map((a) => ({
        ...a,
        dailySpendLimit: a.dailySpendLimit ? Number(a.dailySpendLimit) : null
      })),
      socialCapabilities,
      adsCapabilities,
      sandboxEnabled: isSandboxProviderSimulationEnabled()
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const PlatformActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("CONNECT_SOCIAL"),
    provider: z.string(),
    sandbox: z.boolean().default(false),
    accountName: z.string().max(120).optional(),
    clientId: z.string().nullable().optional(),
    brandId: z.string().nullable().optional()
  }),
  z.object({
    action: z.literal("CONNECT_ADS"),
    provider: z.string(),
    sandbox: z.boolean().default(false),
    accountName: z.string().max(120).optional(),
    currency: z.string().max(8).optional(),
    clientId: z.string().nullable().optional(),
    brandId: z.string().nullable().optional()
  }),
  z.object({
    action: z.literal("CHECK_COMPATIBILITY"),
    providers: z.array(z.string()).min(1),
    mediaTypes: z.array(z.enum(["IMAGE", "VIDEO"])).default([]),
    extensions: z.array(z.string()).default([]),
    maxFileSizeMb: z.number().default(1),
    videoDurationSeconds: z.number().nullable().optional(),
    captionLength: z.number().default(0)
  })
]);

export async function POST(req: Request) {
  try {
    const body = PlatformActionSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    if (body.action === "CHECK_COMPATIBILITY") {
      const matrix = evaluateMultiPlatformCompatibility({
        providers: body.providers as SocialProviderKey[],
        mediaTypes: body.mediaTypes,
        extensions: body.extensions,
        maxFileSizeMb: body.maxFileSizeMb,
        videoDurationSeconds: body.videoDurationSeconds,
        captionLength: body.captionLength
      });
      return NextResponse.json({ compatibility: matrix });
    }

    if (body.action === "CONNECT_SOCIAL") {
      const providerKey = body.provider as SocialProviderKey;
      const adapter = getSocialPublishingProvider(providerKey);
      const connRes = await adapter.connect({ sandbox: body.sandbox });

      if (!connRes.connected) {
        return NextResponse.json(connRes, { status: 200 });
      }

      const discovered = await adapter.getAccounts(
        "sandbox-token",
        connRes.isSandbox
      );
      const firstAcct = discovered[0];
      const uniqueExtId = `${firstAcct.externalAccountId}_${Date.now().toString().slice(-5)}`;

      const created = await prisma.$transaction(async (tx) => {
        const conn = await tx.socialConnection.create({
          data: {
            organizationId,
            clientId: body.clientId ?? null,
            provider: providerKey,
            status: "CONNECTED",
            encryptedAccessToken: encryptSecret(
              `sbx_oauth_${providerKey}_${Date.now()}`
            ),
            scopes: SOCIAL_CAPABILITY_REGISTRY[providerKey].oauthScopes,
            oauthState: connRes.oauthState ?? null,
            isSandbox: connRes.isSandbox,
            externalUserName: body.accountName || firstAcct.accountName
          }
        });

        const acct = await tx.socialAccount.create({
          data: {
            organizationId,
            socialConnectionId: conn.id,
            clientId: body.clientId ?? null,
            brandId: body.brandId ?? null,
            provider: providerKey,
            externalAccountId: uniqueExtId,
            accountName: body.accountName || firstAcct.accountName,
            handle: firstAcct.handle,
            accountType: firstAcct.accountType
          }
        });

        for (const scope of SOCIAL_CAPABILITY_REGISTRY[providerKey]
          .oauthScopes) {
          await tx.platformPermission.create({
            data: {
              organizationId,
              socialConnectionId: conn.id,
              provider: providerKey,
              scope,
              granted: true
            }
          });
        }

        return { connection: conn, account: acct };
      });

      await recordAuditLog({
        organizationId,
        actorUserId: auth.user.id,
        action: "SOCIAL_ACCOUNT_CONNECTED",
        entityType: "SocialAccount",
        entityId: created.account.id,
        metadata: { provider: providerKey, isSandbox: connRes.isSandbox }
      });

      return NextResponse.json(
        { ...connRes, account: created.account },
        { status: 201 }
      );
    }

    const adsProviderKey = body.provider as AdsProviderKey;
    const adsAdapter = getAdvertisingProvider(adsProviderKey);
    const adsConnRes = await adsAdapter.connect({ sandbox: body.sandbox });

    if (!adsConnRes.connected) {
      return NextResponse.json(adsConnRes, { status: 200 });
    }

    const discoveredAds = await adsAdapter.getAccounts(
      "sandbox-ads-token",
      adsConnRes.isSandbox
    );
    const firstAdAcct = discoveredAds[0];
    const extAdId = `${firstAdAcct.externalAccountId}_${Date.now().toString().slice(-5)}`;

    const adAccount = await prisma.advertisingAccount.create({
      data: {
        organizationId,
        clientId: body.clientId ?? null,
        brandId: body.brandId ?? null,
        provider: adsProviderKey,
        externalAccountId: extAdId,
        accountName: body.accountName || firstAdAcct.accountName,
        currency: body.currency || "USD",
        encryptedAccessToken: encryptSecret(
          `sbx_ads_${adsProviderKey}_${Date.now()}`
        ),
        isSandbox: adsConnRes.isSandbox
      }
    });

    await recordAuditLog({
      organizationId,
      actorUserId: auth.user.id,
      action: "ADS_ACCOUNT_CONNECTED",
      entityType: "AdvertisingAccount",
      entityId: adAccount.id,
      metadata: { provider: adsProviderKey, isSandbox: adsConnRes.isSandbox }
    });

    return NextResponse.json(
      { ...adsConnRes, account: adAccount },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(req: Request) {
  try {
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN"
    );
    const url = new URL(req.url);
    const socialConnectionId = url.searchParams.get("socialConnectionId");
    const advertisingAccountId = url.searchParams.get("advertisingAccountId");

    if (socialConnectionId) {
      const conn = await prisma.socialConnection.findFirst({
        where: { id: socialConnectionId, organizationId }
      });
      if (!conn) {
        throw new AppError(404, "CONNECTION_NOT_FOUND", "Connection not found");
      }
      await prisma.socialConnection.update({
        where: { id: conn.id },
        data: { status: "REVOKED", revokedAt: new Date() }
      });
      await recordAuditLog({
        organizationId,
        actorUserId: auth.user.id,
        action: "SOCIAL_CONNECTION_REVOKED",
        entityType: "SocialConnection",
        entityId: conn.id
      });
      return NextResponse.json({ ok: true });
    }

    if (advertisingAccountId) {
      const acct = await prisma.advertisingAccount.findFirst({
        where: { id: advertisingAccountId, organizationId }
      });
      if (!acct) {
        throw new AppError(404, "AD_ACCOUNT_NOT_FOUND", "Ad account not found");
      }
      await prisma.advertisingAccount.update({
        where: { id: acct.id },
        data: { status: "REVOKED" }
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
