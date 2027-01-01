import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { input, password as promptPassword } from "@inquirer/prompts";
import { createAuth } from "@worker/modules/auth/auth";
import {
  newUserSchema,
  UserProvisioningService,
} from "@worker/modules/auth/user-provisioning.service";
import { createDatabase } from "@worker/platform/database/database";
import { AppError } from "@worker/platform/http/app-error";
import { createLogger } from "@worker/platform/logger/logger";
import { z } from "zod";
import { openD1 } from "./lib/d1";

const usage = `Usage: pnpm user:create [--email <email>] [--name <name>] [--remote]

Missing values are prompted for. The password is never accepted as an argument;
set USER_PASSWORD to run without prompts.

  --remote  write to the deployed D1 database instead of the local one`;

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      remote: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(usage);
    return;
  }

  const newUser = newUserSchema.parse({
    email: values.email ?? (await input({ message: "Email:" })),
    name: values.name ?? (await input({ message: "Name:" })),
    password:
      process.env.USER_PASSWORD ?? (await promptPassword({ message: "Password:", mask: true })),
  });

  const { d1, dispose } = await openD1({ remote: values.remote });
  try {
    const auth = createAuth({
      // Creating a user signs nothing, so the real secret is not needed here.
      config: {
        secret: randomBytes(32).toString("hex"),
        baseURL: "http://localhost",
      },
      database: createDatabase(d1),
      logger: createLogger(),
      fetchClientDocument: fetch,
    });
    const user = await new UserProvisioningService(auth).createUser(newUser);
    console.log(`Created ${user.email} in the ${values.remote ? "remote" : "local"} database.`);
  } finally {
    await dispose();
  }
}

main().catch((error: unknown) => {
  if (error instanceof z.ZodError) {
    console.error(z.prettifyError(error));
  } else if (error instanceof AppError) {
    console.error(error.message);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});
