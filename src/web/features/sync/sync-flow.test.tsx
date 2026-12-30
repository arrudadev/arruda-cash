import { act, screen, within } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "@/global/lib/query-client";
import { account, bank, overview } from "../../../../test/web/accounts-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderApp } from "../../../../test/web/render-app";
import { syncStatus } from "../../../../test/web/sync-fixtures";
import { type SyncStatus, syncQueryKey } from "./lib/sync";

let api: ReturnType<typeof fakeApi>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  api = fakeApi();
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  act(() => {
    toast.dismiss();
  });
  vi.useRealTimers();
});

const requests = (method: string, path = "/api/sync") =>
  api.requests.filter((request) => request.method === method && request.path === path);
const syncButton = () => within(screen.getByRole("main")).getByRole("button", { name: /^Sincr/ });
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 10)));

async function pass(milliseconds: number) {
  await act(() => vi.advanceTimersByTimeAsync(milliseconds));
  await settle();
}

// `waitFor` looks again on an interval, and the intervals only pass when a test says so. Waiting before the
// first look lets React draw what the last answer changed.
async function eventually(check: () => void) {
  for (let attempt = 0; attempt < 100; attempt++) {
    await settle();
    try {
      return check();
    } catch {}
  }
  check();
}

const isWatching = () => eventually(() => expect(vi.getTimerCount()).toBeGreaterThan(0));

async function open(path: string, status: Partial<SyncStatus>, queryClient = createQueryClient()) {
  api.sync = syncStatus(status);
  const user = renderApp(path, queryClient);
  await eventually(() => expect(queryClient.getQueryData(syncQueryKey)).toBeDefined());
  if (status.state === "running") {
    await isWatching();
  }
  return user;
}

async function finish(status: Partial<SyncStatus>) {
  api.sync = syncStatus(status);
  await isWatching();
  await pass(3000);
}

