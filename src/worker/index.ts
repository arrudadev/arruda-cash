import { createApp } from "./app";
import { createPlatform } from "./platform/platform";
import { createQueueConsumer } from "./queue";

let app: ReturnType<typeof createApp> | undefined;
let consume: ReturnType<typeof createQueueConsumer> | undefined;

export default {
  fetch(request, env, ctx) {
    app ??= createApp(createPlatform(env));
    return app.fetch(request, env, ctx);
  },
  queue(batch, env) {
    consume ??= createQueueConsumer(createPlatform(env));
    return consume(batch);
  },
} satisfies ExportedHandler<Env>;
