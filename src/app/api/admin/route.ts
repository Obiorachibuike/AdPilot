import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { requireSuperAdmin } from "@/server/auth/session";
import { AppError, ErrorDiagnosticsStore, handleApiError } from "@/server/errors";
import { validateEnvironment } from "@/server/env";
import { ADPILOT_QUEUES } from "@/server/queue/boss";
import { decryptSecret, encryptSecret } from "@/server/security/crypto";
import { fetchSafeExternal } from "@/server/security/ssrf";
import { verifyCsrfOrigin } from "@/server/security/sanitize";
import { ensureDefaultAiRegistry } from "@/server/services/ai";
import { buildAiProviderTestEndpoint } from "@/server/services/ai-provider-gateway";
import { recordAuditLog } from "@/server/services/audit";
import type { Prisma } from "@prisma/client";

export async function GET(req: Request) {
  try {
    await requireSuperAdmin(req);
    await ensureDefaultAiRegistry();

    const [
      users,
      organizations,
      clientsCount,
      subscriptions,
      transactions,
      aiProviders,
      publishingJobs,
      auditLogs,
      apiUsageLogs,
      systemSettings,
      socialAccountsCount,
      adAccountsCount
    ] = await Promise.all([
      prisma.user.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          email: true,
          fullName: true,
          systemRole: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
          _count: { select: { memberships: true, sessions: true } }
        }
      }),
      prisma.organization.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: {
          subscription: { include: { plan: true } },
          _count: {
            select: {
              members: true,
              clients: true,
              brands: true,
              contentPosts: true,
              campaigns: true
            }
          }
        }
      }),
      prisma.client.count(),
      prisma.subscription.findMany({
        include: { plan: true, organization: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: 30
      }),
      prisma.paymentTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 30
      }),
      prisma.aIProvider.findMany({
        include: {
          models: { orderBy: { priority: "asc" } }
        },
        orderBy: [{ isPrimary: "desc" }, { priority: "asc" }]
      }),
      prisma.publishingJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 30
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 50
      }),
      prisma.aPIUsageLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 60
      }),
      prisma.systemSetting.findMany({
        orderBy: { key: "asc" }
      }),
      prisma.socialAccount.count(),
      prisma.advertisingAccount.count()
    ]);

    const totalAiCostUsd = apiUsageLogs.reduce(
      (s, l) => s + Number(l.costUsd),
      0
    );

    const workerHeartbeat =
      systemSettings.find((s) => s.key === "worker.heartbeat")?.value ?? null;

    return NextResponse.json({
      summary: {
        usersCount: users.length,
        organizationsCount: organizations.length,
        clientsCount,
        socialAccountsCount,
        adAccountsCount,
        totalAiCostUsd: Number(totalAiCostUsd.toFixed(4)),
        queuesConfigured: ADPILOT_QUEUES
      },
      users,
      organizations: organizations.map((o) => ({
        ...o,
        maxDailyBudget: Number(o.maxDailyBudget),
        maxCampaignBudget: Number(o.maxCampaignBudget),
        subscription: o.subscription
          ? {
              ...o.subscription,
              storageBytesUsed: Number(o.subscription.storageBytesUsed),
              plan: {
                ...o.subscription.plan,
                monthlyPriceUsd: Number(o.subscription.plan.monthlyPriceUsd),
                annualPriceUsd: Number(o.subscription.plan.annualPriceUsd),
                monthlyPriceNgn: Number(o.subscription.plan.monthlyPriceNgn),
                annualPriceNgn: Number(o.subscription.plan.annualPriceNgn)
              }
            }
          : null
      })),
      subscriptions: subscriptions.map((s) => ({
        ...s,
        storageBytesUsed: Number(s.storageBytesUsed),
        plan: {
          ...s.plan,
          monthlyPriceUsd: Number(s.plan.monthlyPriceUsd),
          annualPriceUsd: Number(s.plan.annualPriceUsd),
          monthlyPriceNgn: Number(s.plan.monthlyPriceNgn),
          annualPriceNgn: Number(s.plan.annualPriceNgn)
        }
      })),
      transactions: transactions.map((t) => ({
        ...t,
        amount: Number(t.amount)
      })),
      // Never leak encryptedApiKey to the browser
      aiProviders: aiProviders.map(({ encryptedApiKey, ...rest }) => ({
        ...rest,
        hasApiKey: Boolean(encryptedApiKey),
        models: rest.models.map((m) => ({
          ...m,
          inputCostPer1k: Number(m.inputCostPer1k),
          outputCostPer1k: Number(m.outputCostPer1k)
        }))
      })),
      publishingJobs,
      workerHeartbeat,
      auditLogs,
      apiUsageLogs: apiUsageLogs.map((l) => ({
        ...l,
        costUsd: Number(l.costUsd)
      })),
      systemSettings,
      diagnostics: {
        recentErrors: ErrorDiagnosticsStore.getRecent(50),
        errorSummary: ErrorDiagnosticsStore.getSummary(),
        environment: validateEnvironment(),
        failedJobsCount: publishingJobs.filter((j) => j.status === "FAILED").length
      }
    });
  } catch (err) {
    return handleApiError(err, { request: req, operation: "admin.dashboard" });
  }
}

const AdminActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("UPSERT_AI_PROVIDER"),
    slug: z.string().min(2).max(60),
    name: z.string().min(2).max(120),
    providerType: z.enum([
      "AGNES",
      "OPENAI",
      "HUGGINGFACE",
      "OPENAI_COMPATIBLE"
    ]),
    baseUrl: z.string().url(),
    apiKey: z.string().optional(),
    isEnabled: z.boolean().default(true),
    isPrimary: z.boolean().default(false),
    priority: z.number().int().min(1).max(1000).default(50),
    fallbackProviderSlug: z.string().nullable().optional(),
    capabilities: z
      .array(z.string())
      .default(["copywriting", "strategy", "adaptation"])
  }),
  z.object({
    action: z.literal("UPSERT_AI_MODEL"),
    providerId: z.string().min(1),
    modelIdentifier: z.string().min(1).max(160),
    displayName: z.string().min(1).max(160),
    capabilities: z
      .array(z.string())
      .default(["copywriting", "adaptation", "assistant"]),
    isDefault: z.boolean().default(false),
    isEnabled: z.boolean().default(true),
    priority: z.number().int().min(1).max(1000).default(50),
    inputCostPer1k: z.number().min(0).default(0.001),
    outputCostPer1k: z.number().min(0).default(0.003),
    maxTokens: z.number().int().min(256).max(128000).default(4096)
  }),
  z.object({
    action: z.literal("TOGGLE_AI_MODEL"),
    modelId: z.string().min(1),
    isEnabled: z.boolean().optional(),
    isDefault: z.boolean().optional(),
    priority: z.number().int().optional()
  }),
  z.object({
    action: z.literal("TEST_AI_PROVIDER"),
    providerId: z.string().min(1)
  }),
  z.object({
    action: z.literal("SET_SYSTEM_SETTING"),
    key: z.string().min(2).max(100),
    value: z.record(z.string(), z.unknown()),
    category: z.string().default("GENERAL"),
    description: z.string().optional()
  }),
  z.object({
    action: z.literal("TOGGLE_USER_STATUS"),
    userId: z.string().min(1),
    isActive: z.boolean()
  })
]);

