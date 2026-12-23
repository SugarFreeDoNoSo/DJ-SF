import { fileURLToPath, URL } from "node:url";
import { build } from "rolldown";

// El contenedor ya incluye las bibliotecas nativas, Bun, Deno, yt-dlp y FFmpeg.
// Se empaqueta solo la aplicación, sin expandir variables de entorno ni leer .env.
export async function buildBot() {
  const { output } = await build({
    input: fileURLToPath(new URL("../src/main.ts", import.meta.url)),
    platform: "node",
    external: [/^node:/, "discord.js", "@discordjs/voice"],
    write: false,
    transform: { define: { "import.meta.main": "false" } },
    output: { format: "es", minify: true },
  });
  const [entry] = output;
  if (output.length !== 1 || entry?.type !== "chunk" || !entry.isEntry || !entry.code ||
      entry.code.includes("import.meta.main") || entry.code.includes("\0")) {
    throw new Error("Se esperaba un único programa de Bun para DJ SF.");
  }
  return entry.code;
}
