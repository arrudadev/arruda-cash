import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it } from "vitest";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import type { Category } from "./categories.repository";

const app = createApp(createPlatform(env));

let ana: Person;
let bia: Person;

function call(person: Person, method: string, path: string, body?: unknown) {
  return app.request(`http://localhost/api/categories${path}`, {
    method,
    headers: { cookie: person.cookie, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

// Every answer carries the ID of its own request, so it is left out to compare two of them.
async function errorOf(response: Response) {
  const { error } = (await response.json()) as { error: { requestId?: string } };
  return { ...error, requestId: undefined };
}

async function categoriesOf(person: Person) {
  const response = await call(person, "GET", "");
  return (await response.json()) as Category[];
}

async function add(person: Person, name = `Categoria ${crypto.randomUUID()}`) {
  const response = await call(person, "POST", "", { name, color: "blue" });
  return (await response.json()) as Category;
}

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
});

describe("categories routes", () => {
  it.each([
    ["GET", ""],
    ["POST", ""],
    ["PATCH", `/${crypto.randomUUID()}`],
    ["DELETE", `/${crypto.randomUUID()}`],
  ])("needs a session for %s %s", async (method, path) => {
    const response = await call({ id: "", cookie: "" }, method, path);

    expect(response.status).toBe(401);
  });
});

describe("GET /api/categories", () => {
  it("returns only what belongs to who asks", async () => {
    const mine = await add(ana, "Só da Ana");

    await expect(categoriesOf(ana)).resolves.toContainEqual(mine);
    await expect(categoriesOf(bia)).resolves.not.toContainEqual(mine);
  });
});

describe("POST /api/categories", () => {
  it("creates it for the user of the session, with the name trimmed", async () => {
    const response = await call(bia, "POST", "", {
      name: "  Mercado  ",
      color: "pink",
      userId: ana.id,
    });

    expect(response.status).toBe(201);
    const created = (await response.json()) as Category;
    expect(created).toEqual({ id: expect.any(String), name: "Mercado", color: "pink" });
    await expect(categoriesOf(bia)).resolves.toContainEqual(created);
    await expect(categoriesOf(ana)).resolves.not.toContainEqual(created);
  });

  it("refuses a repeated name", async () => {
    await add(ana, "Lazer");

    const response = await call(ana, "POST", "", { name: "lazer", color: "teal" });

    expect(response.status).toBe(409);
    await expect(errorOf(response)).resolves.toMatchObject({ code: "CATEGORY_NAME_TAKEN" });
  });

  it.each([
    ["no name", { color: "blue" }],
    ["a blank name", { name: "   ", color: "blue" }],
    ["a name that is too long", { name: "a".repeat(61), color: "blue" }],
    ["no color", { name: "Casa" }],
    ["an unknown color", { name: "Casa", color: "#ff0000" }],
  ])("refuses %s", async (_, body) => {
    const response = await call(ana, "POST", "", body);

    expect(response.status).toBe(400);
  });
});

describe("PATCH /api/categories/:id", () => {
  it("changes the name and the color", async () => {
    const { id } = await add(ana);

    const response = await call(ana, "PATCH", `/${id}`, { name: "Casa", color: "orange" });

    expect(response.status).toBe(204);
    await expect(categoriesOf(ana)).resolves.toContainEqual({
      id,
      name: "Casa",
      color: "orange",
    });
  });

  it("refuses the name of another category", async () => {
    await add(ana, "Saúde");
    const { id } = await add(ana);

    const response = await call(ana, "PATCH", `/${id}`, { name: "saúde", color: "blue" });

    expect(response.status).toBe(409);
    await expect(errorOf(response)).resolves.toMatchObject({ code: "CATEGORY_NAME_TAKEN" });
  });

  it("answers for the category of another user as for one that does not exist", async () => {
    const category = await add(ana);
    const body = { name: "Invadida", color: "blue" };

    const others = await call(bia, "PATCH", `/${category.id}`, body);
    const missing = await call(bia, "PATCH", `/${crypto.randomUUID()}`, body);

    expect(others.status).toBe(404);
    await expect(errorOf(others)).resolves.toEqual(await errorOf(missing));
    await expect(categoriesOf(ana)).resolves.toContainEqual(category);
  });

  it.each([
    ["an ID that is not one", "not-an-id", { name: "Casa", color: "blue" }],
    ["nothing to change", crypto.randomUUID(), {}],
  ])("refuses %s", async (_, id, body) => {
    const response = await call(ana, "PATCH", `/${id}`, body);

    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/categories/:id", () => {
  it("removes it", async () => {
    const category = await add(ana);

    const response = await call(ana, "DELETE", `/${category.id}`);

    expect(response.status).toBe(204);
    await expect(categoriesOf(ana)).resolves.not.toContainEqual(category);
  });

  it("answers for the category of another user as for one that does not exist", async () => {
    const category = await add(ana);

    const others = await call(bia, "DELETE", `/${category.id}`);
    const missing = await call(bia, "DELETE", `/${crypto.randomUUID()}`);

    expect(others.status).toBe(404);
    await expect(errorOf(others)).resolves.toEqual(await errorOf(missing));
    await expect(categoriesOf(ana)).resolves.toContainEqual(category);
  });

  it("refuses an ID that is not one", async () => {
    const response = await call(ana, "DELETE", "/not-an-id");

    expect(response.status).toBe(400);
  });
});
