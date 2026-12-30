import { screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { createMemoryRouter } from "react-router";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routes } from "@/routes";
import { waysToDismiss } from "../../../../test/web/accounts-screen";
import { commitment, installment } from "../../../../test/web/commitments-fixtures";
import { fakeApi } from "../../../../test/web/fake-api";
import { renderRouter } from "../../../../test/web/render-app";
import { stubMobileViewport } from "../../../../test/web/viewport";
import type { Commitment, Installment } from "./lib/commitments";

let api: ReturnType<typeof fakeApi>;
let router: ReturnType<typeof createMemoryRouter>;

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 0, 20, 12));
  api = fakeApi();
  fetchMock.mockImplementation(api.fetch);
});

afterEach(() => {
  vi.useRealTimers();
  toast.dismiss();
});

const rent = commitment();
const course = commitment({
  id: "commitment-2",
  name: "Curso Exemplo",
  amountCents: 25590,
  dueDay: null,
  endMonth: "2026-06",
});
const streaming = commitment({
  id: "commitment-3",
  kind: "subscription",
  name: "Streaming Exemplo",
  amountCents: 4490,
  dueDay: 8,
});

const loaded = () =>
  waitFor(() => {
    expect(screen.queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
    expect(document.querySelector("[aria-busy=true]")).not.toBeInTheDocument();
  });

const purchase = installment();

async function open(
  commitments: Commitment[] = [rent, course, streaming],
  address = "",
  installments: Installment[] = [],
) {
  api.commitments = commitments;
  api.installments = installments;
  router = createMemoryRouter(routes, { initialEntries: [`/commitments${address}`] });
  const user = renderRouter(router);
  await screen.findByRole("heading", { level: 1 });
  await loaded();
  return user;
}

const main = () => within(screen.getByRole("main"));
const saves = () => api.requests.filter(({ method }) => method !== "GET");
const address = () => router.state.location.search;
const total = (month = "janeiro") =>
  main().getByRole("region", { name: `Comprometido em ${month}` });
const tab = (name: RegExp) => main().getByRole("tab", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
const rowOf = (name: string) => main().getByText(name).closest("tr, li") as HTMLElement;
const cellsOf = (name: string) =>
  within(rowOf(name))
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.replace(/\s/g, " "));
const itemTexts = () =>
  main()
    .getAllByRole("listitem")
    .map((item) => item.textContent?.replace(/\s/g, " "));

async function chooseMonth(user: UserEvent, picker: string, month: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(`^${picker}: `) }));
  const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
  await user.click(months.getByRole("button", { name: month }));
}

async function openNew(commitments?: Commitment[], address?: string) {
  const user = await open(commitments, address);
  await user.click(screen.getByRole("button", { name: "Novo compromisso" }));
  await screen.findByRole("dialog", { name: "Novo compromisso" });
  return user;
}

async function openEdit(name = "Aluguel Exemplo", commitments?: Commitment[]) {
  const user = await open(commitments);
  await user.click(screen.getByRole("button", { name }));
  await screen.findByRole("dialog", { name });
  return user;
}

const create = (user: UserEvent) =>
  user.click(screen.getByRole("button", { name: "Criar compromisso" }));
const save = (user: UserEvent) => user.click(screen.getByRole("button", { name: "Salvar" }));

async function fill(user: UserEvent, name: string, amount: string) {
  await user.type(field("Nome"), name);
  await user.type(field("Valor estimado por mês"), amount);
}

