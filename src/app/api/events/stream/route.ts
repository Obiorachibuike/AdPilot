import { resolveAuthorizedOrgRequest } from "@/server/auth/request-org";
import { handleApiError } from "@/server/errors";
import { subscribeOrganizationEvents } from "@/server/services/events";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { organizationId } = await resolveAuthorizedOrgRequest(
      req,
      "CLIENT_VIEWER"
    );

    const encoder = new TextEncoder();
    let cleanup: (() => void) | null = null;

    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            `event: connected\ndata: ${JSON.stringify({ organizationId, status: "live" })}\n\n`
          )
        );

        const unsubscribe = subscribeOrganizationEvents(
          organizationId,
          (msg) => {
            try {
              controller.enqueue(
                encoder.encode(
                  `id: ${msg.id}\nevent: ${msg.event}\ndata: ${JSON.stringify(msg.data)}\n\n`
                )
              );
            } catch {
              // Stream already closed
            }
          }
        );

        const keepAlive = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": heartbeat\n\n"));
          } catch {
            clearInterval(keepAlive);
          }
        }, 20_000);

        cleanup = () => {
          clearInterval(keepAlive);
          unsubscribe();
        };
      },
      cancel() {
        cleanup?.();
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive"
      }
    });
  } catch (err) {
    return handleApiError(err);
  }
}
