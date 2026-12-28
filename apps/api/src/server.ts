import { existsSync } from "node:fs";
import { join } from "node:path";
import { buildApp } from "./app.ts";

const isProduction = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT ?? 3000);
const webRoot = join(import.meta.dirname, "../../web/dist");

if (isProduction && !existsSync(join(webRoot, "index.html"))) {
  throw new Error("The web app is not built. Run `pnpm build` first.");
}

const app = buildApp({ logger: true, ...(isProduction && { webRoot }) });

await app.listen({ port, host: isProduction ? "0.0.0.0" : "localhost" });
