import { z } from "zod";

/** The same as in `cloudflare.config.ts`. A message is delivered once, and then up to this many times more. */
export const maxRetries = 2;

// The user is the one of the session that started the run. The messages carry nothing else about them.
const run = { runId: z.uuid(), userId: z.string().min(1) };

export const syncMessageSchema = z.discriminatedUnion("type", [
  z.object({ ...run, type: z.literal("banks") }),
  z.object({
    ...run,
    type: z.literal("page"),
    accountId: z.uuid(),
    /** What reading the page before returned, or `null` for the first one. */
    after: z.string().nullable(),
  }),
  z.object({ ...run, type: z.literal("finish"), accountId: z.uuid() }),
]);

export type SyncMessage = z.infer<typeof syncMessageSchema>;
