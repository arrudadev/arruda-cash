import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/client";

// The plugin sends what the address has of an authorization request with the sign-in and the consent,
// so that the server can carry it on.
export const authClient = createAuthClient({ plugins: [oauthProviderClient()] });
