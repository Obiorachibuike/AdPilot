import { EventEmitter } from "node:events";

export interface SseEventMessage {
  id: string;
  organizationId: string;
  event:
    | "job.progress"
    | "job.completed"
    | "job.failed"
    | "notification.created"
    | "approval.updated"
    | "post.published"
    | "post.sandbox_simulated"
    | "post.sandbox_partial"
    | "post.sandbox_failed"
    | "campaign.updated";
  data: Record<string, unknown>;
  timestamp: string;
}

const globalEmitter = globalThis as unknown as {
  adpilotSseEmitter?: EventEmitter;
};

const emitter = globalEmitter.adpilotSseEmitter ?? new EventEmitter();
emitter.setMaxListeners(500);
globalEmitter.adpilotSseEmitter = emitter;

export function emitOrganizationEvent(
  organizationId: string,
  event: SseEventMessage["event"],
  data: Record<string, unknown>
): void {
  const payload: SseEventMessage = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    organizationId,
    event,
    data,
    timestamp: new Date().toISOString()
  };
  emitter.emit(`org:${organizationId}`, payload);
}

export function subscribeOrganizationEvents(
  organizationId: string,
  listener: (msg: SseEventMessage) => void
): () => void {
  const channel = `org:${organizationId}`;
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}
