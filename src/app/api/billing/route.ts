import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { ensureDefaultPlans } from "@/server/auth/session";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import {
  initiateSubscriptionCheckout,
  topUpAiCredits
} from "@/server/services/billing";

export async function GET(req: Request) {
  try {
    await ensureDefaultPlans();
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );

    const [plans, subscription, invoices, transactions, usage] =
      await Promise.all([
        prisma.plan.findMany({
          where: { isActive: true },
          orderBy: { monthlyPriceUsd: "asc" }
        }),
        prisma.subscription.findUnique({
          where: { organizationId },
          include: { plan: true }
        }),
        prisma.invoice.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 25
        }),
        prisma.paymentTransaction.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 25
        }),
        prisma.usageRecord.findMany({
          where: { organizationId },
          orderBy: { recordedAt: "desc" },
          take: 40
        })
      ]);

    return NextResponse.json({
      plans: plans.map((p) => ({
        ...p,
        monthlyPriceUsd: Number(p.monthlyPriceUsd),
        annualPriceUsd: Number(p.annualPriceUsd),
        monthlyPriceNgn: Number(p.monthlyPriceNgn),
        annualPriceNgn: Number(p.annualPriceNgn)
      })),
      subscription: subscription
        ? {
            ...subscription,
            storageBytesUsed: Number(subscription.storageBytesUsed),
            plan: {
              ...subscription.plan,
              monthlyPriceUsd: Number(subscription.plan.monthlyPriceUsd),
              annualPriceUsd: Number(subscription.plan.annualPriceUsd),
              monthlyPriceNgn: Number(subscription.plan.monthlyPriceNgn),
              annualPriceNgn: Number(subscription.plan.annualPriceNgn)
            }
          }
        : null,
      invoices: invoices.map((inv) => ({
        ...inv,
        amount: Number(inv.amount)
      })),
      transactions: transactions.map((tx) => ({
        ...tx,
        amount: Number(tx.amount)
      })),
      usage: usage.map((u) => ({
        ...u,
        unitCostUsd: Number(u.unitCostUsd)
      }))
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const BillingPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("SUBSCRIBE"),
    planCode: z.enum([
      "FREE",
      "STARTER",
      "PROFESSIONAL",
      "AGENCY",
      "ENTERPRISE"
    ]),
    billingInterval: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
    provider: z.enum(["STRIPE", "PAYSTACK", "FLUTTERWAVE"]).default("PAYSTACK")
  }),
  z.object({
    action: z.literal("TOPUP_CREDITS"),
    creditsPack: z.union([z.literal(100), z.literal(500), z.literal(2000)]),
    provider: z.enum(["STRIPE", "PAYSTACK", "FLUTTERWAVE"]).default("PAYSTACK")
  })
]);

export async function POST(req: Request) {
  try {
    const body = BillingPostSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "ADMIN"
    );

    if (body.action === "SUBSCRIBE") {
      const checkout = await initiateSubscriptionCheckout({
        organizationId,
        actorUserId: auth.user.id,
        actorEmail: auth.user.email,
        planCode: body.planCode,
        billingInterval: body.billingInterval,
        provider: body.provider
      });
      return NextResponse.json(checkout);
    }

    const topup = await topUpAiCredits({
      organizationId,
      actorUserId: auth.user.id,
      creditsPack: body.creditsPack,
      provider: body.provider
    });
    return NextResponse.json(topup, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
