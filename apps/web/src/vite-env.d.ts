/** Only for `pnpm dev`. The Vite settings check that both are there. */
interface ImportMetaEnv {
  readonly VITE_DATABASE_URL: string;
  readonly VITE_PUBLIC_KEY: string;
}