export async function POST(req: Request) {
  try {
    verifyCsrfOrigin(req);
    const admin = await requireSuperAdmin(req);
    const body = AdminActionSchema.parse(await req.json());

    if (body.action === "UPSERT_AI_PROVIDER") {
      if (body.isPrimary) {
        await prisma.aIProvider.updateMany({
          where: { isPrimary: true },
          data: { isPrimary: false }
        });
      }

      const encryptedApiKey = body.apiKey?.trim()
        ? encryptSecret(body.apiKey.trim())
        : undefined;

      const provider = await prisma.aIProvider.upsert({
        where: { slug: body.slug.toLowerCase() },
        update: {
          name: body.name,
          providerType: body.providerType,
          baseUrl: body.baseUrl,
          isEnabled: body.isEnabled,
          isPrimary: body.isPrimary,
          priority: body.priority,
          fallbackProviderSlug: body.fallbackProviderSlug ?? null,
          capabilities: body.capabilities,
          healthStatus: "UNVERIFIED",
          lastTestedAt: null,
          ...(encryptedApiKey ? { encryptedApiKey } : {})
        },
        create: {
          slug: body.slug.toLowerCase(),
          name: body.name,
          providerType: body.providerType,
          baseUrl: body.baseUrl,
          encryptedApiKey: encryptedApiKey ?? null,
          isEnabled: body.isEnabled,
          isPrimary: body.isPrimary,
          priority: body.priority,
          fallbackProviderSlug: body.fallbackProviderSlug ?? null,
          capabilities: body.capabilities,
          healthStatus: encryptedApiKey ? "UNVERIFIED" : "UNCONFIGURED"
        }
      });

      await recordAuditLog({
        actorUserId: admin.user.id,
        actorEmail: admin.user.email,
        action: "ADMIN_AI_PROVIDER_UPSERTED",
        entityType: "AIProvider",
        entityId: provider.id,
        metadata: { slug: provider.slug, isPrimary: provider.isPrimary }
      });

      const { encryptedApiKey: _redacted, ...safeProvider } = provider;
      return NextResponse.json(
        { provider: { ...safeProvider, hasApiKey: Boolean(_redacted) } },
        { status: 201 }
      );
    }

    if (body.action === "UPSERT_AI_MODEL") {
      if (body.isDefault) {
        await prisma.aIModel.updateMany({
          where: { providerId: body.providerId, isDefault: true },
          data: { isDefault: false }
        });
      }

      const model = await prisma.aIModel.upsert({
        where: {
          providerId_modelIdentifier: {
            providerId: body.providerId,
            modelIdentifier: body.modelIdentifier
          }
        },
        update: {
          displayName: body.displayName,
          capabilities: body.capabilities,
          isDefault: body.isDefault,
          isEnabled: body.isEnabled,
          priority: body.priority,
          inputCostPer1k: body.inputCostPer1k,
          outputCostPer1k: body.outputCostPer1k,
          maxTokens: body.maxTokens
        },
        create: {
          providerId: body.providerId,
          modelIdentifier: body.modelIdentifier,
          displayName: body.displayName,
          capabilities: body.capabilities,
          isDefault: body.isDefault,
          isEnabled: body.isEnabled,
          priority: body.priority,
          inputCostPer1k: body.inputCostPer1k,
          outputCostPer1k: body.outputCostPer1k,
          maxTokens: body.maxTokens
        }
      });

      await recordAuditLog({
        actorUserId: admin.user.id,
        actorEmail: admin.user.email,
        action: "ADMIN_AI_MODEL_UPSERTED",
        entityType: "AIModel",
        entityId: model.id,
        metadata: { modelIdentifier: model.modelIdentifier }
      });

      return NextResponse.json(
        {
          model: {
            ...model,
            inputCostPer1k: Number(model.inputCostPer1k),
            outputCostPer1k: Number(model.outputCostPer1k)
          }
        },
        { status: 201 }
      );
    }

    if (body.action === "TOGGLE_AI_MODEL") {
      const updated = await prisma.aIModel.update({
        where: { id: body.modelId },
        data: {
          ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
          ...(body.isDefault !== undefined ? { isDefault: body.isDefault } : {}),
          ...(body.priority !== undefined ? { priority: body.priority } : {})
        }
      });
      return NextResponse.json({
        model: {
          ...updated,
          inputCostPer1k: Number(updated.inputCostPer1k),
          outputCostPer1k: Number(updated.outputCostPer1k)
        }
      });
    }

    if (body.action === "TEST_AI_PROVIDER") {
      const provider = await prisma.aIProvider.findUnique({
        where: { id: body.providerId }
      });
      if (!provider) {
        throw new AppError(404, "PROVIDER_NOT_FOUND", "AI provider not found");
      }

      if (!provider.encryptedApiKey) {
        await prisma.aIProvider.update({
          where: { id: provider.id },
          data: { healthStatus: "UNCONFIGURED", lastTestedAt: new Date() }
        });
        return NextResponse.json({
          reachable: false,
          healthStatus: "UNCONFIGURED",
          message: `${provider.name} has no API key configured yet; AdPilot falls back cleanly according to priority order.`
        });
      }

      const key = decryptSecret(provider.encryptedApiKey);
      let reachable = false;
      let statusNote = "";

      try {
        const testUrl = buildAiProviderTestEndpoint(
          provider.providerType,
          provider.baseUrl
        );
        const result = await fetchSafeExternal(
          testUrl,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${key}` },
            signal: AbortSignal.timeout(5000)
          },
          async (response) => ({ reachable: response.ok, status: response.status })
        );
        reachable = result.reachable;
        statusNote = result.reachable
          ? `Provider endpoint responded with HTTP ${result.status}; model generation compatibility is not confirmed.`
          : `Provider endpoint returned HTTP ${result.status}. Verify its URL, credentials, and account status.`;
      } catch {
        reachable = false;
        statusNote =
          "Provider endpoint test failed. Verify its URL, credentials, and network availability.";
      }

      const healthStatus = reachable ? "HEALTHY" : "DEGRADED";
      await prisma.aIProvider.update({
        where: { id: provider.id },
        data: { healthStatus, lastTestedAt: new Date() }
      });

      return NextResponse.json({
        reachable,
        healthStatus,
        message: statusNote
      });
    }

    if (body.action === "SET_SYSTEM_SETTING") {
      const setting = await prisma.systemSetting.upsert({
        where: { key: body.key },
        update: {
          value: body.value as Prisma.InputJsonValue,
          category: body.category,
          description: body.description,
          updatedById: admin.user.id
        },
        create: {
          key: body.key,
          value: body.value as Prisma.InputJsonValue,
          category: body.category,
          description: body.description,
          updatedById: admin.user.id
        }
      });
      return NextResponse.json({ setting });
    }

    const updatedUser = await prisma.user.update({
      where: { id: body.userId },
      data: { isActive: body.isActive },
      select: { id: true, email: true, isActive: true }
    });
    return NextResponse.json({ user: updatedUser });
  } catch (err) {
    return handleApiError(err);
  }
}
