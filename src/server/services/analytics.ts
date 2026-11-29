import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { prisma } from "@/server/db/client";

export async function getSeparatedAnalyticsReport(params: {
  organizationId: string;
  clientId?: string | null;
  provider?: string | null;
  days?: number;
}) {
  const days = Math.min(365, Math.max(1, params.days ?? 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const whereBase = {
    organizationId: params.organizationId,
    metricDate: { gte: since },
    ...(params.clientId ? { clientId: params.clientId } : {}),
    ...(params.provider ? { provider: params.provider } : {})
  };

  const [organicRows, paidRows, attributionEvents, publishedPostsCount] =
    await Promise.all([
      prisma.performanceMetric.findMany({
        where: { ...whereBase, channelType: "ORGANIC" },
        include: { contentPost: true },
        orderBy: { metricDate: "asc" }
      }),
      prisma.performanceMetric.findMany({
        where: { ...whereBase, channelType: "PAID" },
        include: { campaign: true, adCreative: true },
        orderBy: { metricDate: "asc" }
      }),
      prisma.attributionEvent.findMany({
        where: {
          organizationId: params.organizationId,
          occurredAt: { gte: since }
        },
        orderBy: { occurredAt: "desc" },
        take: 100
      }),
      prisma.contentPost.count({
        where: {
          organizationId: params.organizationId,
          status: { in: ["PUBLISHED", "PARTIALLY_PUBLISHED"] },
          ...(params.clientId ? { clientId: params.clientId } : {})
        }
      })
    ]);

  // Organic Summary (never inventing unavailable metrics: watchTime/linkClicks stay null if not reported)
  const organicWatchRows = organicRows.filter(
    (r) => r.watchTimeSeconds !== null
  );
  const organicLinkRows = organicRows.filter((r) => r.linkClicks !== null);
  const organicFollowerRows = organicRows.filter(
    (r) => r.followerGrowth !== null
  );

  const organicSummary = {
    publishedPosts: publishedPostsCount,
    reach: organicRows.reduce((s, r) => s + r.reach, 0),
    impressions: organicRows.reduce((s, r) => s + r.impressions, 0),
    engagements: organicRows.reduce((s, r) => s + r.engagements, 0),
    likes: organicRows.reduce((s, r) => s + r.likes, 0),
    comments: organicRows.reduce((s, r) => s + r.comments, 0),
    shares: organicRows.reduce((s, r) => s + r.shares, 0),
    videoViews: organicRows.reduce((s, r) => s + r.videoViews, 0),
    watchTimeSeconds:
      organicWatchRows.length > 0
        ? organicWatchRows.reduce((s, r) => s + (r.watchTimeSeconds ?? 0), 0)
        : null,
    followerGrowth:
      organicFollowerRows.length > 0
        ? organicFollowerRows.reduce((s, r) => s + (r.followerGrowth ?? 0), 0)
        : null,
    linkClicks:
      organicLinkRows.length > 0
        ? organicLinkRows.reduce((s, r) => s + (r.linkClicks ?? 0), 0)
        : null
  };

  // Paid Summary (Platform-Reported vs Independently Verified Attribution)
  const spend = paidRows.reduce((s, r) => s + Number(r.spend), 0);
  const impressions = paidRows.reduce((s, r) => s + r.impressions, 0);
  const reach = paidRows.reduce((s, r) => s + r.reach, 0);
  const clicks = paidRows.reduce((s, r) => s + r.clicks, 0);
  const platformConversions = paidRows.reduce((s, r) => s + r.conversions, 0);
  const leads = paidRows.reduce((s, r) => s + r.leads, 0);
  const purchases = paidRows.reduce((s, r) => s + r.purchases, 0);
  const platformRevenue = paidRows.reduce((s, r) => s + Number(r.revenue), 0);

  const verifiedConversions = attributionEvents.filter(
    (e) =>
      e.verified &&
      (e.eventName === "PURCHASE" ||
        e.eventName === "LEAD" ||
        e.eventName === "SIGNUP")
  ).length;
  const verifiedRevenue = attributionEvents
    .filter((e) => e.verified && e.eventName === "PURCHASE")
    .reduce((s, e) => s + Number(e.value), 0);

  const paidSummary = {
    spend: Number(spend.toFixed(2)),
    impressions,
    reach,
    clicks,
    ctr:
      impressions > 0 ? Number(((clicks / impressions) * 100).toFixed(2)) : 0,
    cpc: clicks > 0 ? Number((spend / clicks).toFixed(2)) : 0,
    cpm: impressions > 0 ? Number(((spend / impressions) * 1000).toFixed(2)) : 0,
    platformReported: {
      conversions: platformConversions,
      leads,
      purchases,
      revenue: Number(platformRevenue.toFixed(2)),
      cpa:
        platformConversions > 0
          ? Number((spend / platformConversions).toFixed(2))
          : 0,
      roas: spend > 0 ? Number((platformRevenue / spend).toFixed(2)) : 0
    },
    verifiedAttribution: {
      conversions: verifiedConversions,
      revenue: Number(verifiedRevenue.toFixed(2)),
      cpa:
        verifiedConversions > 0
          ? Number((spend / verifiedConversions).toFixed(2))
          : 0,
      roas: spend > 0 ? Number((verifiedRevenue / spend).toFixed(2)) : 0
    },
    frequency:
      reach > 0 ? Number((impressions / reach).toFixed(2)) : 0
  };

  // Historical daily chart series
  const timelineMap = new Map<
    string,
    {
      date: string;
      organicReach: number;
      organicEngagements: number;
      paidSpend: number;
      paidClicks: number;
      paidRevenue: number;
    }
  >();

  for (const r of organicRows) {
    const day = r.metricDate.toISOString().slice(0, 10);
    const cur = timelineMap.get(day) ?? {
      date: day,
      organicReach: 0,
      organicEngagements: 0,
      paidSpend: 0,
      paidClicks: 0,
      paidRevenue: 0
    };
    cur.organicReach += r.reach;
    cur.organicEngagements += r.engagements;
    timelineMap.set(day, cur);
  }

  for (const r of paidRows) {
    const day = r.metricDate.toISOString().slice(0, 10);
    const cur = timelineMap.get(day) ?? {
      date: day,
      organicReach: 0,
      organicEngagements: 0,
      paidSpend: 0,
      paidClicks: 0,
      paidRevenue: 0
    };
    cur.paidSpend = Number((cur.paidSpend + Number(r.spend)).toFixed(2));
    cur.paidClicks += r.clicks;
    cur.paidRevenue = Number((cur.paidRevenue + Number(r.revenue)).toFixed(2));
    timelineMap.set(day, cur);
  }

  // Platform comparison breakdown
  const platformMap = new Map<
    string,
    {
      provider: string;
      channelType: string;
      impressions: number;
      reach: number;
      engagements: number;
      clicks: number;
      spend: number;
      conversions: number;
    }
  >();

  for (const r of [...organicRows, ...paidRows]) {
    const key = `${r.channelType}:${r.provider}`;
    const cur = platformMap.get(key) ?? {
      provider: r.provider,
      channelType: r.channelType,
      impressions: 0,
      reach: 0,
      engagements: 0,
      clicks: 0,
      spend: 0,
      conversions: 0
    };
    cur.impressions += r.impressions;
    cur.reach += r.reach;
    cur.engagements += r.engagements;
    cur.clicks += r.clicks;
    cur.spend = Number((cur.spend + Number(r.spend)).toFixed(2));
    cur.conversions += r.conversions;
    platformMap.set(key, cur);
  }

  return {
    windowDays: days,
    organicSummary,
    paidSummary,
    timeline: [...timelineMap.values()].sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    platformBreakdown: [...platformMap.values()],
    recentAttributionEvents: attributionEvents
  };
}

export async function exportAnalyticsCsv(params: {
  organizationId: string;
  channelType?: "ORGANIC" | "PAID";
  days?: number;
}): Promise<string> {
  const days = Math.min(365, Math.max(1, params.days ?? 30));
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.performanceMetric.findMany({
    where: {
      organizationId: params.organizationId,
      metricDate: { gte: since },
      ...(params.channelType ? { channelType: params.channelType } : {})
    },
    orderBy: { metricDate: "desc" }
  });

  const headers = [
    "Date",
    "ChannelType",
    "SourceTruth",
    "Provider",
    "Impressions",
    "Reach",
    "Engagements",
    "Likes",
    "Comments",
    "Shares",
    "VideoViews",
    "WatchTimeSeconds",
    "Clicks",
    "SpendUSD",
    "Conversions",
    "RevenueUSD"
  ];

  const lines = [headers.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.metricDate.toISOString().slice(0, 10),
        r.channelType,
        r.sourceTruth,
        r.provider,
        r.impressions,
        r.reach,
        r.engagements,
        r.likes,
        r.comments,
        r.shares,
        r.videoViews,
        r.watchTimeSeconds ?? "",
        r.clicks,
        Number(r.spend).toFixed(2),
        r.conversions,
        Number(r.revenue).toFixed(2)
      ].join(",")
    );
  }

  return lines.join("\n");
}

