import { test, expect } from "@playwright/test";
import sharp from "sharp";

test.describe("AdPilot End-to-End Browser Journeys", () => {
  test("Landing page renders brand tagline, plans, and navigates to Sign In", async ({
    page
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", {
        name: /Create ads\. Prepare every channel\./i
      })
    ).toBeVisible();
    await expect(page.getByText("Transparent Subscription Plans")).toBeVisible();

    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test("Owner signs in, creates AI and draft ads, opens Admin, and sees truthful platform availability", async ({
    page
  }) => {
    const seedOwnerKey = process.env.SEED_OWNER_KEY?.trim();
    if (!seedOwnerKey) {
      throw new Error("Set SEED_OWNER_KEY to run the seeded super-admin browser test.");
    }
    await page.goto("/login");
    await page.getByLabel("Email address").fill("admin@adpilot.io");
    await page.getByLabel("Password").fill(seedOwnerKey);
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page).toHaveURL(/\/dashboard/);

    // Verify Beginner UX: all 4 primary actions immediately visible
    await expect(
      page.getByRole("heading", { name: "Create Ad with AI" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Upload Existing Ad" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Schedule Sandbox Test" })
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Plan Paid Campaign" })
    ).toBeVisible();

    // 1. Test AI Ad Creation Engine + Side-by-Side Platform Adaptation
    await page.getByRole("link", { name: "Create Ad", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "AI Ad Creation Engine" })
    ).toBeVisible();

    await page
      .getByPlaceholder("e.g. Zuri Vitamin C Serum")
      .fill("Zuri Marula Night Oil");
    await page
      .getByPlaceholder(/Cold-pressed botanical serum/i)
      .fill("Cold-pressed botanical night oil for deep overnight hydration.");
    await page
      .getByRole("button", { name: "Generate Ad Variations" })
      .click();

    await expect(
      page.getByRole("button", { name: "Variation 1" })
    ).toBeVisible({ timeout: 20000 });

    await page
      .getByRole("button", { name: "Side-by-Side Platform Adaptation" })
      .click();
    await expect(
      page.getByText("Side-by-Side Platform Adaptation (Original Preserved)")
    ).toBeVisible({ timeout: 15000 });

    // 2. Test Existing Ad Upload WITHOUT AI Generation
    await page.getByRole("link", { name: "Existing Ads" }).click();
    await expect(
      page.getByRole("heading", { name: "Upload Existing Ads" })
    ).toBeVisible();

    const pngBuffer = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 3,
        background: { r: 16, g: 185, b: 129 }
      }
    })
      .png()
      .toBuffer();

    const uniqueStamp = Date.now();
    const uniqueFileName = `e2e-uploaded-banner-${uniqueStamp}.png`;
    const uniqueCaption = `Authentic uploaded ad caption saved as a draft without AI generation (${uniqueStamp}).`;

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: uniqueFileName,
      mimeType: "image/png",
      buffer: pngBuffer
    });

    await expect(
      page.getByText(uniqueFileName, { exact: true })
    ).toBeVisible({
      timeout: 15000
    });

    await page
      .getByPlaceholder(/Paste your finished ad caption here/i)
      .fill(uniqueCaption);
    await page.getByRole("button", { name: "Save as Draft" }).click();

    await expect(page).toHaveURL(/\/dashboard\/published/, { timeout: 15000 });
    await expect(page.getByText(uniqueCaption)).toBeVisible();

    // 3. Test Separated Organic & Paid Analytics
    await page.getByRole("link", { name: "Analytics" }).click();
    await expect(
      page.getByRole("button", { name: "Organic Content Analytics" })
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Paid Advertising & Attribution" })
      .click();
    await expect(
      page.getByText("Verified First-Party Attribution")
    ).toBeVisible();

    // 4. Test the workspace-backed Marketing Assistant slide-over
    await page.getByRole("button", { name: "Marketing Assistant" }).click();
    await expect(
      page.getByRole("heading", { name: "AdPilot Marketing Assistant" })
    ).toBeVisible();
    await page.getByPlaceholder("Ask about your workspace...").fill("Analyze my campaign");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(
      page.getByText("Analyze my campaign", { exact: true })
    ).toBeVisible();

    // 5. Test Super-Admin Console & Dynamic AI Registry
    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: "AdPilot Administrator Console" })
    ).toBeVisible();
    await expect(
      page.getByText("Configured AI Provider Registry (Priority Ordered)")
    ).toBeVisible();

    await page.goto("/dashboard/platforms");
    await expect(
      page.getByText(/Live OAuth account linking is unavailable/)
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /OAuth 2\.0 PKCE/ })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Connect Dev Sandbox/ }).first()
    ).toBeVisible();
  });
});
