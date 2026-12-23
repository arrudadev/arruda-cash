import { env } from "cloudflare:workers";
import { user } from "@worker/modules/auth/auth.schema";
import { createDatabase } from "@worker/platform/database/database";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NotesRepository } from "./notes.repository";
import { notes } from "./notes.schema";

const database = createDatabase(env.DB);
const repository = new NotesRepository(database);

const ana = "user-ana";
const bia = "user-bia";
const input = { title: "Groceries", content: "Rice and beans" };

beforeAll(async () => {
  await database.insert(user).values([
    { id: ana, name: "Ana", email: "ana@example.com" },
    { id: bia, name: "Bia", email: "bia@example.com" },
  ]);
});

beforeEach(async () => {
  await database.delete(notes);
});

describe("NotesRepository", () => {
  it("lists one page of notes at a time", async () => {
    for (let index = 0; index < 25; index++) {
      await repository.create(ana, { ...input, title: `Note ${index}` });
    }

    expect(await repository.list(ana, 0)).toHaveLength(20);
    expect(await repository.list(ana, 1)).toHaveLength(5);
  });

  it("does not list the notes of another user", async () => {
    await repository.create(ana, input);

    expect(await repository.list(bia, 0)).toEqual([]);
  });

  it("searches by title within the notes of the user", async () => {
    const note = await repository.create(ana, input);

    expect(await repository.search(ana, "grocer")).toEqual([note]);
    expect(await repository.search(bia, "grocer")).toEqual([]);
  });

  it("updates a note", async () => {
    const note = await repository.create(ana, input);

    expect(await repository.update(note.id, { ...input, title: "Market" })).toMatchObject({
      id: note.id,
      title: "Market",
    });
  });

  it("does not update a note that does not exist", async () => {
    expect(await repository.update("missing", input)).toBeUndefined();
  });

  it("deletes a note", async () => {
    const note = await repository.create(ana, input);

    expect(await repository.delete(ana, note.id)).toBe(true);
    expect(await repository.list(ana, 0)).toEqual([]);
  });
});
