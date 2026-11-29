import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { runMarketingAssistantTurn } from "@/server/services/ai";

const AssistantSchema = z.object({
  message: z.string().min(2).max(2000)
});

export async function POST(req: Request) {
  try {
    const body = AssistantSchema.parse(await req.json());
    const { organizationId, auth } = await resolveAuthorizedOrgRequest(
      req,
      "EDITOR"
    );

    const response = await runMarketingAssistantTurn({
      organizationId,
      userId: auth.user.id,
      message: body.message
    });

    return NextResponse.json(response);
  } catch (err) {
    return handleApiError(err);
  }
}
