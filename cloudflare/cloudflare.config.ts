import { bindings, defineConfig, defineContainer, exports, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const workerName = "discord-music";
const audio = defineContainer({
  name: "discord-music-audio",
  schedulingPolicy: "durable-object",
  images: { bot: { dockerfile: "../Dockerfile", buildContext: ".." } },
});

export default defineConfig(({ mode }) => {
  const active = mode === "active";
  return {
    worker: {
      name: workerName,
      compatibilityDate: "2026-12-22",
      entrypoint,
      workersDev: false,
      previewUrls: false,
      triggers: [triggers.scheduled({ schedule: "*/2 * * * *" })],
      env: {
        MUSIC: bindings.durableObject({ worker: workerName, exportName: "MusicBot" }),
        BUILD: bindings.versionMetadata(),
        BOT_ENABLED: bindings.text(active ? "1" : "0"),
        ...(active ? {
          DISCORD_TOKEN: bindings.secret(),
          DISCORD_GUILD_ID: bindings.secret(),
        } : {}),
      },
      exports: {
        MusicBot: exports.durableObject({ storage: "sqlite", container: audio }),
      },
    },
    containers: [audio],
  };
});