export async function exportAnalyticsPdfBuffer(params: {
  organizationId: string;
  organizationName: string;
  days?: number;
}): Promise<Buffer> {
  const report = await getSeparatedAnalyticsReport({
    organizationId: params.organizationId,
    days: params.days
  });

  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

  page.drawRectangle({
    x: 0,
    y: 720,
    width: 612,
    height: 72,
    color: rgb(0.06, 0.09, 0.14)
  });

  page.drawText(`AdPilot Performance Report — ${params.organizationName}`, {
    x: 40,
    y: 752,
    size: 16,
    font: fontBold,
    color: rgb(0.95, 0.97, 0.99)
  });
  page.drawText(
    `Window: Last ${report.windowDays} days | Generated UTC: ${new Date().toISOString().slice(0, 19)}`,
    {
      x: 40,
      y: 733,
      size: 9,
      font: fontRegular,
      color: rgb(0.4, 0.85, 0.65)
    }
  );

  let y = 685;
  page.drawText("1. ORGANIC PUBLISHING ANALYTICS", {
    x: 40,
    y,
    size: 12,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.14)
  });
  y -= 22;

  const orgLines = [
    `Published Posts: ${report.organicSummary.publishedPosts}`,
    `Reach: ${report.organicSummary.reach.toLocaleString()}   |   Impressions: ${report.organicSummary.impressions.toLocaleString()}`,
    `Engagements: ${report.organicSummary.engagements.toLocaleString()} (Likes: ${report.organicSummary.likes}, Comments: ${report.organicSummary.comments}, Shares: ${report.organicSummary.shares})`,
    `Video Views: ${report.organicSummary.videoViews.toLocaleString()}   |   Watch Time: ${report.organicSummary.watchTimeSeconds !== null ? `${report.organicSummary.watchTimeSeconds}s` : "Not exposed by provider"}`
  ];
  for (const line of orgLines) {
    page.drawText(line, { x: 48, y, size: 10, font: fontRegular });
    y -= 16;
  }

  y -= 18;
  page.drawText("2. PAID ADVERTISING ANALYTICS (SEPARATED BY ATTRIBUTION SOURCE)", {
    x: 40,
    y,
    size: 12,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.14)
  });
  y -= 22;

  const paidLines = [
    `Total Ad Spend: $${report.paidSummary.spend.toFixed(2)}   |   Impressions: ${report.paidSummary.impressions.toLocaleString()}   |   Clicks: ${report.paidSummary.clicks.toLocaleString()}`,
    `CTR: ${report.paidSummary.ctr}%   |   CPC: $${report.paidSummary.cpc.toFixed(2)}   |   CPM: $${report.paidSummary.cpm.toFixed(2)}   |   Frequency: ${report.paidSummary.frequency}x`,
    `Platform-Reported Attribution -> Conversions: ${report.paidSummary.platformReported.conversions} | Revenue: $${report.paidSummary.platformReported.revenue.toFixed(2)} | ROAS: ${report.paidSummary.platformReported.roas}x`,
    `Independently Verified Attribution -> Conversions: ${report.paidSummary.verifiedAttribution.conversions} | Revenue: $${report.paidSummary.verifiedAttribution.revenue.toFixed(2)} | ROAS: ${report.paidSummary.verifiedAttribution.roas}x`
  ];
  for (const line of paidLines) {
    page.drawText(line, { x: 48, y, size: 10, font: fontRegular });
    y -= 16;
  }

  y -= 18;
  page.drawText("3. CHANNEL BREAKDOWN", {
    x: 40,
    y,
    size: 12,
    font: fontBold,
    color: rgb(0.06, 0.09, 0.14)
  });
  y -= 20;

  for (const item of report.platformBreakdown.slice(0, 12)) {
    page.drawText(
      `[${item.channelType}] ${item.provider}: ${item.impressions.toLocaleString()} impr | ${item.clicks} clicks | Spend $${item.spend.toFixed(2)} | Conv ${item.conversions}`,
      { x: 48, y, size: 9, font: fontRegular }
    );
    y -= 14;
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
