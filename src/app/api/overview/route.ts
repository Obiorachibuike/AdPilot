import { NextResponse } from "next/server";
import { prisma } from "@/server/db/client";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { getSeparatedAnalyticsReport } from "@/server/services/analytics";

export async function GET(req: Request) {
  try {
    const { organizationId, organization, membership, auth } =
      await resolveAuthorizedOrgRequest(req, "CLIENT_VIEWER");

    const [
      socialAccounts,
      adAccounts,
      recentAds,
      recentPosts,
      scheduledPosts,
      publishedCount,
      failedResults,
      pendingApprovals,
      upcomingSchedules,
      campaigns,
      notifications,
      subscription,
      analytics
    ] = await Promise.all([
      prisma.socialAccount.findMany({
        where: { organizationId },
        include: { socialConnection: { select: { status: true, isSandbox: true } } },
        orderBy: { createdAt: "desc" }
      }),
      prisma.advertisingAccount.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" }
      }),
      prisma.advertisement.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 6
      }),
      prisma.contentPost.findMany({
        where: { organizationId },
        include: { platforms: true },
        orderBy: { createdAt: "desc" },
        take: 8
      }),
      prisma.contentPost.count({
        where: { organizationId, status: "SCHEDULED" }
      }),
      prisma.contentPost.count({
        where: {
          organizationId,
          status: { in: ["PUBLISHED", "PARTIALLY_PUBLISHED"] }
        }
      }),
      prisma.publishingResult.findMany({
        where: { organizationId, status: "FAILED" },
        orderBy: { createdAt: "desc" },
        take: 6
      }),
      prisma.approvalRequest.findMany({
        where: { organizationId, status: "PENDING" },
        include: {
          contentPost: { select: { id: true, title: true } },
          campaign: { select: { id: true, name: true } },
          requestedBy: { select: { fullName: true, email: true } }
        },
        orderBy: { createdAt: "desc" },
        take: 8
      }),
      prisma.publishingSchedule.findMany({
        where: { organizationId, status: "ACTIVE" },
        include: {
          contentPost: {
            select: { id: true, title: true, status: true, platforms: true }
          }
        },
        orderBy: { scheduledAt: "asc" },
        take: 6
      }),
      prisma.campaign.findMany({
        where: { organizationId },
        include: { budgets: true, platforms: true },
        orderBy: { createdAt: "desc" },
        take: 6
      }),
      prisma.notification.findMany({
        where: { organizationId, channel: "IN_APP" },
        orderBy: { createdAt: "desc" },
        take: 8
      }),
      prisma.subscription.findUnique({
        where: { organizationId },
        include: { plan: true }
      }),
      getSeparatedAnalyticsReport({ organizationId, days: 14 })
    ]);

    return NextResponse.json({
      user: auth.user,
      organization,
      role: membership.role,
      subscription: subscription
        ? {
            ...subscription,
            storageBytesUsed: Number(subscription.storageBytesUsed)
          }
        : null,
      counts: {
        connectedSocialAccounts: socialAccounts.length,
        connectedAdAccounts: adAccounts.length,
        scheduledPosts,
        publishedPosts: publishedCount,
        failedAttempts: failedResults.length,
        pendingApprovals: pendingApprovals.length,
        activeCampaigns: campaigns.filter((c) => c.status === "PUBLISHED")
          .length,
        totalAdSpendUsd: analytics.paidSummary.spend
      },
      socialAccounts,
      adAccounts,
      recentAds,
      recentPosts,
      failedResults,
      pendingApprovals,
      upcomingSchedules,
      campaigns,
      notifications,
      timeline: analytics.timeline,
      paidSummary: analytics.paidSummary,
      organicSummary: analytics.organicSummary
    });
  } catch (err) {
    return handleApiError(err);
  }
}
