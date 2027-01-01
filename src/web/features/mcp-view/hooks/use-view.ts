import type { Transport } from "@modelcontextprotocol/client";
import { App, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";
import { useEffect, useRef, useState } from "react";
import { isViewData } from "../lib/view";
import type { ViewData } from "../lib/view-data";

export type ViewResult =
  { status: "loading" } | { status: "error" } | { status: "ready"; data: ViewData };

/** @param transport Only replaced by tests. The default talks to the window around this one. */
export function useView(transport?: Transport) {
  const [result, setResult] = useState<ViewResult>({ status: "loading" });
  const [host, setHost] = useState<McpUiHostContext>({});
  const connected = useRef<App>(undefined);

  useEffect(() => {
    const app = new App(
      { name: "arruda-cash-view", version: "1.0.0" },
      { availableDisplayModes: ["inline", "fullscreen"] },
    );
    app.ontoolresult = ({ isError, structuredContent }) => {
      setResult(
        !isError && isViewData(structuredContent)
          ? { status: "ready", data: structuredContent }
          : { status: "error" },
      );
    };
    app.ontoolcancelled = () => setResult({ status: "error" });
    app.onhostcontextchanged = (changes) => setHost((current) => ({ ...current, ...changes }));
    app
      .connect(transport)
      .then(() => {
        connected.current = app;
        setHost((current) => ({ ...app.getHostContext(), ...current }));
      })
      .catch(() => setResult({ status: "error" }));

    return () => {
      connected.current = undefined;
      void app.close();
    };
  }, [transport]);

  /** For the hosts that cut what is tall, such as on a phone. */
  async function toggleFullscreen() {
    const wanted = host.displayMode === "fullscreen" ? "inline" : "fullscreen";
    const answer = await connected.current?.requestDisplayMode({ mode: wanted });
    if (answer) {
      setHost((current) => ({ ...current, displayMode: answer.mode }));
    }
  }

  return { result, host, toggleFullscreen };
}