describe("sync flow", () => {
  it.each(["idle", "finished", "failed", "interrupted"] as const)(
    "asks once and says nothing about one that was already %s",
    async (state) => {
      await open("/", { state, added: 8 });

      await pass(10_000);

      expect(requests("GET")).toHaveLength(1);
      expect(document.querySelector("[data-sonner-toast]")).not.toBeInTheDocument();
    },
  );

  it("asks every 3 seconds while it runs, and stops when it ends", async () => {
    await open("/", { state: "running" });

    await pass(2999);
    expect(requests("GET")).toHaveLength(1);
    await pass(1);
    expect(requests("GET")).toHaveLength(2);
    await pass(3000);
    expect(requests("GET")).toHaveLength(3);

    await finish({ added: 8 });
    expect(await screen.findByText("8 lançamentos novos")).toBeInTheDocument();
    await pass(10_000);
    expect(requests("GET")).toHaveLength(4);
  });

  it("does not ask while the tab is hidden", async () => {
    await open("/", { state: "running" });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");

    await pass(9000);
    expect(requests("GET")).toHaveLength(1);

    visibility.mockReturnValue("visible");
    await pass(3000);
    expect(requests("GET")).toHaveLength(2);
  });

  it("asks at the same pace on a page that shows the progress", async () => {
    await open("/accounts", { state: "running" });
    await eventually(() => expect(syncButton()).toBeDisabled());

    await pass(9000);

    expect(requests("GET")).toHaveLength(4);
  });

  it("loads the categories and the rules again when it ends, for what was categorized", async () => {
    await open("/categories", { state: "running" });
    await eventually(() => expect(requests("GET", "/api/rules")).toHaveLength(1));
    expect(requests("GET", "/api/categories")).toHaveLength(1);

    await finish({ added: 2 });

    await eventually(() => expect(requests("GET", "/api/rules")).toHaveLength(2));
    expect(requests("GET", "/api/categories")).toHaveLength(2);
  });

  it("starts, blocks the button until the end and loads the accounts again", async () => {
    const user = await open("/accounts", { state: "idle", lastCompletedAt: null });
    await screen.findByRole("region", { name: "Banco Exemplo" });
    expect(screen.queryByText(/^Sincronizado/)).not.toBeInTheDocument();

    await user.click(syncButton());
    await eventually(() => expect(requests("GET", "/api/accounts")).toHaveLength(2));
    expect(syncButton()).toBeDisabled();

    api.overview = overview({ banks: [bank({ name: "Banco Atualizado" })] });
    await finish({ added: 1 });

    expect(await screen.findByText("1 lançamento novo")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Banco Atualizado" })).toBeInTheDocument();
    expect(screen.getByText(/^Sincronizado hoje às/)).toBeInTheDocument();
    expect(syncButton()).toBeEnabled();
    expect(requests("POST")).toHaveLength(1);
  });

  it.each([
    [{ added: 0 }, [], "Nenhum lançamento novo"],
    [{ state: "failed" }, [], "Não foi possível sincronizar. Tente de novo em alguns minutos."],
    [{ state: "interrupted" }, [], "A sincronização parou antes do fim. Tente de novo."],
    [{ added: 8 }, [bank({ status: "expired" })], "Não foi possível atualizar: Banco Exemplo"],
    [
      { added: 8, failedAccountIds: ["account-1"] },
      [bank()],
      "Não foi possível atualizar: Banco Exemplo",
    ],
    [
      { added: 8, failedAccountIds: ["other"] },
      [bank({ status: "failed" }), bank({ id: "bank-2", accounts: [account({ id: "other" })] })],
      "Não foi possível atualizar 2 bancos",
    ],
    [{ added: 8 }, [bank({ status: "expired", active: false })], "8 lançamentos novos"],
  ] as const)("tells how it ended: %j", async (status, banks, text) => {
    api.overview = overview({ banks: [...banks] });
    // A page without notices of its own, so that the text can only be of the toast.
    await open("/more", { state: "running" });

    await finish(status as Partial<SyncStatus>);

    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("still tells what is new when a bank fails", async () => {
    api.overview = overview({ banks: [bank({ status: "failed" })] });
    await open("/", { state: "running" });

    await finish({ added: 8 });

    expect(await screen.findByText("8 lançamentos novos.")).toBeInTheDocument();
  });

  it("does not name the bank when the accounts do not load", async () => {
    api.fail("GET /api/accounts", 400);
    await open("/", { state: "running" });

    await finish({ failedAccountIds: ["account-1"] });

    expect(await screen.findByText("Não foi possível atualizar algumas contas")).toBeVisible();
  });

  it.each([
    [409, "PLUGGY_NOT_CONFIGURED", "A conexão com a Pluggy não está configurada."],
    [500, "INTERNAL_ERROR", "Não foi possível concluir a operação. Tente novamente."],
  ])("says why it could not start: %i", async (status, code, text) => {
    const user = await open("/accounts", { state: "idle" });
    await screen.findByRole("region", { name: "Banco Exemplo" });
    api.fail("POST /api/sync", status, code);

    await user.click(syncButton());

    expect(await screen.findByText(text)).toBeInTheDocument();
    await eventually(() => expect(syncButton()).toBeEnabled());
  });

  it("follows one that starts after the first request failed", async () => {
    api.fail("GET /api/sync", 400);
    const queryClient = createQueryClient();
    const user = renderApp("/accounts", queryClient);
    await screen.findByRole("region", { name: "Banco Exemplo" });
    api.responses.clear();

    await user.click(syncButton());
    await eventually(() => expect(queryClient.getQueryData(syncQueryKey)).toBeDefined());
    await isWatching();
    expect(syncButton()).toBeDisabled();
    await finish({ added: 8 });

    expect(await screen.findByText("8 lançamentos novos")).toBeInTheDocument();
  });

  it("does not bring the data back after the cache is dropped", async () => {
    let answer: (response: Response) => void = () => {};
    api.respond("POST /api/sync", () => new Promise<Response>((resolve) => (answer = resolve)));
    const queryClient = createQueryClient();
    const user = await open("/accounts", { state: "idle" }, queryClient);
    await screen.findByRole("region", { name: "Banco Exemplo" });
    await user.click(syncButton());

    api.respond("GET /api/sync", () => new Promise<Response>(() => {}));
    queryClient.removeQueries({ queryKey: syncQueryKey });
    answer(Response.json(syncStatus({ state: "running" })));

    await eventually(() => expect(queryClient.isMutating()).toBe(0));
    expect(queryClient.getQueryData(syncQueryKey)).toBeUndefined();
  });

  it("does not show the result after the cache is dropped", async () => {
    let answer: (response: Response) => void = () => {};
    const queryClient = createQueryClient();
    await open("/", { state: "running" }, queryClient);
    api.respond("GET /api/accounts", () => new Promise<Response>((resolve) => (answer = resolve)));

    await finish({ added: 8 });
    queryClient.removeQueries({ queryKey: syncQueryKey });
    answer(Response.json(overview()));
    await pass(0);

    expect(document.querySelector("[data-sonner-toast]")).not.toBeInTheDocument();
  });
});
