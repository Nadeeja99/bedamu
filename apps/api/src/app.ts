import { APP_NAME } from "@bedamu/shared";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyServerOptions } from "fastify";

interface AppOptions {
  /** Folder with the built web app. Leave out in development, where Vite serves it. */
  webRoot?: string;
  logger?: FastifyServerOptions["logger"];
}

export function buildApp({ webRoot, logger = false }: AppOptions = {}) {
  const app = Fastify({ logger });

  app.get("/health", () => ({ app: APP_NAME, status: "ok" }));

  if (webRoot === undefined) return app;

  // File names under /assets/ contain a hash of their content, so they never change.
  app.register(fastifyStatic, {
    root: webRoot,
    maxAge: "365d",
    immutable: true,
    index: false,
  });

  const openWebApp = { maxAge: 0, immutable: false };
  app.get("/", (_request, reply) => reply.sendFile("index.html", openWebApp));
  // Screens such as /g/<id> exist only in the browser, so the server returns the same page.
  app.get("/g", (_request, reply) => reply.sendFile("index.html", openWebApp));
  app.get("/g/:id", (_request, reply) =>
    reply.sendFile("index.html", openWebApp),
  );

  return app;
}
