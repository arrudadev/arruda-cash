import { env } from "cloudflare:workers";
import { CategoryUsageService } from "@worker/modules/transactions/category-usage.service";
import { RulesRepository } from "@worker/modules/transactions/rules.repository";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError, ValidationError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { createUser } from "../../../../test/worker/create-user";
import { storedCorrections } from "../../../../test/worker/stored-transactions";
import {
  CategoryInUseError,
  CategoryNameTakenError,
  DestinationNotFoundError,
} from "./categories.errors";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";

const database = createDatabase(env.DB);
const rules = new RulesRepository(database);

async function addRule(userId: string, categoryId: string) {
  const id = crypto.randomUUID();
  await rules.create(userId, id, { text: "loja", matchText: "loja", categoryId }, false);
  return id;
}
const service = new CategoriesService(
  new CategoriesRepository(database),
  new CategoryUsageService(new TransactionsRepository(database)),
);

describe("list", () => {
  it("sorts by name as in Portuguese", async () => {
    const userId = await createUser();
    for (const name of ["Saúde", "água", "Casa", "Éden"]) {
      await service.create(userId, { name, color: "blue" });
    }

    const names = (await service.list(userId)).map(({ name }) => name);

    expect(names).toEqual(["água", "Casa", "Éden", "Saúde"]);
  });

  it("counts the transactions of each category", async () => {
    const userId = await createUser();
    const market = await service.create(userId, { name: "Mercado", color: "pink" });
    const leisure = await service.create(userId, { name: "Lazer", color: "purple" });
    await createTransaction(userId, market.id);
    await createTransaction(userId, market.id);
    await createTransaction(userId);

    await expect(service.list(userId)).resolves.toEqual([
      { ...leisure, transactionCount: 0, ruleCount: 0 },
      { ...market, transactionCount: 2, ruleCount: 0 },
    ]);
  });
});

describe("listCommitmentIds", () => {
  it("gives the marked categories of the user alone", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    const rent = await service.create(userId, { name: "Casa", color: "blue", commitment: true });
    await service.create(userId, { name: "Mercado", color: "pink" });
    await service.create(other, { name: "Escola", color: "blue", commitment: true });

    await expect(service.listCommitmentIds(userId)).resolves.toEqual([rent.id]);
  });
});

describe("listIdsByName", () => {
  it("gives the IDs in the order of the names, as in Portuguese, of the user alone", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    const ids = new Map<string, string>();
    for (const name of ["Saúde", "água", "Casa", "Éden"]) {
      ids.set(name, (await service.create(userId, { name, color: "blue" })).id);
    }
    await service.create(other, { name: "Bares", color: "blue" });

    await expect(service.listIdsByName(userId)).resolves.toEqual(
      ["água", "Casa", "Éden", "Saúde"].map((name) => ids.get(name)),
    );
  });
});

describe("listIdsByName, of names that are alike", () => {
  it("compares their numbers as numbers, and orders the equal ones by ID", async () => {
    const userId = await createUser();
    const idOf = async (name: string) => (await service.create(userId, { name, color: "blue" })).id;
    const ten = await idOf("Meta 10");
    const twos = [await idOf("Meta 2"), await idOf("Meta 02")].toSorted();

    await expect(service.listIdsByName(userId)).resolves.toEqual([...twos, ten]);
  });
});

describe("create", () => {
  it("returns the new category", async () => {
    const userId = await createUser();

    const created = await service.create(userId, { name: "Mercado", color: "pink" });

    expect(created).toEqual({
      id: expect.any(String),
      name: "Mercado",
      color: "pink",
      commitment: false,
    });
    await expect(service.list(userId)).resolves.toEqual([
      { ...created, transactionCount: 0, ruleCount: 0 },
    ]);
  });

  it.each([
    ["in another case", "Saúde", "SAÚDE"],
    ["with the accent as a second character", "Saúde", "Sau\u0301de"],
  ])("refuses a name %s", async (_, first, second) => {
    const userId = await createUser();
    await service.create(userId, { name: first, color: "blue" });

    await expect(service.create(userId, { name: second, color: "blue" })).rejects.toThrow(
      CategoryNameTakenError,
    );
  });
});

describe("update", () => {
  it("changes only the case of its own name", async () => {
    const userId = await createUser();
    const { id } = await service.create(userId, { name: "mercado", color: "pink" });

    await service.update(userId, id, { name: "Mercado", color: "pink" });

    await expect(service.list(userId)).resolves.toEqual([
      { id, name: "Mercado", color: "pink", commitment: false, transactionCount: 0, ruleCount: 0 },
    ]);
  });

  it("refuses the name of another category", async () => {
    const userId = await createUser();
    await service.create(userId, { name: "Mercado", color: "pink" });
    const { id } = await service.create(userId, { name: "Lazer", color: "purple" });

    await expect(service.update(userId, id, { name: "MERCADO", color: "purple" })).rejects.toThrow(
      CategoryNameTakenError,
    );
  });

  it("does not tell the category of another user from a missing one", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const { id } = await service.create(owner, { name: "Mercado", color: "pink" });
    await service.create(other, { name: "Lazer", color: "purple" });

    // Even with a name that `other` already has, which must not reveal that the category exists.
    await expect(service.update(other, id, { name: "Lazer", color: "blue" })).rejects.toThrow(
      NotFoundError,
    );
    await expect(service.list(owner)).resolves.toEqual([
      { id, name: "Mercado", color: "pink", commitment: false, transactionCount: 0, ruleCount: 0 },
    ]);
  });
});

