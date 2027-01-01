export const viewUri = "ui://arruda-cash/view.html";

/**
 * Reads the page of the view, which is built apart and served with the assets, so that it is not in the
 * bundle of the Worker.
 */
export function createViewReader(assets: Pick<Fetcher, "fetch">) {
  return async () => {
    // Only the path counts for the assets. The host is a local one because the development server
    // refuses any other. The file is not named as a page, which would be answered at another address.
    const response = await assets.fetch("http://assets.localhost/mcp-view.txt");
    // Without the file, the fallback of the single page application answers with the page of the app.
    if (!response.ok || !response.headers.get("content-type")?.startsWith("text/plain")) {
      throw new Error(`The view is not among the assets: ${response.status}`);
    }
    return response.text();
  };
}
