import { Readable } from "node:stream";
import { createAudioPlayer, generateDependencyReport, NoSubscriberBehavior } from "@discordjs/voice";
import { playTrack } from "./player";
import { openTrack, RequestError, transcode, type Track } from "./youtube";

function version(command: string) {
  const result = Bun.spawnSync([command, "--version"], { env: { PATH: process.env.PATH } });
  if (result.exitCode !== 0) throw new Error(`Falta ${command}.`);
  return result.stdout.toString().split("\n")[0]?.trim();
}

async function play(track: Track, signal: AbortSignal) {
  // El mismo reloj de 20 ms y demultiplexor que en voz, sin enviar nada a Discord.
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play, maxMissedFrames: 150 } });
  const elapsed = await playTrack(player, track, signal, () => {
    console.log(`Reproduciendo ${JSON.stringify(track.title)} (${track.format}/Opus)`);
  });
  console.log(`Audio procesado: ${elapsed} ms, ${elapsed / 20} paquetes Opus.`);
}

async function checkTranscoder(signal: AbortSignal) {
  const tone = Bun.spawn([
    "ffmpeg", "-nostdin", "-loglevel", "error", "-f", "lavfi", "-i",
    "sine=frequency=440:duration=0.5", "-f", "wav", "pipe:1",
  ], { signal, stdout: "pipe", stderr: "ignore", env: { PATH: process.env.PATH } });
  const encoder = transcode(tone.stdout, signal);
  await play({
    id: "test", title: "Tono local de 440 Hz", duration: 0.5, format: "ogg",
    stream: Readable.from(encoder.stdout),
  }, signal);
  if (await tone.exited || await encoder.exited) throw new Error("Falló FFmpeg.");
}

const controller = new AbortController();
process.once("SIGTERM", () => controller.abort());
process.once("SIGINT", () => controller.abort());

try {
  console.log(`Bun ${Bun.version} · yt-dlp ${version("yt-dlp")} · ${version("deno")}`);
  const report = generateDependencyReport();
  if (!Bun.version.startsWith("1.5.") || !report.includes("aes-256-gcm: yes") ||
    !report.includes("libopus: yes") || !/@snazzah\/davey: \d/.test(report)) {
    throw new Error("Dependencias de voz incompletas.");
  }
  console.log("DAVE, AES-GCM y FFmpeg con libopus disponibles.");
  await checkTranscoder(controller.signal);
  const query = Bun.argv.slice(2).join(" ");
  if (query) await play(await openTrack(query, controller.signal), controller.signal);
  console.log("Diagnóstico correcto. No se ha abierto una sesión en Discord.");
} catch (error) {
  console.error(error instanceof RequestError ? error.message :
    "Falló el diagnóstico. Comprueba la imagen, la red y la disponibilidad del vídeo.");
  process.exitCode = 1;
} finally {
  controller.abort();
}
