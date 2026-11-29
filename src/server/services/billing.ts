import crypto from "node:crypto";
import { prisma } from "@/server/db/client";
import { AppError } from "@/server/errors";
import { ensureDefaultPlans } from "@/server/auth/session";
import {
  verifyHmacSignature,
  verifyStripeWebhookSignature
} from "@/server/security/crypto";
import { recordAuditLog } from "@/server/services/audit";
import { createNotification } from "@/server/services/notifications";
import type { Prisma } from "@prisma/client";

export async function initiateSubscriptionCheckout(params: {
  organizationId: string;
  actorUserId: string;
  actorEmail: string;
  planCode: "FREE" | "STARTER" | "PROFESSIONAL" | "AGENCY" | "ENTERPRISE";
  billingInterval: "MONTHLY" | "ANNUAL";
  provider: "STRIPE" | "PAYSTACK" | "FLUTTERWAVE";
}) {
  await ensureDefaultPlans();
  const plan = await prisma.plan.findUnique({
    where: { code: params.planCode }
  });
  if (!plan || !plan.isActive) {
    throw new AppError(404, "PLAN_NOT_FOUND", "Subscription plan not found");
  }

  const isNgn =
    params.provider === "PAYSTACK" || params.provider === "FLUTTERWAVE";
  const currency = isNgn ? "NGN" : "USD";
  const amount =
    params.billingInterval === "ANNUAL"
      ? Number(isNgn ? plan.annualPriceNgn : plan.annualPriceUsd)
      : Number(isNgn ? plan.monthlyPriceNgn : plan.monthlyPriceUsd);

  const reference = `adp_${params.provider.toLowerCase()}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
  const invoiceNumber = `INV-${Date.now().toString().slice(-8)}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  if (plan.code === "FREE" || amount === 0) {
    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const sub = await prisma.subscription.upsert({
      where: { organizationId: params.organizationId },
      update: {
        planId: plan.id,
        billingInterval: params.billingInterval,
        status: "ACTIVE",
        paymentProvider: "NONE",
        aiCreditsBalance: plan.aiCreditsMonthly,
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd
      },
      create: {
        organizationId: params.organizationId,
        planId: plan.id,
        billingInterval: params.billingInterval,
        status: "ACTIVE",
        paymentProvider: "NONE",
        aiCreditsBalance: plan.aiCreditsMonthly,
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd
      },
      include: { plan: true }
    });
    return {
      mode: "ACTIVATED_FREE",
      checkoutUrl: null,
      reference,
      subscription: sub
    };
  }

  const invoice = await prisma.invoice.create({
    data: {
      organizationId: params.organizationId,
      invoiceNumber,
      amount,
      currency,
      status: "OPEN",
      billingReason: "SUBSCRIPTION",
      provider: params.provider,
      dueDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
      lineItems: [
        {
          description: `AdPilot ${plan.name} Plan (${params.billingInterval}) — SaaS Subscription (excludes ad-account media spend)`,
          amount,
          currency
        }
      ]
    }
  });

  await prisma.paymentTransaction.create({
    data: {
      organizationId: params.organizationId,
      invoiceId: invoice.id,
      provider: params.provider,
      reference,
      amount,
      currency,
      purpose: "SUBSCRIPTION",
      creditsAdded: plan.aiCreditsMonthly,
      status: "PENDING",
      rawResponse: {
        planCode: plan.code,
        billingInterval: params.billingInterval
      }
    }
  });

  // Live Gateway Initialization when secret keys are configured
  if (params.provider === "PAYSTACK" && process.env.PAYSTACK_SECRET_KEY) {
    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: params.actorEmail,
        amount: Math.round(amount * 100), // kobo
        currency: "NGN",
        reference,
        metadata: {
          organizationId: params.organizationId,
          planCode: plan.code,
          billingInterval: params.billingInterval
        }
      })
    });
    const json = (await res.json()) as {
      status?: boolean;
      data?: { authorization_url?: string };
      message?: string;
    };
    if (!res.ok || !json.data?.authorization_url) {
      throw new AppError(
        502,
        "PAYSTACK_INIT_FAILED",
        json.message || "Paystack transaction initialization failed"
      );
    }
    return {
      mode: "REDIRECT_CHECKOUT",
      checkoutUrl: json.data.authorization_url,
      reference,
      invoice
    };
  }

  if (
    params.provider === "FLUTTERWAVE" &&
    process.env.FLUTTERWAVE_SECRET_KEY
  ) {
    const res = await fetch("https://api.flutterwave.com/v3/payments", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.FLUTTERWAVE_SECRET_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        tx_ref: reference,
        amount,
        currency: "NGN",
        redirect_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/dashboard/billing`,
        customer: { email: params.actorEmail },
        meta: {
          organizationId: params.organizationId,
          planCode: plan.code
        }
      })
    });
    const json = (await res.json()) as {
      data?: { link?: string };
      message?: string;
    };
    if (!res.ok || !json.data?.link) {
      throw new AppError(
        502,
        "FLUTTERWAVE_INIT_FAILED",
        json.message || "Flutterwave checkout initialization failed"
      );
    }
    return {
      mode: "REDIRECT_CHECKOUT",
      checkoutUrl: json.data.link,
      reference,
      invoice
    };
  }

  if (params.provider === "STRIPE" && process.env.STRIPE_SECRET_KEY) {
    const body = new URLSearchParams({
      mode: "payment",
      success_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/dashboard/billing?ref=${reference}`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/dashboard/billing`,
      client_reference_id: reference,
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][product_data][name]": `AdPilot ${plan.name} (${params.billingInterval})`,
      "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
      "line_items[0][quantity]": "1"
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: body.toString()
    });
    const json = (await res.json()) as {
      url?: string;
      error?: { message?: string };
    };
    if (!res.ok || !json.url) {
      throw new AppError(
        502,
        "STRIPE_INIT_FAILED",
        json.error?.message || "Stripe checkout session failed"
      );
    }
    return {
      mode: "REDIRECT_CHECKOUT",
      checkoutUrl: json.url,
      reference,
      invoice
    };
  }

  // Non-production / unconfigured gateway pending reference ready for webhook settlement
  return {
    mode: "PENDING_WEBHOOK_SETTLEMENT",
    checkoutUrl: null,
    reference,
    invoice,
    note: `${params.provider} live secret key is not configured; transaction ${reference} created in PENDING status awaiting verified webhook confirmation.`
  };
}

export async function topUpAiCredits(params: {
  organizationId: string;
  actorUserId: string;
  creditsPack: 100 | 500 | 2000;
  provider: "STRIPE" | "PAYSTACK" | "FLUTTERWAVE";
}) {
  const priceUsdMap = { 100: 12, 500: 49, 2000: 169 } as const;
  const amountUsd = priceUsdMap[params.creditsPack];
  const isNgn =
    params.provider === "PAYSTACK" || params.provider === "FLUTTERWAVE";
  const currency = isNgn ? "NGN" : "USD";
  const amount = isNgn ? amountUsd * 1550 : amountUsd;
  const reference = `topup_${params.provider.toLowerCase()}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

  const invoice = await prisma.invoice.create({
    data: {
      organizationId: params.organizationId,
      invoiceNumber: `TOP-${Date.now().toString().slice(-8)}`,
      amount,
      currency,
      status: "OPEN",
      billingReason: "CREDIT_TOPUP",
      provider: params.provider,
      dueDate: new Date(),
      lineItems: [
        {
          description: `${params.creditsPack} AdPilot AI Generation Credits`,
          amount,
          currency
        }
      ]
    }
  });

  const tx = await prisma.paymentTransaction.create({
    data: {
      organizationId: params.organizationId,
      invoiceId: invoice.id,
      provider: params.provider,
      reference,
      amount,
      currency,
      purpose: "TOPUP",
      creditsAdded: params.creditsPack,
      status: "PENDING"
    }
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.actorUserId,
    action: "AI_CREDIT_TOPUP_INITIATED",
    entityType: "PaymentTransaction",
    entityId: tx.id,
    metadata: { creditsPack: params.creditsPack, provider: params.provider }
  });

  return { reference, invoice, transaction: tx };
}

export async function processVerifiedPaymentWebhook(params: {
  provider: "STRIPE" | "PAYSTACK" | "FLUTTERWAVE";
  rawBody: string;
  signatureHeader: string | null;
}): Promise<{ status: string; eventId: string }> {
  let validSignature = false;

  if (params.provider === "STRIPE") {
    const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
    validSignature = verifyStripeWebhookSignature(
      params.rawBody,
      params.signatureHeader,
      secret
    );
  } else if (params.provider === "PAYSTACK") {
    const secret =
      process.env.PAYSTACK_WEBHOOK_SECRET ||
      process.env.PAYSTACK_SECRET_KEY ||
      "";
    validSignature = verifyHmacSignature({
      rawBody: params.rawBody,
      signature: params.signatureHeader || "",
      secret,
      algorithm: "sha512"
    });
  } else if (params.provider === "FLUTTERWAVE") {
    const expectedHash = process.env.FLUTTERWAVE_WEBHOOK_HASH || "";
    const provided = (params.signatureHeader || "").trim();
    if (
      expectedHash &&
      provided &&
      Buffer.byteLength(expectedHash) === Buffer.byteLength(provided)
    ) {
      validSignature = crypto.timingSafeEqual(
        Buffer.from(expectedHash),
        Buffer.from(provided)
      );
    }
  }

  if (!validSignature) {
    await recordAuditLog({
      action: "WEBHOOK_SIGNATURE_REJECTED",
      entityType: "WebhookEvent",
      severity: "CRITICAL",
      metadata: { provider: params.provider }
    });
    throw new AppError(
      401,
      "INVALID_WEBHOOK_SIGNATURE",
      `Rejected ${params.provider} webhook with invalid or missing cryptographic signature`
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(params.rawBody) as Record<string, unknown>;
  } catch {
    throw new AppError(400, "INVALID_WEBHOOK_JSON", "Malformed JSON webhook body");
  }

  const externalEventId = String(
    payload.id ||
      (payload.data as { id?: string | number; reference?: string } | undefined)
        ?.id ||
      (payload.data as { reference?: string } | undefined)?.reference ||
      crypto.createHash("sha256").update(params.rawBody).digest("hex")
  );
  const eventType = String(payload.type || payload.event || "payment.event");

  // Idempotent webhook deduplication
  const existing = await prisma.webhookEvent.findUnique({
    where: {
      provider_externalEventId: {
        provider: params.provider,
        externalEventId
      }
    }
  });

  if (existing) {
    return { status: "DUPLICATE_IGNORED", eventId: existing.id };
  }

  const webhookRecord = await prisma.webhookEvent.create({
    data: {
      provider: params.provider,
      externalEventId,
      eventType,
      signatureValid: true,
      status: "PROCESSED",
      payload: payload as Prisma.InputJsonValue,
      processedAt: new Date()
    }
  });

  const dataObj = (payload.data || {}) as Record<string, unknown>;
  const reference = String(
    dataObj.reference ||
      dataObj.tx_ref ||
      dataObj.client_reference_id ||
      ""
  );

  if (reference) {
    const txRecord = await prisma.paymentTransaction.findUnique({
      where: { reference }
    });

    if (txRecord && txRecord.status !== "SUCCEEDED") {
      const isFailure =
        eventType.includes("failed") || dataObj.status === "failed";

      if (isFailure) {
        await prisma.$transaction([
          prisma.paymentTransaction.update({
            where: { id: txRecord.id },
            data: {
              status: "FAILED",
              failureReason: "Payment declined by gateway"
            }
          }),
          prisma.subscription.updateMany({
            where: { organizationId: txRecord.organizationId },
            data: {
              status: "PAST_DUE",
              failedPaymentCount: { increment: 1 },
              lastPaymentError: "Subscription charge failed"
            }
          })
        ]);

        await createNotification({
          organizationId: txRecord.organizationId,
          type: "BILLING_ALERT",
          title: "Subscription payment failed",
          message:
            "Your payment could not be processed. Update your payment method in Billing to avoid interruption.",
          actionUrl: "/dashboard/billing"
        });
      } else {
        const rawMeta = (txRecord.rawResponse || {}) as {
          planCode?: string;
          billingInterval?: string;
        };
        await prisma.$transaction(async (tx) => {
          await tx.paymentTransaction.update({
            where: { id: txRecord.id },
            data: {
              status: "SUCCEEDED",
              externalTransactionId: externalEventId,
              verifiedAt: new Date()
            }
          });

          if (txRecord.invoiceId) {
            await tx.invoice.update({
              where: { id: txRecord.invoiceId },
              data: { status: "PAID", paidAt: new Date() }
            });
          }

          if (txRecord.purpose === "TOPUP") {
            await tx.subscription.update({
              where: { organizationId: txRecord.organizationId },
              data: {
                aiCreditsBalance: { increment: txRecord.creditsAdded }
              }
            });
          } else if (rawMeta.planCode) {
            const targetPlan = await tx.plan.findUnique({
              where: { code: rawMeta.planCode }
            });
            if (targetPlan) {
              const days = rawMeta.billingInterval === "ANNUAL" ? 365 : 30;
              await tx.subscription.update({
                where: { organizationId: txRecord.organizationId },
                data: {
                  planId: targetPlan.id,
                  billingInterval: rawMeta.billingInterval || "MONTHLY",
                  status: "ACTIVE",
                  paymentProvider: params.provider,
                  aiCreditsBalance: { increment: targetPlan.aiCreditsMonthly },
                  failedPaymentCount: 0,
                  lastPaymentError: null,
                  currentPeriodStart: new Date(),
                  currentPeriodEnd: new Date(
                    Date.now() + days * 24 * 60 * 60 * 1000
                  )
                }
              });
            }
          }
        });
      }
    }
  }

  return { status: "PROCESSED", eventId: webhookRecord.id };
}
