import { z } from "zod";

const optionalSecret = z.string().trim().optional();

const envSchema = z.object({
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url(),
  PLUGGY_CLIENT_ID: optionalSecret,
  PLUGGY_CLIENT_SECRET: optionalSecret,
  PLUGGY_OWNER_USER_ID: optionalSecret,
});

export interface PluggyConfig {
  clientId: string;
  clientSecret: string;
  /** The only user of the app who may use these credentials. */
  ownerUserId: string;
}

export interface Config {
  auth: {
    secret: string;
    baseURL: string;
  };
  pluggy: PluggyConfig | undefined;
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
    pluggy: pluggyConfig(result.data),
  };
}

function pluggyConfig(env: z.infer<typeof envSchema>): PluggyConfig | undefined {
  const {
    PLUGGY_CLIENT_ID: clientId,
    PLUGGY_CLIENT_SECRET: clientSecret,
    PLUGGY_OWNER_USER_ID: ownerUserId,
  } = env;

  return clientId && clientSecret && ownerUserId
    ? { clientId, clientSecret, ownerUserId }
    : undefined;
}
