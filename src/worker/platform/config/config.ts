import { z } from "zod";

const envSchema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
});

export interface Config {
  auth: {
    secret: string;
    baseURL: string;
  };
}

export function loadConfig(env: unknown): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }

  return {
    auth: {
      secret: result.data.BETTER_AUTH_SECRET,
      baseURL: result.data.BETTER_AUTH_URL,
    },
  };
}
