import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";
import { buildBot } from "./build-bot";

export default defineConfig(async () => ({
  envDir: false as const,
  plugins: [cloudflare()],
  define: { __DJ_SF_PROGRAM__: JSON.stringify(await buildBot()) },
}));