describe("assertExists", () => {
  it("accepts only the category of the user", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const { id } = await service.create(owner, { name: "Mercado", color: "pink" });

    await expect(service.assertExists(owner, id)).resolves.toBeUndefined();
    await expect(service.assertExists(other, id)).rejects.toThrow(NotFoundError);
  });
});

describe("delete", () => {
  async function inUse() {
    const userId = await createUser();
    const market = await service.create(userId, { name: "Mercado", color: "pink" });
    const leisure = await service.create(userId, { name: "Lazer", color: "purple" });
    const transaction = await createTransaction(userId, market.id);
    return { userId, market: market.id, leisure: leisure.id, transaction };
  }

  const namesOf = async (userId: string) => (await service.list(userId)).map(({ name }) => name);

  it("refuses a category in use without a destination", async () => {
    const { userId, market, transaction } = await inUse();

    await expect(service.delete(userId, market)).rejects.toThrow(CategoryInUseError);

    await expect(namesOf(userId)).resolves.toContain("Mercado");
    await expect(storedCorrections(userId)).resolves.toMatchObject([
      { transaction_id: transaction, category_id: market },
    ]);
  });

  it("moves its transactions to another category", async () => {
    const { userId, market, leisure } = await inUse();

    await service.delete(userId, market, leisure);

    await expect(service.list(userId)).resolves.toMatchObject([
      { id: leisure, transactionCount: 1 },
    ]);
  });

  it("leaves its transactions without category", async () => {
    const { userId, market } = await inUse();

    await service.delete(userId, market, null);

    await expect(namesOf(userId)).resolves.toEqual(["Lazer"]);
    await expect(storedCorrections(userId)).resolves.toEqual([
      expect.objectContaining({ category_id: null, ignored_reason: null }),
    ]);
  });

  it("deletes an unused one with or without a destination", async () => {
    const { userId, market, leisure } = await inUse();
    const other = await service.create(userId, { name: "Casa", color: "blue" });

    await service.delete(userId, leisure);
    await service.delete(userId, other.id, market);

    await expect(namesOf(userId)).resolves.toEqual(["Mercado"]);
  });

  it("does not move to itself", async () => {
    const { userId, market } = await inUse();

    await expect(service.delete(userId, market, market)).rejects.toThrow(ValidationError);
    await expect(namesOf(userId)).resolves.toContain("Mercado");
  });

  it("does not move to the category of another user", async () => {
    const { userId, market } = await inUse();
    const theirs = await service.create(await createUser(), { name: "Casa", color: "blue" });

    await expect(service.delete(userId, market, theirs.id)).rejects.toThrow(
      DestinationNotFoundError,
    );

    await expect(namesOf(userId)).resolves.toContain("Mercado");
    await expect(storedCorrections(userId)).resolves.toMatchObject([{ category_id: market }]);
  });

  it("fails for the category of another user, without telling whether it is in use", async () => {
    const { userId, market } = await inUse();
    const other = await createUser();
    const theirs = await service.create(other, { name: "Casa", color: "blue" });

    for (const moveTo of [undefined, null, theirs.id]) {
      await expect(service.delete(other, market, moveTo)).rejects.toThrow(NotFoundError);
    }

    await expect(namesOf(userId)).resolves.toContain("Mercado");
    await expect(storedCorrections(userId)).resolves.toMatchObject([{ category_id: market }]);
  });
});

describe("delete a category that rules use", () => {
  async function scenario() {
    const userId = await createUser();
    const market = await service.create(userId, { name: "Mercado", color: "pink" });
    const leisure = await service.create(userId, { name: "Lazer", color: "purple" });
    await addRule(userId, market.id);
    return { userId, market, leisure };
  }

  it("refuses without a destination, even with no transaction", async () => {
    const { userId, market } = await scenario();

    await expect(service.delete(userId, market.id)).rejects.toThrow(CategoryInUseError);

    await expect(service.list(userId)).resolves.toHaveLength(2);
  });

  it("moves the rules to the destination", async () => {
    const { userId, market, leisure } = await scenario();

    await service.delete(userId, market.id, leisure.id);

    await expect(service.list(userId)).resolves.toEqual([
      { ...leisure, transactionCount: 0, ruleCount: 1 },
    ]);
  });

  it("deletes the rules when the destination is none", async () => {
    const { userId, market, leisure } = await scenario();

    await service.delete(userId, market.id, null);

    await expect(rules.listByUser(userId)).resolves.toEqual([]);
    await expect(service.list(userId)).resolves.toEqual([
      { ...leisure, transactionCount: 0, ruleCount: 0 },
    ]);
  });
});
