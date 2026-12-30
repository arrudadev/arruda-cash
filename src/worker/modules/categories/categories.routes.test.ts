import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it } from "vitest";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import type { Category } from "./categories.repository";
import { categoryColors } from "./category-colors";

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
  return { ...((await response.json()) as Category), transactionCount: 0, ruleCount: 0 };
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
    expect(created).toEqual({
      id: expect.any(String),
      name: "Mercado",
      color: "pink",
      commitment: false,
    });
    const listed = { ...created, transactionCount: 0, ruleCount: 0 };
    await expect(categoriesOf(bia)).resolves.toContainEqual(listed);
    await expect(categoriesOf(ana)).resolves.not.toContainEqual(listed);
  });

  it.each(categoryColors)("takes the color %s", async (color) => {
    const response = await call(ana, "POST", "", { name: `Cor ${color}`, color });

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({ color });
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
    ["a mark that is not one", { name: "Casa", color: "blue", commitment: "yes" }],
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
      commitment: false,
      transactionCount: 0,
      ruleCount: 0,
    });
  });

  it("marks it as a commitment, and the app that does not send it changes nothing of that", async () => {
    const { id } = await add(ana);

    await call(ana, "PATCH", `/${id}`, { name: "Aluguel", color: "blue", commitment: true });
    await call(ana, "PATCH", `/${id}`, { name: "Moradia", color: "blue" });

    await expect(categoriesOf(ana)).resolves.toContainEqual(
      expect.objectContaining({ id, name: "Moradia", commitment: true }),
    );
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

  it("asks where to move the transactions of a category in use", async () => {
    const [category, destination] = [await add(ana), await add(ana)];
    await createTransaction(ana.id, category.id);

    const refused = await call(ana, "DELETE", `/${category.id}`);
    expect(refused.status).toBe(409);
    await expect(errorOf(refused)).resolves.toMatchObject({ code: "CATEGORY_IN_USE" });
    await expect(categoriesOf(ana)).resolves.toContainEqual({
      ...category,
      transactionCount: 1,
      ruleCount: 0,
    });

    const moved = await call(ana, "DELETE", `/${category.id}?moveTo=${destination.id}`);
    expect(moved.status).toBe(204);
    await expect(categoriesOf(ana)).resolves.toContainEqual({
      ...destination,
      transactionCount: 1,
      ruleCount: 0,
    });
  });

  it("leaves them without category with `none`", async () => {
    const category = await add(ana);
    await createTransaction(ana.id, category.id);

    const response = await call(ana, "DELETE", `/${category.id}?moveTo=none`);

    expect(response.status).toBe(204);
  });

  it("answers for a destination of another user as for one that does not exist", async () => {
    const category = await add(ana);
    const theirs = await add(bia);

    const others = await call(ana, "DELETE", `/${category.id}?moveTo=${theirs.id}`);
    const missing = await call(ana, "DELETE", `/${category.id}?moveTo=${crypto.randomUUID()}`);

    expect(others.status).toBe(404);
    const error = await errorOf(others);
    expect(error).toMatchObject({ code: "DESTINATION_NOT_FOUND" });
    expect(await errorOf(missing)).toEqual(error);
    await expect(categoriesOf(ana)).resolves.toContainEqual(category);
  });

  it.each([
    ["an ID that is not one", "/not-an-id"],
    ["a destination that is not one", `/${crypto.randomUUID()}?moveTo=mercado`],
  ])("refuses %s", async (_, path) => {
    const response = await call(ana, "DELETE", path);

    expect(response.status).toBe(400);
  });
});
