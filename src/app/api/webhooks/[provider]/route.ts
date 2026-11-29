import { NextResponse } from "next/server";
import { AppError, handleApiError } from "@/server/errors";
import { processVerifiedPaymentWebhook } from "@/server/services/billing";

export async function POST(
  req: Request,
  context: { params: Promise<{ provider: string }> }
) {
  try {
    const { provider } = await context.params;
    const rawBody = await req.text();
    const upper = provider.toUpperCase();

    if (upper === "STRIPE") {
      const sig = req.headers.get("stripe-signature");
      const res = await processVerifiedPaymentWebhook({
        provider: "STRIPE",
        rawBody,
        signatureHeader: sig
      });
      return NextResponse.json(res);
    }

    if (upper === "PAYSTACK") {
      const sig = req.headers.get("x-paystack-signature");
      const res = await processVerifiedPaymentWebhook({
        provider: "PAYSTACK",
        rawBody,
        signatureHeader: sig
      });
      return NextResponse.json(res);
    }

    if (upper === "FLUTTERWAVE") {
      const sig = req.headers.get("verif-hash");
      const res = await processVerifiedPaymentWebhook({
        provider: "FLUTTERWAVE",
        rawBody,
        signatureHeader: sig
      });
      return NextResponse.json(res);
    }

    throw new AppError(
      400,
      "UNSUPPORTED_WEBHOOK_PROVIDER",
      `Unsupported webhook provider: ${provider}`
    );
  } catch (err) {
    return handleApiError(err);
  }
}