describe("commitments page", () => {
  it("shows gray blocks while loading", async () => {
    api.respond("GET /api/commitments", () => new Promise<Response>(() => {}));
    router = createMemoryRouter(routes, { initialEntries: ["/commitments"] });
    renderRouter(router);

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Compromissos");
    expect(main().getByRole("status", { name: "Carregando" })).toBeInTheDocument();
  });

  it("offers to try again when the list does not load", async () => {
    api.fail("GET /api/commitments", 400);
    const user = await open();
    api.responses.clear();

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(await screen.findByRole("button", { name: "Aluguel Exemplo" })).toBeInTheDocument();
  });

  it("asks for the current month and shows what is committed, with each kind", async () => {
    await open();

    expect(api.requests.map(({ path }) => path)).toContain("/api/commitments?month=2026-01");
    expect(total()).toHaveTextContent("R$ 2.400,80");
    expect(total()).toHaveTextContent(
      "R$ 2.355,90 em contas fixas, R$ 44,90 em assinaturas e R$ 0,00 em parcelas.",
    );
    expect(tab(/^Todos/)).toHaveTextContent("Todos 3");
    expect(tab(/^Contas fixas/)).toHaveTextContent("Contas fixas 2");
    expect(tab(/^Assinaturas/)).toHaveTextContent("Assinaturas 1");
    expect(tab(/^Parcelas/)).toHaveTextContent("Parcelas 0");
  });

  it("lists them in groups, each with its sum, its day and its end", async () => {
    await open();

    expect(cellsOf("Aluguel Exemplo").slice(1, 4)).toEqual(["Dia 5", "Sem fim", "R$ 2.100,00"]);
    expect(cellsOf("Curso Exemplo").slice(1, 3)).toEqual(["Sem dia", "Até junho de 2026"]);
    const group = main().getByRole("rowheader", { name: "Contas fixas" }).closest("tr");
    expect(group).toHaveTextContent("R$ 2.355,90");
    expect(main().getByRole("rowheader", { name: "Assinaturas" })).toBeInTheDocument();
    expect(main().getByText("3 compromissos")).toBeInTheDocument();
  });

  it("says which is the last month of one", async () => {
    await open([rent, course, streaming], "?month=2026-06");

    expect(within(rowOf("Curso Exemplo")).getAllByText("Último mês")[0]).toBeInTheDocument();
  });

  it("shows items on mobile, with a button that has only an icon", async () => {
    stubMobileViewport();
    await open();

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(itemTexts()).toEqual([
      "Aluguel ExemploDia 5, sem fimR$ 2.100,00",
      "Curso ExemploAté junho de 2026R$ 255,90",
      "Streaming ExemploDia 8, sem fimR$ 44,90",
    ]);
    expect(main().getByRole("region", { name: "Contas fixas" })).toHaveTextContent("R$ 2.355,90");
    expect(screen.getByRole("button", { name: "Novo compromisso" })).toHaveTextContent("");
    expect(tab(/^Fixas/)).toHaveTextContent("Fixas 2");
  });
});

