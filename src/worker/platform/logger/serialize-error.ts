import { DrizzleQueryError } from "drizzle-orm";

export interface SerializedError {
  type: string;
  message: string;
  stack?: string | undefined;
  cause?: SerializedError | undefined;
}

export function serializeError(error: Error): SerializedError {
  return {
    type: error.name,
    message: safeMessage(error),
    stack: stackFrames(error),
    cause: error.cause instanceof Error ? serializeError(error.cause) : undefined,
  };
}

// Drizzle appends the bound parameters, which are user data, to the message.
function safeMessage(error: Error) {
  return error instanceof DrizzleQueryError ? `Failed query: ${error.query}` : error.message;
}

// The stack starts with the original message, so only the lines after it are safe to keep.
function stackFrames({ stack = "", message }: Error) {
  const start = stack.indexOf(message);
  return start < 0 ? undefined : stack.slice(start + message.length).trim();
}
