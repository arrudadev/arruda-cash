import { env } from "cloudflare:workers";
import { createApp } from "@worker/app";
import { createPlatform } from "@worker/platform/platform";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTransaction } from "../../../../test/worker/create-transaction";
import { type Person, signIn } from "../../../../test/worker/sign-in";
import { storedTransactions } from "../../../../test/worker/stored-transactions";

const app = createApp(createPlatform(env));

let ana: Person;
let bia: Person;

beforeAll(async () => {
  ana = await signIn("ana@example.com");
  bia = await signIn("bia@example.com");
});

afterEach(() => {
  vi.useRealTimers();
});

const request = (path: string, person?: Person, body?: object) =>
  app.request(`http://localhost/api/import-start${path}`, {
    headers: {
      "content-type": "application/json",
      ...(person && { cookie: person.cookie }),
    },
    ...(body && { method: "PUT", body: JSON.stringify(body) }),
  });

describe("/api/import-start", () => {
  it("requires a session", async () => {
    const answers = [
      await request(""),
      await request("/preview?month=2026-06"),
      await request("", undefined, { month: "2026-06" }),
    ];

    expect(answers.map(({ status }) => status)).toEqual([401, 401, 401]);
  });

  it("tells what would be deleted, and deletes it only when saved", async () => {
    await createTransaction(ana.id);
    await createTransaction(bia.id);

    const before = await request("", ana);
    await expect(before.json()).resolves.toEqual({ month: null });
    const preview = await request("/preview?month=2026-06", ana);
    await expect(preview.json()).resolves.toEqual({ removed: 1 });
    await expect(storedTransactions(ana.id)).resolves.toHaveLength(1);

    const saved = await request("", ana, { month: "2026-06" });
    expect(saved.status).toBe(200);
    await expect(saved.json()).resolves.toEqual({ removed: 1 });
    await expect(storedTransactions(ana.id)).resolves.toEqual([]);
    const after = await request("", ana);
    await expect(after.json()).resolves.toEqual({ month: "2026-06" });

    await expect(storedTransactions(bia.id)).resolves.toHaveLength(1);
    const ofBia = await request("", bia);
    await expect(ofBia.json()).resolves.toEqual({ month: null });
  });

  it.each(["2026-13", "2026-6", "june", "2999-01", ""])("refuses %j", async (month) => {
    await createTransaction(bia.id);
    const saved = await storedTransactions(bia.id);

    const answers = [
      await request(`/preview?month=${month}`, bia),
      await request("", bia, { month }),
    ];

    expect(answers.map(({ status }) => status)).toEqual([400, 400]);
    await expect(storedTransactions(bia.id)).resolves.toEqual(saved);
  });

  it("accepts the current month of São Paulo, and not the next one", async () => {
    const beforeMidnight = "2026-07-01T02:59:00Z";
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(beforeMidnight) });

    const current = await request("/preview?month=2026-06", ana);
    const next = await request("/preview?month=2026-07", ana);

    expect([current.status, next.status]).toEqual([200, 400]);
  });
});
