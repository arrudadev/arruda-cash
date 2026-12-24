import { env } from "cloudflare:workers";

/** A fictional user with no password, for tests that never sign in. */
export async function createUser() {
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO user (id, name, email) VALUES (?, ?, ?)")
    .bind(id, "Fictional User", `${id}@example.com`)
    .run();
  return id;
}
