import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { beforeAll, describe, expect, it } from "vitest";
import { createInstallment } from "../../../../test/worker/create-installment";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import type { CommitmentData } from "./commitments.repository";
import type { MonthCommitments } from "./commitments.service";

const app = createApp(createPlatform(env));

let ana: Person;
let bia: Person;

function call(person: Person, method: string, path: string, body?: unknown) {
  return app.request(`http://localhost/api/commitments${path}`, {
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

async function listOf(person: Person, month = "2027-01") {
  const response = await call(person, "GET", `?month=${month}`);
  return (await response.json()) as MonthCommitments;
}

function commitmentData(changes: Partial<CommitmentData> = {}): CommitmentData {
  return {
    kind: "subscription",
    name: `Compromisso ${crypto.randomUUID()}`,
    amountCents: 4490,
    dueDay: 8,
    startMonth: "2027-01",
    endMonth: null,
    ...changes,
  };
}

async function add(person: Person, changes: Partial<CommitmentData> = {}) {
  const data = commitmentData(changes);
  const response = await call(person, "POST", "", data);
  const { id } = (await response.json()) as { id: string };
  return { id, ...data };
}

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
});

describe("commitments routes", () => {
  it.each([
    ["GET", "?month=2027-01"],
    ["GET", "/months?from=2027-01&until=2027-12"],
    ["POST", ""],
    ["PATCH", `/${crypto.randomUUID()}`],
    ["DELETE", `/${crypto.randomUUID()}`],
  ])("needs a session for %s %s", async (method, path) => {
    const response = await call({ id: "", cookie: "" }, method, path);

    expect(response.status).toBe(401);
  });
});

describe("GET /api/commitments/months", () => {
  async function totalsOf(person: Person, query: string) {
    return call(person, "GET", `/months?${query}`);
  }

  it.each([
    "",
    "from=2027-01",
    "until=2027-01",
    "from=2027-1&until=2027-02",
    "from=2027-02&until=2027-01",
    "from=2027-01&until=2028-02",
  ])("refuses %j", async (query) => {
    const response = await totalsOf(ana, query);

    expect(response.status).toBe(400);
  });

  it("totals the months of who asks, and nothing else", async () => {
    const cida = await signIn("cida@example.com");
    await add(cida, { amountCents: 4490, startMonth: "2027-02" });
    await createInstallment(cida.id);

    const response = await totalsOf(cida, "from=2027-01&until=2027-02");
    const ofAnother = await totalsOf(bia, "from=2027-01&until=2027-02");

    await expect(response.json()).resolves.toEqual({
      months: [
        { month: "2027-01", billsCents: 0, installmentsCents: 8990 },
        { month: "2027-02", billsCents: 4490, installmentsCents: 0 },
      ],
    });
    await expect(ofAnother.json()).resolves.toEqual({
      months: [
        { month: "2027-01", billsCents: 0, installmentsCents: 0 },
        { month: "2027-02", billsCents: 0, installmentsCents: 0 },
      ],
    });
  });

  it("takes as many as thirteen months", async () => {
    const response = await totalsOf(ana, "from=2027-01&until=2028-01");
    const { months } = (await response.json()) as { months: unknown[] };

    expect(months).toHaveLength(13);
  });
});

describe("GET /api/commitments", () => {
  it("returns only what belongs to who asks, with the fields that are shown", async () => {
    const mine = await add(ana, { name: "Só da Ana" });

    await expect(listOf(ana)).resolves.toEqual({
      hasAny: true,
      items: [mine],
      installments: [],
    });
    await expect(listOf(bia, "2027-01")).resolves.toEqual({
      hasAny: false,
      items: [],
      installments: [],
    });
  });

  it("returns only what counts in the month", async () => {
    const { id } = await add(ana, { startMonth: "2028-03", endMonth: "2028-03" });
    const ids = async (month: string) => (await listOf(ana, month)).items.map((item) => item.id);

    await expect(ids("2028-03")).resolves.toContain(id);
    await expect(ids("2028-02")).resolves.not.toContain(id);
    await expect(ids("2028-04")).resolves.not.toContain(id);
  });

  it("returns the installments of who asks, with the fields that are shown", async () => {
    const id = await createInstallment(ana.id, { date: "2031-05-14" });

    expect((await listOf(ana, "2031-05")).installments).toEqual([
      {
        id,
        accountId: expect.any(String),
        description: "Loja Exemplo",
        ownDescription: null,
        ownMonth: null,
        date: "2031-05-14",
        amountCents: -8990,
        installment: { number: 3, total: 10 },
        needsReview: false,
        categoryId: null,
        ignoredReason: null,
      },
    ]);
    expect((await listOf(bia, "2031-05")).installments).toEqual([]);
  });

  it.each(["", "?month=2027-13", "?month=2027-1", "?month=2027-01-15", "?month=janeiro"])(
    "refuses %j",
    async (query) => {
      const response = await call(ana, "GET", query);

      expect(response.status).toBe(400);
    },
  );
});

describe("POST /api/commitments", () => {
  it("creates it for the user of the session, with the name trimmed", async () => {
    const data = commitmentData({ name: "  Academia Exemplo  ", startMonth: "2029-01" });

    const response = await call(bia, "POST", "", { ...data, userId: ana.id });

    expect(response.status).toBe(201);
    const { id } = (await response.json()) as { id: string };
    const created = { ...data, id, name: "Academia Exemplo" };
    await expect(listOf(bia, "2029-01")).resolves.toMatchObject({ items: [created] });
    expect((await listOf(ana, "2029-01")).items).not.toContainEqual(created);
  });

  it.each([
    ["no kind", { kind: undefined }],
    ["an unknown kind", { kind: "installment" }],
    ["no name", { name: undefined }],
    ["a blank name", { name: "   " }],
    ["a name that is too long", { name: "a".repeat(61) }],
    ["no amount", { amountCents: undefined }],
    ["an amount of zero", { amountCents: 0 }],
    ["a negative amount", { amountCents: -100 }],
    ["an amount with a fraction of a cent", { amountCents: 10.5 }],
    ["an amount as text", { amountCents: "100" }],
    ["no due day field", { dueDay: undefined }],
    ["a due day of zero", { dueDay: 0 }],
    ["a due day after the last", { dueDay: 32 }],
    ["no start", { startMonth: undefined }],
    ["a month that does not exist", { startMonth: "2027-00" }],
    ["no end field", { endMonth: undefined }],
    ["an end before the start", { endMonth: "2026-12" }],
  ])("refuses %s", async (_, changes) => {
    const response = await call(ana, "POST", "", { ...commitmentData(), ...changes });

    expect(response.status).toBe(400);
    await expect(errorOf(response)).resolves.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("accepts no due day, an end in the month of the start and a repeated name", async () => {
    await add(ana, { name: "Repetido" });

    const response = await call(
      ana,
      "POST",
      "",
      commitmentData({ name: "Repetido", dueDay: null, endMonth: "2027-01" }),
    );

    expect(response.status).toBe(201);
  });
});

describe("PATCH /api/commitments/:id", () => {
  it("changes the whole of it", async () => {
    const { id } = await add(ana, { startMonth: "2030-01" });
    const changes = commitmentData({
      kind: "fixed_bill",
      amountCents: 9990,
      dueDay: null,
      startMonth: "2030-02",
      endMonth: "2030-06",
    });

    const response = await call(ana, "PATCH", `/${id}`, changes);

    expect(response.status).toBe(204);
    expect((await listOf(ana, "2030-02")).items).toContainEqual({ id, ...changes });
  });

  it("refuses only a part of it", async () => {
    const { id } = await add(ana);

    const response = await call(ana, "PATCH", `/${id}`, { endMonth: "2027-06" });

    expect(response.status).toBe(400);
  });

  it("answers the same for one of another user and for one that does not exist", async () => {
    const mine = await add(ana);

    const theirs = await call(bia, "PATCH", `/${mine.id}`, commitmentData());
    const missing = await call(bia, "PATCH", `/${crypto.randomUUID()}`, commitmentData());

    expect([theirs.status, missing.status]).toEqual([404, 404]);
    await expect(errorOf(theirs)).resolves.toEqual(await errorOf(missing));
    expect((await listOf(ana)).items).toContainEqual(mine);
  });

  it("refuses an ID that is not one", async () => {
    const response = await call(ana, "PATCH", "/1", commitmentData());

    expect(response.status).toBe(400);
  });
});

describe("DELETE /api/commitments/:id", () => {
  it("removes it", async () => {
    const mine = await add(ana);

    const response = await call(ana, "DELETE", `/${mine.id}`);

    expect(response.status).toBe(204);
    expect((await listOf(ana)).items).not.toContainEqual(mine);
  });

  it("answers the same for one of another user and for one that does not exist", async () => {
    const mine = await add(ana);

    const theirs = await call(bia, "DELETE", `/${mine.id}`);
    const missing = await call(bia, "DELETE", `/${crypto.randomUUID()}`);

    expect([theirs.status, missing.status]).toEqual([404, 404]);
    await expect(errorOf(theirs)).resolves.toEqual(await errorOf(missing));
    expect((await listOf(ana)).items).toContainEqual(mine);
  });
});
