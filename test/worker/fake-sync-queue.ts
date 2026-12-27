import { createExecutionContext, createMessageBatch, getQueueResult } from "cloudflare:test";
import type { SyncConsumer } from "@worker/modules/sync/sync.consumer";
import { maxRetries, type SyncMessage } from "@worker/modules/sync/sync.messages";
import { vi } from "vitest";

/** Keeps what is sent in `waiting`, for the test to deliver when and how it wants. */
export function fakeSyncQueue() {
  const waiting: SyncMessage[] = [];
  return {
    waiting,
    send: vi.fn(async (message: SyncMessage) => {
      waiting.push(message);
      return {} as QueueSendResponse;
    }),
    sendBatch: vi.fn(async (messages: Iterable<MessageSendRequest<SyncMessage>>) => {
      const bodies = Array.from(messages, ({ body }) => body);
      if (bodies.length > 100) {
        throw new Error("Cloudflare takes up to 100 messages at once");
      }
      waiting.push(...bodies);
      return {} as QueueSendBatchResponse;
    }),
  };
}

export async function deliverOnce(
  consume: SyncConsumer["consume"],
  body: unknown,
  attempts = 1,
): Promise<"done" | "retry"> {
  const batch = createMessageBatch("arruda-cash-sync", [
    { id: crypto.randomUUID(), timestamp: new Date(), attempts, body },
  ]);
  await consume(batch);
  const { explicitAcks, retryMessages } = await getQueueResult(batch, createExecutionContext());
  if (explicitAcks.length + retryMessages.length !== 1) {
    throw new Error("The consumer did not answer the message");
  }
  return explicitAcks.length ? "done" : "retry";
}

export async function deliver(consume: SyncConsumer["consume"], body: unknown) {
  for (let attempts = 1; attempts <= maxRetries + 1; attempts++) {
    if ((await deliverOnce(consume, body, attempts)) === "done") {
      return attempts;
    }
  }
  throw new Error("The message was dropped");
}
