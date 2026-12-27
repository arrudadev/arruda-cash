import { AppError } from "@worker/platform/http/app-error";
import { logFailure } from "@worker/platform/http/log-failure";
import type { Logger } from "@worker/platform/logger/logger";
import { maxRetries, type SyncMessage, syncMessageSchema } from "./sync.messages";
import type { SyncService } from "./sync.service";

/** Entry point of the messages, as a controller is of the requests. */
export class SyncConsumer {
  constructor(
    private readonly service: SyncService,
    private readonly logger: Logger,
  ) {}

  // Nothing may escape from here: Cloudflare logs the message of an uncaught error as it is, and the one
  // of a failed query has the data of the user.
  consume = async (batch: MessageBatch) => {
    for (const received of batch.messages) {
      const message = syncMessageSchema.safeParse(received.body);
      if (!message.success) {
        const issues = message.error.issues.map(
          ({ path, code }) => `${path.join(".") || "body"}: ${code}`,
        );
        logFailure(this.logger, new Error(`Invalid message (${issues.join(", ")})`));
        received.ack();
        continue;
      }

      const isLastAttempt = received.attempts > maxRetries;
      if (await this.isDone(message.data, isLastAttempt)) {
        received.ack();
      } else {
        received.retry();
      }
    }
  };

  /** Whether the message does not have to come again. */
  private async isDone(message: SyncMessage, isLastAttempt: boolean) {
    try {
      await this.service.process(message);
      return true;
    } catch (error) {
      this.log(error, message);
      // An application error, such as Pluggy not answering, is expected, and trying again now would not help.
      if (!(error instanceof AppError) && !isLastAttempt) {
        return false;
      }
    }

    try {
      await this.service.fail(message);
      return true;
    } catch (error) {
      this.log(error, message);
      return false;
    }
  }

  private log(error: unknown, message: SyncMessage) {
    const failure = error instanceof Error ? error : new Error("Something else was thrown");
    logFailure(this.logger, failure, {
      userId: message.userId,
      accountId: "accountId" in message ? message.accountId : undefined,
    });
  }
}
