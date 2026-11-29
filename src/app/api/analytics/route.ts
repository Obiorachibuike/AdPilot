import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import {
  exportAnalyticsCsv,
  exportAnalyticsPdfBuffer,
  getSeparatedAnalyticsReport
} from "@/server/services/analytics";

export async function GET(req: Request) {
  try {
    const { organizationId, organization } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );
    const url = new URL(req.url);
    const format = url.searchParams.get("format");
    const days = Number(url.searchParams.get("days") || 30);
    const provider = url.searchParams.get("provider");
    const clientId = url.searchParams.get("clientId");

    if (format === "csv") {
      const channelType = url.searchParams.get("channelType") as
        | "ORGANIC"
        | "PAID"
        | null;
      const csv = await exportAnalyticsCsv({
        organizationId,
        channelType: channelType ?? undefined,
        days
      });
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="adpilot-analytics-${organization.slug}.csv"`
        }
      });
    }

    if (format === "pdf") {
      const pdfBuf = await exportAnalyticsPdfBuffer({
        organizationId,
        organizationName: organization.name,
        days
      });
      return new NextResponse(new Uint8Array(pdfBuf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="adpilot-report-${organization.slug}.pdf"`
        }
      });
    }

    const report = await getSeparatedAnalyticsReport({
      organizationId,
      clientId,
      provider,
      days
    });

    return NextResponse.json(report);
  } catch (err) {
    return handleApiError(err);
  }
}

const AttributionSchema = z.object({
  campaignId: z.string().nullable().optional(),
  contentPostId: z.string().nullable().optional(),
  eventName: z.enum(["PAGE_VIEW", "LEAD", "SIGNUP", "ADD_TO_CART", "PURCHASE"]),
  sourcePlatform: z.string().optional(),
  utmSource: z.string().optional(),
  utmMedium: z.string().optional(),
  utmCampaign: z.string().optional(),
  value: z.number().min(0).default(0),
  currency: z.string().default("USD")
});

export async function POST(req: Request) {
  try {
    const body = AttributionSchema.parse(await req.json());
    const { organizationId } = await resolveAuthorizedOrgRequest(req, "EDITOR");

    const event = await prisma.attributionEvent.create({
      data: {
        organizationId,
        campaignId: body.campaignId ?? null,
        contentPostId: body.contentPostId ?? null,
        eventName: body.eventName,
        eventId: `attr_${Date.now()}_${crypto.randomBytes(5).toString("hex")}`,
        sourcePlatform: body.sourcePlatform ?? null,
        utmSource: body.utmSource ?? null,
        utmMedium: body.utmMedium ?? null,
        utmCampaign: body.utmCampaign ?? null,
        value: body.value,
        currency: body.currency,
        verified: true
      }
    });

    return NextResponse.json(
      {
        event: {
          ...event,
          value: Number(event.value)
        }
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
