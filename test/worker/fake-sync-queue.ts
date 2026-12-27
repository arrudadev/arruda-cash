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
      waiting.push(...Array.from(messages, ({ body }) => body));
      return {} as QueueSendBatchResponse;
    }),
  };
}

/** Delivers a message once, and tells whether the consumer asked for it again. */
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

/** Delivers a message as many times as the queue would. Returns how many. */
export async function deliver(consume: SyncConsumer["consume"], body: unknown) {
  for (let attempts = 1; attempts <= maxRetries + 1; attempts++) {
    if ((await deliverOnce(consume, body, attempts)) === "done") {
      return attempts;
    }
  }
  throw new Error("The message was dropped");
}
