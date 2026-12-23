import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

export const QUERY_LIMIT = 300;
export const MAX_SECONDS = 30 * 60;
const VIDEO_ID = /^[\w-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"]);
const BAD_LINK = "Usa el nombre de una canción o un enlace a un vídeo de YouTube.";

export class RequestError extends Error {}

export function youtubeTarget(input: string): string {
  const query = input.trim().replace(/^<([^<>]+)>$/, "$1");
  if (!query || query.length > QUERY_LIMIT || /[\u0000-\u001F\u007F]/.test(query)) {
    throw new RequestError(`Escribe un nombre o enlace de hasta ${QUERY_LIMIT} caracteres.`);
  }

  // Siempre se construye el destino. La entrada nunca pasa como opción o extractor libre.
  const bareLink = /^(?:[\w-]+\.)*[\w-]+\.[a-z]{2,}(?:[/?#]|$)/i.test(query);
  if (!bareLink && !/^(?:[a-z][\w+.-]*:|[/\\])/i.test(query)) {
    return `ytsearch1:${query}`;
  }

  const url = URL.parse(bareLink ? `https://${query}` : query);
  if (!url || !["https:", "http:"].includes(url.protocol) || !HOSTS.has(url.hostname) ||
    url.username || url.password || url.port) {
    throw new RequestError(BAD_LINK);
  }

  const id = url.hostname === "youtu.be"
    ? url.pathname.match(/^\/([\w-]+)\/?$/)?.[1]
    : url.pathname === "/watch" ? url.searchParams.get("v")
    : url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)\/?$/)?.[1];
  if (!id || !VIDEO_ID.test(id)) throw new RequestError(BAD_LINK);
  return `https://www.youtube.com/watch?v=${id}`;
}

export function downloadArgs(query: string) {
  return [
    "yt-dlp", "--ignore-config", "--no-playlist", "--no-cache-dir", "--no-warnings",
    "--quiet", "--no-progress", "--no-simulate", "--js-runtimes", "deno",
    "--socket-timeout", "10", "--retries", "1", "--extractor-retries", "1",
    "--match-filters", `!is_live & duration <= ${MAX_SECONDS}`,
    "--format", "bestaudio[ext=webm][acodec=opus][protocol=https]/bestaudio[protocol=https]",
    "--print", "before_dl:%(.{id,title,duration,acodec,ext})j",
    "--output", "-", "--", youtubeTarget(query),
  ];
}

function childEnv() {
  const env: Record<string, string> = {
    PYTHONUTF8: "1", PYTHONDONTWRITEBYTECODE: "1", PYTHONUNBUFFERED: "1", DENO_NO_UPDATE_CHECK: "1",
  };
  for (const key of ["PATH", "SystemRoot", "TEMP", "TMP", "TMPDIR", "DENO_DIR", "HOME"]) {
    const value = process.env[key];
    if (value) env[key] = value;
  }
  return env;
}

type Metadata = {
  id: string;
  title: string;
  duration: number;
  acodec: string;
  ext: string;
};

function readMetadata(stderr: Readable): Promise<Metadata> {
  // Con -o - yt-dlp reserva stdout para el audio y escribe --print en stderr.
  const lines = createInterface({ input: stderr });
  return new Promise((resolve, reject) => {
    lines.on("line", (line) => {
      if (!line.startsWith("{")) return;
      try {
        const item: Metadata = JSON.parse(line);
        if (typeof item.id === "string" && VIDEO_ID.test(item.id) &&
          typeof item.title === "string" && Number.isFinite(item.duration) &&
          item.duration > 0 && item.duration <= MAX_SECONDS) {
          resolve(item);
        }
      } catch {
        // No propagar mensajes externos que puedan contener direcciones firmadas.
      }
    });
    lines.once("error", reject);
    lines.once("close", () => reject(new Error("No se encontró audio disponible en YouTube.")));
  });
}

export function transcode(input: ReadableStream<Uint8Array>, signal: AbortSignal) {
  return Bun.spawn([
    "ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-protocol_whitelist", "pipe",
    "-i", "pipe:0", "-map", "0:a:0", "-vn", "-ar", "48000", "-ac", "2", "-c:a", "libopus",
    "-b:a", "96k", "-frame_duration", "20", "-f", "opus", "-page_duration", "20000", "pipe:1",
  ], { stdin: input, stdout: "pipe", stderr: "ignore", signal, env: childEnv(), windowsHide: true });
}

export interface Track {
  id: string;
  title: string;
  duration: number;
  format: "webm" | "ogg";
  stream: Readable;
}

export async function openTrack(query: string, signal: AbortSignal): Promise<Track> {
  signal.throwIfAborted();
  const stop = new AbortController();
  const lifetime = AbortSignal.any([signal, stop.signal]);
  const download = Bun.spawn(downloadArgs(query), {
    stdin: "ignore", stdout: "pipe", stderr: "pipe", env: childEnv(), signal: lifetime, windowsHide: true,
  });
  const timeout = setTimeout(() => stop.abort(), 30_000);
  try {
    const info = await readMetadata(Readable.from(download.stderr));
    lifetime.throwIfAborted();
    const direct = info.ext === "webm" && info.acodec === "opus";
    const encoder = direct ? undefined : transcode(download.stdout, lifetime);
    const output = encoder ?? download;
    async function* chunks() {
      try {
        for await (const part of output.stdout) yield Buffer.from(part.buffer, part.byteOffset, part.byteLength);
        if ((await output.exited) !== 0 || (await download.exited) !== 0) {
          throw new Error("Se interrumpió la descarga de audio.");
        }
      } finally {
        stop.abort();
      }
    }
    const stream = Readable.from(chunks(), { objectMode: false });
    stream.once("close", () => stop.abort());
    return { id: info.id, title: info.title, duration: info.duration, format: direct ? "webm" : "ogg", stream };
  } catch (error) {
    stop.abort();
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

if (import.meta.main) {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  try {
    const track = await openTrack(Bun.argv.slice(2).join(" "), controller.signal);
    console.error(JSON.stringify({ title: track.title, duration: track.duration, format: track.format }));
    await pipeline(track.stream, process.stdout);
  } catch (error) {
    console.error(error instanceof RequestError ? error.message : "No se pudo descargar el audio de YouTube.");
    process.exitCode = 1;
  } finally {
    controller.abort();
  }
}
