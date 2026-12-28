import { env } from "cloudflare:workers";
import { CategoriesRepository } from "@worker/modules/categories/categories.repository";
import { CategoriesService } from "@worker/modules/categories/categories.service";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createCategory } from "../../../../test/worker/create-category";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { createUser } from "../../../../test/worker/create-user";
import { storedCorrections } from "../../../../test/worker/stored-transactions";
import { CategoryUsageService } from "./category-usage.service";
import { RuleTextMismatchError, RuleTextTakenError } from "./rules.errors";
import { RulesRepository } from "./rules.repository";
import { RulesService } from "./rules.service";
import { TransactionsRepository } from "./transactions.repository";

const database = createDatabase(env.DB);
const service = new RulesService(
  new RulesRepository(database),
  new CategoriesService(
    new CategoriesRepository(database),
    new CategoryUsageService(new TransactionsRepository(database)),
  ),
);

const ignore = (text: string) => ({ text, apply: false, ignoredReason: "other" as const });

describe("list", () => {
  it("sorts by text as in Portuguese", async () => {
    const userId = await createUser();
    for (const text of ["Saúde", "água", "Casa", "Éden"]) {
      await service.create(userId, ignore(text));
    }

    const texts = (await service.list(userId)).map(({ text }) => text);

    expect(texts).toEqual(["água", "Casa", "Éden", "Saúde"]);
  });
});

describe("create", () => {
  it("keeps the text as typed", async () => {
    const userId = await createUser();

    const { id } = await service.create(userId, ignore("Açaí *Exemplo*"));

    await expect(service.list(userId)).resolves.toMatchObject([{ id, text: "Açaí *Exemplo*" }]);
  });

  it("refuses the same words in another case, accent or punctuation", async () => {
    const userId = await createUser();
    await service.create(userId, ignore("Açaí Exemplo"));

    await expect(service.create(userId, ignore("acai-exemplo"))).rejects.toThrow(
      RuleTextTakenError,
    );
  });

  it("answers for the category of another user as for one that does not exist", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    const theirs = await createCategory(other);

    for (const categoryId of [theirs, crypto.randomUUID()]) {
      await expect(
        service.create(userId, { text: "loja", apply: true, categoryId }),
      ).rejects.toThrow(new NotFoundError("Category not found"));
    }
    await expect(service.list(userId)).resolves.toEqual([]);
  });
});

describe("create from a transaction", () => {
  it("tells apart why nothing was saved", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    const transactionId = await createTransaction(userId);
    const theirs = await createTransaction(other);
    const create = (text: string, id = transactionId) =>
      service.create(userId, { ...ignore(text), transactionId: id });
    await service.create(userId, ignore("loja"));

    await expect(create("loja")).rejects.toThrow(RuleTextTakenError);
    await expect(create("mercado")).rejects.toThrow(RuleTextMismatchError);
    for (const id of [theirs, crypto.randomUUID()]) {
      await expect(create("ficticia", id)).rejects.toThrow(
        new NotFoundError("Transaction not found"),
      );
    }
    await expect(service.list(userId)).resolves.toHaveLength(1);
    await expect(storedCorrections(other)).resolves.toEqual([]);
  });
});

describe("update and delete", () => {
  it("tell apart a rule that does not exist from words already taken", async () => {
    const userId = await createUser();
    const { id } = await service.create(userId, ignore("loja"));
    await service.create(userId, ignore("mercado"));

    await expect(service.update(userId, id, ignore("Mercado"))).rejects.toThrow(RuleTextTakenError);
    await expect(service.update(userId, crypto.randomUUID(), ignore("feira"))).rejects.toThrow(
      new NotFoundError("Rule not found"),
    );
    await expect(service.delete(userId, crypto.randomUUID())).rejects.toThrow(NotFoundError);
  });

  it("answer for the rule of another user as for one that does not exist", async () => {
    const [userId, other] = [await createUser(), await createUser()];
    const { id } = await service.create(userId, ignore("loja"));
    await service.create(other, ignore("mercado"));

    // Even with words that the other user has, so that 409 cannot tell that the rule exists.
    await expect(service.update(other, id, ignore("mercado"))).rejects.toThrow(NotFoundError);
    await expect(service.delete(other, id)).rejects.toThrow(NotFoundError);
    await expect(service.preview(other, "loja", id)).rejects.toThrow(NotFoundError);
    await expect(service.list(userId)).resolves.toMatchObject([{ id, text: "loja" }]);
  });
});
