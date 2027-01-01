/**
 * What an application asked for, in the address of `/login` and `/consent`. It is signed, and is sent
 * back to the API with each step. `null` when the page was opened without one.
 */
export function readAuthorizationRequest(search: string) {
  const params = new URLSearchParams(search);
  const clientId = params.get("client_id");
  if (!params.has("sig") || !clientId || !URL.canParse(clientId)) {
    return null;
  }
  return { clientId, host: new URL(clientId).host };
}