describe("month and tab", () => {
  it("shows one kind in its tab, without changing the total", async () => {
    const user = await open();

    await user.click(tab(/^Assinaturas/));

    expect(address()).toBe("?tab=subscription");
    expect(main().getByRole("button", { name: "Streaming Exemplo" })).toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Aluguel Exemplo" })).not.toBeInTheDocument();
    expect(main().getByText("1 assinatura")).toBeInTheDocument();
    expect(total()).toHaveTextContent("R$ 2.400,80");

    await user.click(tab(/^Todos/));
    expect(address()).toBe("");
  });

  it("starts from the month and the tab of the address", async () => {
    await open([rent, course, streaming], "?month=2026-07&tab=fixed_bill");

    expect(total("julho")).toHaveTextContent("R$ 2.144,90");
    expect(main().getByRole("button", { name: "Aluguel Exemplo" })).toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Curso Exemplo" })).not.toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Streaming Exemplo" })).not.toBeInTheDocument();
  });

  it("ignores a month and a tab that do not exist", async () => {
    await open([rent], "?month=2026-13&tab=bills");

    expect(total()).toBeInTheDocument();
    expect(tab(/^Todos/)).toHaveAttribute("aria-selected", "true");
  });

  it("shows another month, and the current one again", async () => {
    const user = await open();

    await chooseMonth(user, "Mês", "julho de 2026");
    await loaded();

    expect(address()).toBe("?month=2026-07");
    expect(total("julho")).toHaveTextContent("R$ 2.144,90");
    expect(main().queryByRole("button", { name: "Curso Exemplo" })).not.toBeInTheDocument();

    await chooseMonth(user, "Mês", "janeiro de 2026");
    await loaded();
    expect(address()).toBe("");
  });

  it("does not show the total and the counts of the month before while another loads", async () => {
    const user = await open();
    api.respond("GET /api/commitments", () => new Promise<Response>(() => {}));

    await chooseMonth(user, "Mês", "julho de 2026");

    expect(total("julho")).not.toHaveTextContent("R$");
    expect(tab(/^Todos/)).toHaveTextContent(/^Todos$/);
    expect(tab(/^Contas fixas/)).toHaveTextContent(/^Contas fixas$/);
  });

  it("keeps the labels of the month before while another loads", async () => {
    const june = installment({ date: "2026-06-14" });
    const user = await open([rent, course], "?month=2026-06", [june]);
    api.respond("GET /api/commitments", () => new Promise<Response>(() => {}));

    await chooseMonth(user, "Mês", "julho de 2026");

    expect(main().getByRole("table").closest("[aria-busy]")).toHaveAttribute("aria-busy", "true");
    expect(within(rowOf("Curso Exemplo")).getAllByText("Último mês")[0]).toBeInTheDocument();
    expect(cellsOf("Loja Exemplo")[2]).toBe("3 de 10, até janeiro de 2027");
  });

  it.each([
    ["fixed_bill", "Nenhuma conta fixa em janeiro", streaming],
    ["subscription", "Nenhuma assinatura em janeiro", rent],
  ])("says when the tab %s is empty", async (value, title, other) => {
    await open([other], `?tab=${value}`);

    expect(main().getByRole("heading", { level: 2, name: title })).toBeInTheDocument();
    expect(tab(/^Todos/)).toHaveTextContent("Todos 1");
    expect(total()).toHaveTextContent("R$");
  });

  it("says when the month has none, though there are others", async () => {
    await open([rent], "?month=2025-12");

    expect(
      main().getByRole("heading", { level: 2, name: "Nenhum compromisso em dezembro" }),
    ).toBeInTheDocument();
    expect(total("dezembro")).toHaveTextContent("R$ 0,00");
    expect(tab(/^Todos/)).toHaveTextContent("Todos 0");
  });
});

