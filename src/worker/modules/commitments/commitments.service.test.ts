import { env } from "cloudflare:workers";
import { InstallmentsService } from "@worker/modules/transactions/installments.service";
import { TransactionsRepository } from "@worker/modules/transactions/transactions.repository";
import { createDatabase } from "@worker/platform/database/database";
import { NotFoundError } from "@worker/platform/http/app-error";
import { describe, expect, it } from "vitest";
import { createInstallment } from "../../../../test/worker/create-installment";
import { createUser } from "../../../../test/worker/create-user";
import { type CommitmentData, CommitmentsRepository } from "./commitments.repository";
import { CommitmentsService } from "./commitments.service";

const database = createDatabase(env.DB);
const service = new CommitmentsService(
  new CommitmentsRepository(database),
  new InstallmentsService(new TransactionsRepository(database)),
);

function commitmentData(changes: Partial<CommitmentData> = {}): CommitmentData {
  return {
    kind: "fixed_bill",
    name: "Energia Exemplo",
    amountCents: 18490,
    dueDay: 8,
    startMonth: "2027-01",
    endMonth: null,
    ...changes,
  };
}

async function scenario() {
  const [owner, other] = [await createUser(), await createUser()];
  const { id } = await service.create(owner, commitmentData());
  return { owner, other, id };
}

const namesIn = async (userId: string, month = "2027-01") =>
  (await service.list(userId, month)).items.map(({ name }) => name);

describe("list", () => {
  it("sorts by due day, those without one last, and then by name as in Portuguese", async () => {
    const userId = await createUser();
    for (const [name, dueDay] of [
      ["Zeta Exemplo", null],
      ["Água Exemplo", null],
      ["Condomínio Exemplo", 10],
      ["Saúde Exemplo", 5],
      ["Éden Exemplo", 5],
      ["casa exemplo", 5],
      ["Aluguel Exemplo", 31],
    ] as const) {
      await service.create(userId, commitmentData({ name, dueDay }));
    }

    await expect(namesIn(userId)).resolves.toEqual([
      "casa exemplo",
      "Éden Exemplo",
      "Saúde Exemplo",
      "Condomínio Exemplo",
      "Aluguel Exemplo",
      "Água Exemplo",
      "Zeta Exemplo",
    ]);
  });

  it("tells that the user has commitments when none counts in the month", async () => {
    const { owner } = await scenario();

    await expect(service.list(owner, "2026-12")).resolves.toEqual({
      hasAny: true,
      items: [],
      installments: [],
    });
  });

  it("tells that there is none, whatever another user has", async () => {
    const { other } = await scenario();

    await expect(service.list(other, "2027-01")).resolves.toEqual({
      hasAny: false,
      items: [],
      installments: [],
    });
  });
});

describe("list installments", () => {
  it("returns those of the month, without counting them as commitments", async () => {
    const [owner, other] = [await createUser(), await createUser()];
    const id = await createInstallment(owner);

    const list = await service.list(owner, "2027-01");

    expect(list.hasAny).toBe(false);
    expect(list.items).toEqual([]);
    expect(list.installments.map((installment) => installment.id)).toEqual([id]);
    await expect(service.list(other, "2027-01")).resolves.toMatchObject({ installments: [] });
  });
});

describe("totals", () => {
  async function committedScenario() {
    const [owner, other] = [await createUser(), await createUser()];
    await service.create(owner, commitmentData({ amountCents: 1000, startMonth: "2026-12" }));
    await service.create(
      owner,
      commitmentData({ amountCents: 300, startMonth: "2027-01", endMonth: "2027-01" }),
    );
    await service.create(
      owner,
      commitmentData({ kind: "subscription", amountCents: 20, startMonth: "2027-02" }),
    );
    await createInstallment(owner, { date: "2027-01-14" });
    await createInstallment(owner, { date: "2027-02-14" });
    return { owner, other };
  }

  it("splits each month between commitments and installments, with the empty ones", async () => {
    const { owner } = await committedScenario();

    await expect(service.totals(owner, "2026-11", "2027-03")).resolves.toEqual([
      { month: "2026-11", billsCents: 0, installmentsCents: 0 },
      { month: "2026-12", billsCents: 1000, installmentsCents: 0 },
      { month: "2027-01", billsCents: 1300, installmentsCents: 8990 },
      { month: "2027-02", billsCents: 1020, installmentsCents: 8990 },
      { month: "2027-03", billsCents: 1020, installmentsCents: 0 },
    ]);
  });

  it("has in each month the total of what is listed in it", async () => {
    const { owner } = await committedScenario();

    const totals = await service.totals(owner, "2026-11", "2027-03");

    for (const { month, billsCents, installmentsCents } of totals) {
      const { items, installments } = await service.list(owner, month);
      expect({ month, billsCents, installmentsCents }).toEqual({
        month,
        billsCents: items.reduce((total, item) => total + item.amountCents, 0),
        installmentsCents: installments.reduce((total, item) => total - item.amountCents, 0),
      });
    }
  });

  it("totals nothing of another user", async () => {
    const { other } = await committedScenario();

    await expect(service.totals(other, "2027-01", "2027-01")).resolves.toEqual([
      { month: "2027-01", billsCents: 0, installmentsCents: 0 },
    ]);
  });
});

describe("create", () => {
  it("returns only the new ID", async () => {
    const userId = await createUser();

    const created = await service.create(userId, commitmentData());

    expect(created).toEqual({ id: expect.any(String) });
    await expect(service.list(userId, "2027-01")).resolves.toEqual({
      hasAny: true,
      items: [{ ...created, ...commitmentData() }],
      installments: [],
    });
  });
});

describe("update", () => {
  it("changes it in the past months too", async () => {
    const { owner, id } = await scenario();

    await service.update(owner, id, commitmentData({ amountCents: 20000 }));

    const { items } = await service.list(owner, "2027-01");
    expect(items.map(({ amountCents }) => amountCents)).toEqual([20000]);
  });

  it("does not tell the commitment of another user apart from a missing one", async () => {
    const { owner, other, id } = await scenario();
    const changes = commitmentData({ name: "Outro Exemplo" });

    await expect(service.update(other, id, changes)).rejects.toThrow(NotFoundError);
    await expect(service.update(owner, crypto.randomUUID(), changes)).rejects.toThrow(
      NotFoundError,
    );

    await expect(namesIn(owner)).resolves.toEqual(["Energia Exemplo"]);
  });
});

describe("delete", () => {
  it("takes it out of every month", async () => {
    const { owner, id } = await scenario();

    await service.delete(owner, id);

    await expect(service.list(owner, "2027-01")).resolves.toEqual({
      hasAny: false,
      items: [],
      installments: [],
    });
  });

  it("does not delete the commitment of another user, and finds nothing twice", async () => {
    const { owner, other, id } = await scenario();

    await expect(service.delete(other, id)).rejects.toThrow(NotFoundError);
    await expect(namesIn(owner)).resolves.toEqual(["Energia Exemplo"]);

    await service.delete(owner, id);
    await expect(service.delete(owner, id)).rejects.toThrow(NotFoundError);
  });
});
