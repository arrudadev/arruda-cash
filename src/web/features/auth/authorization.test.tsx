import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../../../../test/web/render-app";

// The auth client captures `fetch` on import, so it has to be replaced before that.
const fetchMock = vi.hoisted(() => {
  const mock = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", mock);
  return mock;
});

const session = { user: { id: "1", name: "Ana", email: "ana@example.com" }, session: { id: "1" } };
// As the server signs it: `ba_param` names what the signature covers, which is all that the client sends back.
const query = new URLSearchParams([
  ["client_id", "https://claude.ai/oauth/mcp-oauth-client-metadata"],
  ["scope", "expenses:read"],
  ["ba_param", "client_id"],
  ["ba_param", "scope"],
  ["sig", "fictional-signature"],
]).toString();

let signedIn: boolean;
let requests: { path: string; body: Record<string, unknown> }[];
let clientResponse: () => Response;
let answerResponse: () => Response;

beforeEach(() => {
  signedIn = true;
  requests = [];
  clientResponse = () => Response.json({ client_name: "Claude" });
  // A hash, so that jsdom can follow it as the redirect back to the application.
  answerResponse = () => Response.json({ redirect: true, url: "#callback" });

  fetchMock.mockImplementation(async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : input);
    if (init?.body) {
      requests.push({ path: pathname, body: JSON.parse(init.body as string) });
    }
    switch (pathname) {
      case "/api/auth/get-session":
        return Response.json(signedIn ? session : null);
      case "/api/auth/oauth2/public-client":
        return clientResponse();
      case "/api/auth/oauth2/consent":
      case "/api/auth/sign-in/email":
        return answerResponse();
      default:
        throw new Error(`Unexpected request: ${pathname}`);
    }
  });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

// The client of Better Auth reads the request from the address of the window.
function open(path: string) {
  window.history.replaceState(null, "", path);
  return renderApp(path);
}

describe("consent", () => {
  it("says who asks, what it will read and that it cannot change anything", async () => {
    open(`/consent?${query}`);

    expect(await screen.findByRole("heading", { name: "Autorizar Claude?" })).toBeInTheDocument();
    expect(await screen.findByText(/ana@example.com/)).toHaveTextContent(
      "claude.ai quer ler os dados de ana@example.com.",
    );
    expect(screen.getByRole("list")).toHaveTextContent("Lançamentos, com a descrição do banco");
    expect(screen.getByText(/É só leitura/)).toHaveTextContent(
      "O que for lido entra na conversa com Claude.",
    );
  });

  it.each([
    ["Autorizar", true],
    ["Cancelar", false],
  ])("answers with %s, and goes back to who asked", async (button, accept) => {
    const user = open(`/consent?${query}`);

    await user.click(await screen.findByRole("button", { name: button }));

    await waitFor(() => expect(window.location.hash).toBe("#callback"));
    expect(requests).toEqual([
      { path: "/api/auth/oauth2/consent", body: { accept, oauth_query: query } },
    ]);
    expect(screen.getByRole("button", { name: "Autorizar" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled();
  });

  it("asks to start again when the request expired", async () => {
    answerResponse = () => Response.json({ error: "invalid_signature" }, { status: 400 });
    const user = open(`/consent?${query}`);

    await user.click(await screen.findByRole("button", { name: "Autorizar" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("O pedido de acesso expirou.");
    expect(alert).toHaveTextContent("volte ao claude.ai e conecte de novo");
  });

  it("calls the application by its address when it has no name", async () => {
    clientResponse = () => Response.json({});
    open(`/consent?${query}`);

    expect(
      await screen.findByRole("heading", { name: "Autorizar claude.ai?" }),
    ).toBeInTheDocument();
  });

  it("offers to try again when the application cannot be read", async () => {
    clientResponse = () => Response.json({}, { status: 500 });
    const user = open(`/consent?${query}`);

    // The query client tries once more by itself, a second later.
    const retry = await screen.findByRole("button", { name: "Tentar de novo" }, { timeout: 3000 });
    clientResponse = () => Response.json({ client_name: "Claude" });
    await user.click(retry);

    expect(await screen.findByRole("heading", { name: "Autorizar Claude?" })).toBeInTheDocument();
  });

  it.each(["", "?client_id=https://claude.ai/oauth/x", "?client_id=not-a-url&sig=x"])(
    "has nothing to authorize at /consent%s",
    async (search) => {
      open(`/consent${search}`);

      expect(
        await screen.findByRole("heading", { name: "Nenhum pedido de acesso" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Autorizar" })).not.toBeInTheDocument();
    },
  );
});

describe("login to authorize", () => {
  it("carries the request on after signing in", async () => {
    signedIn = false;
    const user = open(`/login?${query}`);

    expect(
      await screen.findByText("Entre para autorizar o acesso aos seus dados."),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("E-mail"), "ana@example.com");
    await user.type(screen.getByLabelText("Senha"), "correct-horse-battery");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(window.location.hash).toBe("#callback"));
    expect(requests[0]?.body).toMatchObject({ oauth_query: query });
  });

  it("asks who is already signed in for the password, as the server did", async () => {
    open(`/login?${query}`);

    expect(await screen.findByRole("button", { name: "Entrar" })).toBeInTheDocument();
  });
});
