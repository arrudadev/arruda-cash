import { createApp } from "./app";
import { createPlatform } from "./platform/platform";

let app: ReturnType<typeof createApp> | undefined;

export default {
  fetch(request, env, ctx) {
    app ??= createApp(createPlatform(env));
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
