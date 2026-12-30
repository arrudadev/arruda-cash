import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { createUser } from "../../../../test/worker/create-user";
import { CategoryInUseError } from "./categories.errors";
import { CategoriesRepository, type CategoryData } from "./categories.repository";

const repository = new CategoriesRepository(createDatabase(env.DB));

function categoryData(name = "Mercado", color: CategoryData["color"] = "pink"): CategoryData {
  return { name, nameKey: name.toLowerCase(), color };
}

async function createCategory(userId: string, data = categoryData()) {
  const id = crypto.randomUUID();
  await repository.create(userId, id, data);
  return { id, name: data.name, color: data.color, commitment: data.commitment ?? false };
}

/** A user with one category, and a second user with nothing. */
async function scenario() {
  const [owner, other] = [await createUser(), await createUser()];
  return { owner, other, category: await createCategory(owner) };
}

describe("listByUser", () => {
  it("returns only the fields that are shown", async () => {
    const { owner, category } = await scenario();

    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
  });

  it("does not return the categories of another user", async () => {
    const { other } = await scenario();

    await expect(repository.listByUser(other)).resolves.toEqual([]);
  });
});

describe("exists", () => {
  it("finds the category of the user only", async () => {
    const { owner, other, category } = await scenario();

    await expect(repository.exists(owner, category.id)).resolves.toBe(true);
    await expect(repository.exists(other, category.id)).resolves.toBe(false);
    await expect(repository.exists(owner, crypto.randomUUID())).resolves.toBe(false);
  });
});

describe("create", () => {
  it("refuses a name that the user already has, keeping the first category", async () => {
    const { owner, category } = await scenario();

    const created = await repository.create(owner, crypto.randomUUID(), categoryData("Mercado"));

    expect(created).toBe(false);
    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
  });

  it("lets two users have the same name, each seeing only their own", async () => {
    const { owner, other, category } = await scenario();

    const theirs = await createCategory(other);

    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
    await expect(repository.listByUser(other)).resolves.toEqual([theirs]);
  });

  it("lets two categories have the same color", async () => {
    const { owner } = await scenario();

    const created = await repository.create(owner, crypto.randomUUID(), categoryData("Lazer"));

    expect(created).toBe(true);
  });
});

describe("update", () => {
  it("changes the name and the color", async () => {
    const { owner, category } = await scenario();

    const updated = await repository.update(owner, category.id, categoryData("Lazer", "purple"));

    expect(updated).toBe(true);
    await expect(repository.listByUser(owner)).resolves.toEqual([
      { id: category.id, name: "Lazer", color: "purple", commitment: false },
    ]);
  });

  it("marks it as a commitment, and keeps the mark when it is not told", async () => {
    const { owner, category } = await scenario();

    await repository.update(owner, category.id, { ...categoryData(), commitment: true });
    await repository.update(owner, category.id, categoryData("Lazer"));

    await expect(repository.listByUser(owner)).resolves.toEqual([
      { id: category.id, name: "Lazer", color: "pink", commitment: true },
    ]);
  });

  it("keeps its own name", async () => {
    const { owner, category } = await scenario();

    await expect(
      repository.update(owner, category.id, categoryData("Mercado", "teal")),
    ).resolves.toBe(true);
  });

  it("refuses the name of another category of the user", async () => {
    const { owner, category } = await scenario();
    const leisure = await createCategory(owner, categoryData("Lazer", "purple"));

    const updated = await repository.update(owner, leisure.id, categoryData("Mercado", "purple"));

    expect(updated).toBe(false);
    await expect(repository.listByUser(owner)).resolves.toEqual(
      expect.arrayContaining([category, leisure]),
    );
  });

  it("takes a name that only another user has", async () => {
    const { other } = await scenario();
    const theirs = await createCategory(other, categoryData("Lazer"));

    await expect(repository.update(other, theirs.id, categoryData("Mercado"))).resolves.toBe(true);
  });

  it("does not change the category of another user", async () => {
    const { owner, other, category } = await scenario();

    const updated = await repository.update(other, category.id, {
      ...categoryData("Invadido"),
      commitment: true,
    });

    expect(updated).toBe(false);
    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
  });
});

describe("delete", () => {
  it("removes the category", async () => {
    const { owner, category } = await scenario();

    await expect(repository.delete(owner, category.id)).resolves.toBe(true);
    await expect(repository.listByUser(owner)).resolves.toEqual([]);
  });

  it("does not remove the category of another user", async () => {
    const { owner, other, category } = await scenario();

    await expect(repository.delete(other, category.id)).resolves.toBe(false);
    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
  });

  it("says that the category is in use when a transaction got it meanwhile", async () => {
    const { owner, category } = await scenario();
    await createTransaction(owner, category.id);

    await expect(repository.delete(owner, category.id)).rejects.toThrow(CategoryInUseError);

    await expect(repository.listByUser(owner)).resolves.toEqual([category]);
  });

  it("does not tell another user that the category is in use", async () => {
    const { owner, other, category } = await scenario();
    await createTransaction(owner, category.id);

    await expect(repository.delete(other, category.id)).resolves.toBe(false);
  });
});
