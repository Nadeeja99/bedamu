import { DATABASE_URL, PUBLIC_KEY } from "./config.ts";

/**
 * A release always uses the real database. `pnpm dev` uses the one in apps/web/.env.local, so that
 * trying something out does not create groups between those of real people.
 */
export const database =
  import.meta.env.MODE === "development"
    ? {
        url: import.meta.env.VITE_DATABASE_URL.replace(/\/+$/, ""),
        key: import.meta.env.VITE_PUBLIC_KEY,
      }
    : { url: DATABASE_URL, key: PUBLIC_KEY };