describe("card installments", () => {
  const withInstallment = (address = "") => open([rent, course, streaming], address, [purchase]);

  it("shows them after the other groups, with their sum and in the totals", async () => {
    await withInstallment();

    expect(total()).toHaveTextContent("R$ 2.490,70");
    expect(total()).toHaveTextContent(
      "R$ 2.355,90 em contas fixas, R$ 44,90 em assinaturas e R$ 89,90 em parcelas.",
    );
    expect(tab(/^Todos/)).toHaveTextContent("Todos 4");
    expect(tab(/^Parcelas/)).toHaveTextContent("Parcelas 1");
    const headers = main().getAllByRole("rowheader");
    expect(headers.map((header) => header.textContent)).toEqual([
      "Contas fixas",
      "Assinaturas",
      "Parcelas do cartão, entram sozinhas",
    ]);
    expect(headers[2]?.closest("tr")).toHaveTextContent("R$ 89,90");
    expect(cellsOf("Loja Exemplo").slice(1, 4)).toEqual([
      "Dia 14",
      "3 de 10, até agosto",
      "R$ 89,90",
    ]);
    expect(main().getByText("4 compromissos")).toBeInTheDocument();
  });

  it.each([
    ["this year", "2026-01", 3, 10, "3 de 10, até agosto"],
    ["the last one", "2026-01", 10, 10, "10 de 10, até janeiro"],
    ["the next year", "2026-11", 3, 10, "3 de 10, até junho de 2027"],
    ["the turn of the year", "2026-12", 1, 2, "1 de 2, até janeiro de 2027"],
    ["a future month", "2027-03", 4, 5, "4 de 5, até abril"],
  ])("tells the last month of one that ends in %s", async (_, month, number, count, text) => {
    const item = installment({ date: `${month}-14`, number, total: count });

    await open([], `?month=${month}`, [item]);

    expect(cellsOf("Loja Exemplo")[2]).toBe(text);
  });

  it("tells the true last month of one moved to another", async () => {
    const moved = { ...installment({ date: "2025-12-29" }), ownMonth: "2026-01" };

    await open([], "?month=2026-01", [moved]);

    expect(cellsOf("Loja Exemplo")[2]).toBe("3 de 10, até julho");
  });

  it("has a tab of its own, in the address, without changing the total", async () => {
    const user = await withInstallment();

    await user.click(tab(/^Parcelas/));

    expect(address()).toBe("?tab=installments");
    expect(main().getByText("Loja Exemplo")).toBeInTheDocument();
    expect(main().queryByText("Aluguel Exemplo")).not.toBeInTheDocument();
    expect(main().getByText("1 parcela")).toBeInTheDocument();
    expect(total()).toHaveTextContent("R$ 2.490,70");
  });

  it("only shows them, as they open nothing", async () => {
    const user = await withInstallment();

    await user.click(main().getByText("Loja Exemplo"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const row = within(rowOf("Loja Exemplo"));
    expect(row.queryByRole("button")).not.toBeInTheDocument();
    expect(rowOf("Loja Exemplo").querySelector("svg")).toBeNull();
    expect(rowOf("Aluguel Exemplo").querySelector("svg")).not.toBeNull();
  });

  it("adds a fixed bill from their tab", async () => {
    const user = await withInstallment("?tab=installments");

    await user.click(screen.getByRole("button", { name: "Novo compromisso" }));
    await screen.findByRole("dialog", { name: "Novo compromisso" });

    expect(screen.getByRole("button", { name: "Conta fixa" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("button", { name: "Parcelas" })).not.toBeInTheDocument();
  });

  it.each([
    ["Conta fixa", "?tab=fixed_bill"],
    ["Assinatura", "?tab=subscription"],
  ])("shows a new %s added from their tab, in the tab of its kind", async (kind, search) => {
    const user = await withInstallment("?tab=installments");
    await user.click(screen.getByRole("button", { name: "Novo compromisso" }));
    await screen.findByRole("dialog", { name: "Novo compromisso" });

    await user.click(screen.getByRole("button", { name: kind }));
    await fill(user, "Academia Exemplo", "99");
    await create(user);

    await closed();
    expect(address()).toBe(search);
    expect(await main().findByText("Academia Exemplo")).toBeInTheDocument();
  });

  it("are enough for the page, without any commitment typed", async () => {
    const user = await open([], "", [purchase]);

    expect(main().queryByText("Nenhum compromisso ainda")).not.toBeInTheDocument();
    expect(total()).toHaveTextContent("R$ 89,90");
    expect(tab(/^Todos/)).toHaveTextContent("Todos 1");
    expect(main().getByText("1 parcela")).toBeInTheDocument();

    await user.click(tab(/^Contas fixas/));
    expect(
      main().getByRole("heading", { level: 2, name: "Nenhuma conta fixa em janeiro" }),
    ).toBeInTheDocument();
  });

  it("says when their tab is empty", async () => {
    await open([rent], "?tab=installments");

    expect(
      main().getByRole("heading", { level: 2, name: "Nenhuma parcela em janeiro" }),
    ).toBeInTheDocument();
    expect(main().getByText("As compras parceladas no cartão entram aqui sozinhas.")).toBeVisible();
  });

  it("invites to create the first commitment only in a month without them", async () => {
    const march = installment({ date: "2026-03-14" });
    const user = await open([], "", [march]);
    expect(main().getByRole("heading", { level: 2 })).toHaveTextContent("Nenhum compromisso ainda");
    expect(main().getByText(/As parcelas do cartão entram sozinhas\./)).toBeInTheDocument();

    await chooseMonth(user, "Mês", "março de 2026");
    await loaded();

    expect(main().queryByText("Nenhum compromisso ainda")).not.toBeInTheDocument();
    expect(main().getByText("Loja Exemplo")).toBeInTheDocument();
  });

  it("keeps inviting while another month loads, without flickering", async () => {
    const user = await open([]);
    api.respond("GET /api/commitments", () => new Promise<Response>(() => {}));

    await chooseMonth(user, "Mês", "março de 2026");

    expect(main().getByRole("heading", { level: 2 })).toHaveTextContent("Nenhum compromisso ainda");
    expect(main().queryByRole("status", { name: "Carregando" })).not.toBeInTheDocument();
  });

  it("shows them in items on mobile", async () => {
    stubMobileViewport();
    const user = await open([rent], "", [purchase]);

    expect(itemTexts()).toEqual([
      "Aluguel ExemploDia 5, sem fimR$ 2.100,00",
      "Loja ExemploDia 14, 3 de 10, até agostoR$ 89,90",
    ]);
    const group = main().getByRole("region", { name: "Parcelas do cartão, entram sozinhas" });
    expect(group).toHaveTextContent("R$ 89,90");
    expect(within(group).queryByRole("button")).not.toBeInTheDocument();

    await user.click(tab(/^Parcelas/));
    expect(address()).toBe("?tab=installments");
    expect(itemTexts()).toHaveLength(1);
  });
});

describe("new commitment", () => {
  it("invites to create the first one, and shows it", async () => {
    const user = await open([]);
    expect(main().getByRole("heading", { level: 2 })).toHaveTextContent("Nenhum compromisso ainda");
    expect(main().queryByRole("tab")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Novo compromisso" }));
    await screen.findByRole("dialog", { name: "Novo compromisso" });
    await fill(user, "  Condomínio Exemplo ", "420,5");
    await create(user);

    await closed();
    expect(saves()).toEqual([
      {
        method: "POST",
        path: "/api/commitments",
        body: {
          kind: "fixed_bill",
          name: "Condomínio Exemplo",
          amountCents: 42050,
          dueDay: null,
          startMonth: "2026-01",
          endMonth: null,
        },
      },
    ]);
    expect(main().getByRole("button", { name: "Condomínio Exemplo" })).toBeInTheDocument();
    expect(total()).toHaveTextContent("R$ 420,50");
    expect(screen.queryByText(/começa em|vai até/)).not.toBeInTheDocument();
  });

  it("starts in the open month, with the kind of the tab", async () => {
    const user = await openNew([rent], "?month=2026-03&tab=subscription");

    await fill(user, "Música Exemplo", "1.234,56");
    await user.type(field("Dia do vencimento"), "22");
    await create(user);

    await closed();
    expect(saves()[0]?.body).toMatchObject({
      kind: "subscription",
      amountCents: 123456,
      dueDay: 22,
      startMonth: "2026-03",
    });
  });

  it("is created with a chosen kind, start and last month", async () => {
    const user = await openNew();

    await user.click(screen.getByRole("button", { name: "Assinatura" }));
    await fill(user, "Academia Exemplo", "99,90");
    await chooseMonth(user, "Começa em", "fevereiro de 2026");
    await user.click(screen.getByRole("button", { name: "Em um mês" }));
    await chooseMonth(user, "Último mês", "maio de 2026");
    await create(user);

    await closed();
    expect(saves()[0]?.body).toMatchObject({
      kind: "subscription",
      startMonth: "2026-02",
      endMonth: "2026-05",
    });
  });

  it.each([
    ["starts later", "março de 2026", undefined, "Academia Exemplo começa em março de 2026."],
    [
      "ended before",
      "novembro de 2025",
      "dezembro de 2025",
      "Academia Exemplo vai até dezembro de 2025.",
    ],
  ])("says why one that %s does not show", async (_, start, end, message) => {
    const user = await openNew([rent]);
    await fill(user, "Academia Exemplo", "99,90");
    if (start.endsWith("2025")) {
      await user.click(screen.getByRole("button", { name: /^Começa em: / }));
      const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
      await user.click(months.getByRole("button", { name: "Ano anterior" }));
      await user.click(months.getByRole("button", { name: start }));
    } else {
      await chooseMonth(user, "Começa em", start);
    }
    if (end) {
      await user.click(screen.getByRole("button", { name: "Em um mês" }));
      await user.click(screen.getByRole("button", { name: /^Último mês: / }));
      const months = within(await screen.findByRole("dialog", { name: "Escolher mês" }));
      await user.click(months.getByRole("button", { name: "Ano anterior" }));
      await user.click(months.getByRole("button", { name: end }));
    }

    await create(user);

    await closed();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("proposes the start as the last month of one that starts later", async () => {
    const user = await openNew();
    await chooseMonth(user, "Começa em", "abril de 2026");

    await user.click(screen.getByRole("button", { name: "Em um mês" }));

    expect(screen.getByRole("button", { name: "Último mês: abril de 2026" })).toBeInTheDocument();
  });

  it("does not accept a last month before the start", async () => {
    const user = await openNew();
    await fill(user, "Curso Exemplo", "100");
    await user.click(screen.getByRole("button", { name: "Em um mês" }));
    await chooseMonth(user, "Último mês", "fevereiro de 2026");
    await chooseMonth(user, "Começa em", "março de 2026");

    expect(screen.getByRole("alert")).toHaveTextContent(
      "O último mês não pode ser antes de março de 2026.",
    );
    await create(user);
    expect(saves()).toEqual([]);
  });

  it("says what is missing only after trying to create", async () => {
    const user = await openNew();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    await user.type(field("Nome"), "   ");
    await user.type(field("Dia do vencimento"), "32");
    await create(user);

    expect(screen.getAllByRole("alert").map((alert) => alert.textContent)).toEqual([
      "Digite um nome.",
      "Use um valor maior que zero, como 1.234,56.",
      "Use um dia de 1 a 31.",
    ]);
    expect(field("Nome")).toHaveAttribute("aria-invalid", "true");
    expect(saves()).toEqual([]);
  });

  it.each(["0", "-5", "1,999", "abc"])("refuses the amount %j", async (amount) => {
    const user = await openNew();
    await fill(user, "Curso Exemplo", amount);

    await create(user);

    expect(screen.getByRole("alert")).toHaveTextContent("Use um valor maior que zero");
    expect(saves()).toEqual([]);
  });

  it.each(waysToDismiss)("starts empty after being closed with %s", async (_, dismiss) => {
    api.fail("POST /api/commitments", 500, "INTERNAL_ERROR");
    const user = await openNew();
    await fill(user, "Curso Exemplo", "100");
    await create(user);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "O que você digitou continua aqui. Tente de novo.",
    );
    expect(field("Nome")).toHaveValue("Curso Exemplo");

    await dismiss(user);
    await closed();
    await user.click(screen.getByRole("button", { name: "Novo compromisso" }));

    expect(await screen.findByRole("textbox", { name: "Nome" })).toHaveValue("");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not close while it saves", async () => {
    api.respond("POST /api/commitments", () => new Promise<Response>(() => {}));
    const user = await openNew();
    await fill(user, "Curso Exemplo", "100");
    await create(user);

    await user.keyboard("{Escape}");
    await user.type(field("Nome"), "{Enter}");

    expect(screen.getByRole("dialog", { name: "Novo compromisso" })).toBeInTheDocument();
    expect(saves()).toHaveLength(1);
  });

  it("is created on mobile", async () => {
    stubMobileViewport();
    const user = await openNew([]);

    await fill(user, "Internet Exemplo", "99,9");
    await create(user);

    await closed();
    expect(main().getByRole("listitem")).toHaveTextContent("Internet ExemploSem fim");
  });
});

describe("edit commitment", () => {
  it("opens with what was saved, and saves the changes", async () => {
    const user = await openEdit();
    expect(screen.getByRole("dialog")).toHaveTextContent("Conta fixa, sem fim");
    expect(field("Nome")).toHaveValue("Aluguel Exemplo");
    expect(field("Valor estimado por mês")).toHaveValue("2.100,00");
    expect(field("Dia do vencimento")).toHaveValue("5");
    expect(screen.getByRole("button", { name: "Conta fixa" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.clear(field("Valor estimado por mês"));
    await user.type(field("Valor estimado por mês"), "2.200");
    await user.clear(field("Dia do vencimento"));
    await save(user);

    await closed();
    expect(saves()).toEqual([
      {
        method: "PATCH",
        path: "/api/commitments/commitment-1",
        body: {
          kind: "fixed_bill",
          name: "Aluguel Exemplo",
          amountCents: 220000,
          dueDay: null,
          startMonth: "2026-01",
          endMonth: null,
        },
      },
    ]);
    expect(total()).toHaveTextContent("R$ 2.500,80");
  });

  it("ends it in the open month unless another is chosen", async () => {
    const user = await openEdit();

    await user.click(screen.getByRole("button", { name: "Em um mês" }));
    await save(user);

    await closed();
    expect(saves()[0]?.body).toMatchObject({ endMonth: "2026-01" });
    expect(within(rowOf("Aluguel Exemplo")).getAllByText("Último mês")[0]).toBeInTheDocument();

    await chooseMonth(user, "Mês", "fevereiro de 2026");
    await loaded();
    expect(main().queryByRole("button", { name: "Aluguel Exemplo" })).not.toBeInTheDocument();
  });

  it("takes the end back", async () => {
    const user = await openEdit("Curso Exemplo");
    expect(screen.getByRole("dialog")).toHaveTextContent("Conta fixa, até junho de 2026");
    expect(screen.getByRole("button", { name: "Último mês: junho de 2026" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sem fim" }));
    await save(user);

    await closed();
    expect(saves()[0]?.body).toMatchObject({ endMonth: null });
  });

  it("says why it left the open month", async () => {
    const user = await openEdit();

    await chooseMonth(user, "Começa em", "março de 2026");
    await save(user);

    await closed();
    expect(await screen.findByText("Aluguel Exemplo começa em março de 2026.")).toBeInTheDocument();
    expect(main().queryByRole("button", { name: "Aluguel Exemplo" })).not.toBeInTheDocument();
  });

  it("says when the commitment no longer exists", async () => {
    api.fail("PATCH /api/commitments/commitment-1", 404, "NOT_FOUND");
    const user = await openEdit();

    await save(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Este compromisso não existe mais.");
  });
});

describe("delete commitment", () => {
  async function openDelete() {
    const user = await openEdit();
    await user.click(screen.getByRole("button", { name: "Excluir" }));
    return {
      user,
      dialog: await screen.findByRole("dialog", { name: "Excluir Aluguel Exemplo?" }),
    };
  }

  it("asks first, then removes it and closes both", async () => {
    const { user, dialog } = await openDelete();
    expect(dialog).toHaveTextContent(
      "Sai de todos os meses, inclusive dos anteriores. Para parar só daqui em diante, escolha o último mês.",
    );
    expect(saves()).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await closed();
    expect(saves()).toEqual([
      { method: "DELETE", path: "/api/commitments/commitment-1", body: undefined },
    ]);
    expect(main().queryByRole("button", { name: "Aluguel Exemplo" })).not.toBeInTheDocument();
    expect(total()).toHaveTextContent("R$ 300,80");
  });

  it("keeps it and the panel when cancelled", async () => {
    const { user, dialog } = await openDelete();

    await user.click(within(dialog).getByRole("button", { name: "Cancelar" }));

    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Excluir Aluguel Exemplo?" }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("dialog", { name: "Aluguel Exemplo" })).toBeInTheDocument();
    expect(saves()).toEqual([]);
  });

  it.each([
    ["NOT_FOUND", 404, "Este compromisso não existe mais. Feche e confira a lista."],
    ["INTERNAL_ERROR", 500, "Não foi possível concluir a operação. Tente novamente."],
  ])("explains %s and stays open", async (code, status, message) => {
    api.fail("DELETE /api/commitments/commitment-1", status, code);
    const { user, dialog } = await openDelete();

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
  });

  it("is asked in a drawer on mobile", async () => {
    stubMobileViewport();
    const { user, dialog } = await openDelete();

    await user.click(within(dialog).getByRole("button", { name: "Excluir" }));

    await closed();
    expect(main().queryByRole("button", { name: "Aluguel Exemplo" })).not.toBeInTheDocument();
  });
});
