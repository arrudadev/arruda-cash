import { env } from "cloudflare:workers";
import { createDatabase } from "@worker/platform/database/database";
import { describe, expect, it } from "vitest";
import { createUser } from "../../../../test/worker/create-user";
import { type CommitmentData, CommitmentsRepository } from "./commitments.repository";

const repository = new CommitmentsRepository(createDatabase(env.DB));

function commitmentData(changes: Partial<CommitmentData> = {}): CommitmentData {
  return {
    kind: "fixed_bill",
    name: "Aluguel Exemplo",
    amountCents: 210000,
    dueDay: 5,
    startMonth: "2027-03",
    endMonth: null,
    ...changes,
  };
}

async function createCommitment(userId: string, changes: Partial<CommitmentData> = {}) {
  const id = crypto.randomUUID();
  const data = commitmentData(changes);
  await repository.create(userId, id, data);
  return { id, ...data };
}

/** A user with one commitment, and a second user with nothing. */
async function scenario(changes: Partial<CommitmentData> = {}) {
  const [owner, other] = [await createUser(), await createUser()];
  return { owner, other, commitment: await createCommitment(owner, changes) };
}

describe("listByPeriod", () => {
  it.each([
    ["ends before it", "2027-01", "2027-02", false],
    ["starts in its last month", "2027-01", "2027-03", true],
    ["is wholly inside it", "2027-01", "2027-12", true],
    ["ends in its first month", "2027-08", "2027-12", true],
    ["starts after it ended", "2027-09", "2027-12", false],
  ])("returns one that %s", async (_, first, last, counts) => {
    const { owner } = await scenario({ endMonth: "2027-08" });

    await expect(repository.listByPeriod(owner, first, last)).resolves.toEqual(
      counts ? [{ amountCents: 210000, startMonth: "2027-03", endMonth: "2027-08" }] : [],
    );
  });

  it("does not return the commitments of another user", async () => {
    const { other } = await scenario();

    await expect(repository.listByPeriod(other, "2027-01", "2027-12")).resolves.toEqual([]);
  });
});

describe("listByMonth", () => {
  it.each([
    ["before the start", "2027-02", false],
    ["at the start", "2027-03", true],
    ["in the middle", "2027-05", true],
    ["in the last month", "2027-08", true],
    ["after the end", "2027-09", false],
  ])("%s, in %s, returns it: %s", async (_, month, counts) => {
    const { owner, commitment } = await scenario({ endMonth: "2027-08" });

    await expect(repository.listByMonth(owner, month)).resolves.toEqual(counts ? [commitment] : []);
  });

  it("returns one without an end in any month from the start on", async () => {
    const { owner, commitment } = await scenario();

    await expect(repository.listByMonth(owner, "2099-12")).resolves.toEqual([commitment]);
    await expect(repository.listByMonth(owner, "2027-02")).resolves.toEqual([]);
  });

  it.each([
    ["2026-10", false],
    ["2026-11", true],
    ["2026-12", true],
    ["2027-01", true],
    ["2027-02", true],
    ["2027-03", false],
  ])("goes across the year, so %s returns it: %s", async (month, counts) => {
    const { owner, commitment } = await scenario({ startMonth: "2026-11", endMonth: "2027-02" });

    await expect(repository.listByMonth(owner, month)).resolves.toEqual(counts ? [commitment] : []);
  });

  it("returns one that starts and ends in the same month only in it", async () => {
    const { owner, commitment } = await scenario({ endMonth: "2027-03" });

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toEqual([commitment]);
    await expect(repository.listByMonth(owner, "2027-04")).resolves.toEqual([]);
  });

  it("returns the ones that count in any month of a range", async () => {
    const { owner, other, commitment } = await scenario({ endMonth: "2027-08" });

    await expect(repository.listByMonth(owner, "2027-01", "2027-03")).resolves.toEqual([
      commitment,
    ]);
    await expect(repository.listByMonth(owner, "2027-09", "2027-12")).resolves.toEqual([]);
    await expect(repository.listByMonth(other, "2027-01", "2027-12")).resolves.toEqual([]);
  });

  it("does not return the commitments of another user", async () => {
    const { other } = await scenario();

    await expect(repository.listByMonth(other, "2027-03")).resolves.toEqual([]);
  });
});

describe("hasAny", () => {
  it("is about the user only, whatever the month", async () => {
    const { owner, other } = await scenario({ endMonth: "2027-03" });

    await expect(repository.hasAny(owner)).resolves.toBe(true);
    await expect(repository.hasAny(other)).resolves.toBe(false);
  });
});

describe("create", () => {
  it("saves it for that user only", async () => {
    const { owner, other, commitment } = await scenario({ dueDay: null });

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toEqual([commitment]);
    await expect(repository.listByMonth(other, "2027-03")).resolves.toEqual([]);
  });

  it("lets two have the same name", async () => {
    const { owner } = await scenario();
    await createCommitment(owner);

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toHaveLength(2);
  });

  it.each([
    ["an amount of zero", { amountCents: 0 }],
    ["a negative amount", { amountCents: -1 }],
    ["a day before the first", { dueDay: 0 }],
    ["a day after the last", { dueDay: 32 }],
    ["an end before the start", { endMonth: "2027-02" }],
  ])("is refused by the database with %s", async (_, changes) => {
    const userId = await createUser();

    await expect(createCommitment(userId, changes)).rejects.toThrow();
  });
});

describe("update", () => {
  const changes = commitmentData({
    kind: "subscription",
    name: "Streaming Exemplo",
    amountCents: 4490,
    dueDay: null,
    startMonth: "2027-01",
    endMonth: "2027-12",
  });

  it("changes every field", async () => {
    const { owner, commitment } = await scenario();

    await expect(repository.update(owner, commitment.id, changes)).resolves.toBe(true);

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toEqual([
      { id: commitment.id, ...changes },
    ]);
  });

  it("does not change the commitment of another user", async () => {
    const { owner, other, commitment } = await scenario();

    await expect(repository.update(other, commitment.id, changes)).resolves.toBe(false);

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toEqual([commitment]);
    await expect(repository.listByMonth(other, "2027-03")).resolves.toEqual([]);
  });

  it("finds nothing with an unknown ID", async () => {
    const { owner } = await scenario();

    await expect(repository.update(owner, crypto.randomUUID(), changes)).resolves.toBe(false);
  });
});

describe("delete", () => {
  it("removes it", async () => {
    const { owner, commitment } = await scenario();

    await expect(repository.delete(owner, commitment.id)).resolves.toBe(true);

    await expect(repository.hasAny(owner)).resolves.toBe(false);
  });

  it("does not remove the commitment of another user", async () => {
    const { owner, other, commitment } = await scenario();

    await expect(repository.delete(other, commitment.id)).resolves.toBe(false);

    await expect(repository.listByMonth(owner, "2027-03")).resolves.toEqual([commitment]);
  });
});
