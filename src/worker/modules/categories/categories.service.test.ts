import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../../test/worker/create-user";
import { CategoryNameTakenError } from "./categories.errors";
import { CategoriesRepository } from "./categories.repository";
import { CategoriesService } from "./categories.service";

const service = new CategoriesService(new CategoriesRepository(createDatabase(env.DB)));

describe("list", () => {
  it("sorts by name as in Portuguese", async () => {
    const userId = await createUser();
    for (const name of ["Saúde", "água", "Casa", "Éden"]) {
      await service.create(userId, { name, color: "blue" });
    }

    const names = (await service.list(userId)).map(({ name }) => name);

    expect(names).toEqual(["água", "Casa", "Éden", "Saúde"]);
  });
});

describe("create", () => {
  it("returns the new category", async () => {
    const userId = await createUser();

    const created = await service.create(userId, { name: "Mercado", color: "pink" });

    expect(created).toEqual({ id: expect.any(String), name: "Mercado", color: "pink" });
    await expect(service.list(userId)).resolves.toEqual([created]);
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

    await expect(service.list(userId)).resolves.toEqual([{ id, name: "Mercado", color: "pink" }]);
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
    await expect(service.list(owner)).resolves.toEqual([{ id, name: "Mercado", color: "pink" }]);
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
  it("fails for the category of another user", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const { id } = await service.create(owner, { name: "Mercado", color: "pink" });

    await expect(service.delete(other, id)).rejects.toThrow(NotFoundError);
    await expect(service.list(owner)).resolves.toHaveLength(1);
  });
});
