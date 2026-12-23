import { type Logger, pino } from "pino";
import { serializeError } from "./serialize-error";

export type { Logger };

// Workers records anything written to stdout as "info", so each line goes through the console method
// that matches its level.
const consoleDestination = {
  [Symbol.for("pino.metadata")]: true,
  lastLevel: 0,
  write(line: string) {
    console[consoleMethod(this.lastLevel)](line.trimEnd());
  },
};

function consoleMethod(level: number) {
  switch (pino.levels.labels[level]) {
    case "fatal":
    case "error":
      return "error";
    case "warn":
      return "warn";
    case "info":
      return "info";
    default:
      return "debug";
  }
}

// Pino copies the message of a raw error into the line, so errors are serialized before it sees them,
// and its own error serializer is turned off below.
function withoutRawErrors(argument: unknown) {
  if (argument instanceof Error) {
    return { error: serializeError(argument) };
  }
  if (typeof argument !== "object" || argument === null) {
    return argument;
  }
  return Object.fromEntries(
    Object.entries(argument).map(([key, value]) => [
      key,
      value instanceof Error ? serializeError(value) : value,
    ]),
  );
}

export function createLogger(): Logger {
  return pino(
    {
      level: "debug",
      base: null,
      timestamp: false,
      messageKey: "message",
      errorKey: "error",
      formatters: { level: (level) => ({ level }) },
      serializers: { error: (error) => error },
      hooks: {
        logMethod(args, method) {
          method.apply(this, args.map(withoutRawErrors) as typeof args);
        },
      },
    },
    consoleDestination,
  );
}
