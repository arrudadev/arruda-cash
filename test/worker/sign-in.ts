import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createAuth } from "@worker/modules/auth/auth";
import { UserProvisioningService } from "@worker/modules/auth/user-provisioning.service";
import { createPlatform } from "@worker/platform/platform";

export interface Person {
  id: string;
  cookie: string;
}

const password = "correct-horse-battery";

/** A fictional user with an open session. */
export async function signIn(email: string): Promise<Person> {
  const platform = createPlatform(env);
  const auth = createAuth({ ...platform, config: platform.config.auth });
  const { id } = await new UserProvisioningService(auth).createUser({
    name: "Fictional User",
    email,
    password,
  });
  const response = await createApp(platform).request("http://localhost/api/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify({ email, password }),
  });
  return { id, cookie: response.headers.get("set-cookie")?.split(";")[0] ?? "" };
}
