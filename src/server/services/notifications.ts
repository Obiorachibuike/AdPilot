import { prisma } from "@/server/db/client";
import { emitOrganizationEvent } from "@/server/services/events";
import type { Prisma } from "@prisma/client";

export type NotificationType =
  | "AI_COMPLETE"
  | "AD_READY"
  | "APPROVAL_REQUIRED"
  | "POST_PUBLISHED"
  | "POST_SANDBOX_SIMULATED"
  | "POST_SANDBOX_PARTIAL"
  | "POST_SANDBOX_FAILED"
  | "POST_FAILED"
  | "CAMPAIGN_REJECTED"
  | "BUDGET_LIMIT"
  | "CAMPAIGN_ATTENTION"
  | "ANALYTICS_READY"
  | "BILLING_ALERT";

export async function createNotification(params: {
  organizationId: string;
  userId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  actionUrl?: string;
  sendEmail?: boolean;
  sendWhatsApp?: boolean;
  whatsappPhone?: string;
  metadata?: Record<string, unknown>;
}) {
  const inApp = await prisma.notification.create({
    data: {
      organizationId: params.organizationId,
      userId: params.userId ?? null,
      type: params.type,
      channel: "IN_APP",
      title: params.title,
      message: params.message,
      actionUrl: params.actionUrl ?? null,
      deliveryStatus: "DELIVERED",
      metadata: (params.metadata ?? undefined) as
        | Prisma.InputJsonValue
        | undefined
    }
  });

  emitOrganizationEvent(params.organizationId, "notification.created", {
    id: inApp.id,
    type: inApp.type,
    title: inApp.title,
    message: inApp.message,
    actionUrl: inApp.actionUrl
  });

  if (params.sendEmail) {
    const emailWebhookUrl = process.env.EMAIL_WEBHOOK_URL;
    let deliveryStatus = "SKIPPED";
    if (emailWebhookUrl) {
      try {
        const res = await fetch(emailWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.EMAIL_FROM || "notifications@adpilot.io",
            subject: `[AdPilot] ${params.title}`,
            text: params.message,
            actionUrl: params.actionUrl
          })
        });
        deliveryStatus = res.ok ? "SENT" : "FAILED";
      } catch {
        deliveryStatus = "FAILED";
      }
    }
    await prisma.notification.create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId ?? null,
        type: params.type,
        channel: "EMAIL",
        title: params.title,
        message: params.message,
        actionUrl: params.actionUrl ?? null,
        deliveryStatus
      }
    });
  }

  if (params.sendWhatsApp && params.whatsappPhone) {
    const waToken = process.env.WHATSAPP_BUSINESS_TOKEN;
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    let deliveryStatus = "SKIPPED";
    if (waToken && phoneId) {
      try {
        const res = await fetch(
          `https://graph.facebook.com/v21.0/${phoneId}/messages`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${waToken}`,
              "Content-Type": "application/json"
            },
            body: JSON.stringify({
              messaging_product: "whatsapp",
              to: params.whatsappPhone,
              type: "template",
              template: {
                name: "adpilot_status_alert",
                language: { code: "en_US" },
                components: [
                  {
                    type: "body",
                    parameters: [
                      { type: "text", text: params.title },
                      { type: "text", text: params.message.slice(0, 200) }
                    ]
                  }
                ]
              }
            })
          }
        );
        deliveryStatus = res.ok ? "SENT" : "FAILED";
      } catch {
        deliveryStatus = "FAILED";
      }
    }
    await prisma.notification.create({
      data: {
        organizationId: params.organizationId,
        userId: params.userId ?? null,
        type: params.type,
        channel: "WHATSAPP",
        title: params.title,
        message: params.message,
        actionUrl: params.actionUrl ?? null,
        deliveryStatus
      }
    });
  }

  return inApp;
}
