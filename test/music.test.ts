import { describe, expect, test } from "bun:test";
import { Readable } from "node:stream";
import { createAudioPlayer, NoSubscriberBehavior } from "@discordjs/voice";
import { Music, QUEUE_LIMIT, type Room } from "../src/music";
import type { Track } from "../src/youtube";

function voice(id: string, ready: Promise<void> = Promise.resolve()) {
  const player = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Play } });
  let closed = 0;
  let lost = () => {};
  const room: Room = {
    id, canPlay: true,
    connect(onDisconnect) {
      lost = onDisconnect;
      return { player, ready, close() { closed++; } };
    },
  };
  return { room, player, get closed() { return closed; }, disconnect: () => lost() };
}

function tone() {
  const result = Bun.spawnSync(["ffmpeg", "-nostdin", "-v", "error", "-f", "lavfi", "-i",
    "sine=frequency=440:duration=1.2", "-ar", "48000", "-ac", "2", "-c:a", "libopus",
    "-frame_duration", "20", "-f", "opus", "pipe:1"], { env: { PATH: process.env.PATH }, windowsHide: true });
  expect(result.exitCode).toBe(0);
  return result.stdout;
}

async function until(check: () => boolean) {
  const deadline = Date.now() + 3000;
  while (!check()) {
    if (Date.now() >= deadline) throw new Error("No cambió el estado del reproductor.");
    await Bun.sleep(10);
  }
}

describe("MUS-002 y MUS-008 · sesiones de voz", () => {
  test("dos servidores con audio Opus simultáneo, colas y controles independientes", async () => {
    const a = voice("canal A"), b = voice("canal B");
    const bytes = tone();
    const music = new Music(async (query) => ({
      title: query, id: "BaW_jenozKc", duration: 1.2, format: "ogg", stream: Readable.from([bytes]),
    }));
    const events: string[] = [];
    const command = (id: "A" | "B", action: string, text = "") =>
      music.execute(id, (id === "A" ? a : b).room, action, text, (reply) => events.push(id + " " + reply));
    try {
      command("A", "play", "jazz");
      command("B", "play", "rock");
      expect(command("A", "play", "blues")).toContain("puesto 2");
      await until(() => events.filter((e) => e.includes("Reproduciendo")).length === 2);
      expect(command("A", "queue")).toContain("blues");
      expect(command("A", "queue")).not.toContain("rock");
      expect(command("B", "queue")).toContain("rock");
      expect(command("B", "queue")).not.toContain("blues");
      expect(command("A", "pause")).toContain("sf-resume");
      expect(command("B", "queue")).toContain("Sonando");
      expect(command("A", "resume")).toContain("reanudada");
      expect(command("A", "skip")).toContain("saltada");
      await until(() => events.some((e) => e.includes("Reproduciendo") && e.includes("blues")));
      expect(command("A", "stop")).toContain("vaciada");
      expect(music.channel("A")).toBeUndefined();
      expect(a.closed).toBe(1);
      expect(b.closed).toBe(0);
      expect(command("B", "queue")).toContain("rock");
      await until(() => b.closed === 1);
      expect(music.channel("B")).toBeUndefined();
      expect(events.filter((e) => e.includes("Reproduciendo"))).toHaveLength(3);
    } finally { music.shutdown(); }
  });

  test("otro canal, permisos ausentes y la cola llena no alteran la reproducción", async () => {
    const v = voice("voz"), other = voice("otra");
    const gate = Promise.withResolvers<void>();
    const music = new Music(async (_query, signal) => {
      await gate.promise;
      signal.throwIfAborted();
      throw new Error("fin");
    });
    const request = (room: Room | null, action = "play") =>
      music.execute("guild", room, action, "prueba", () => {});
    try {
      expect(request(null)).toContain("Únete");
      expect(request({ ...v.room, canPlay: false })).toContain("hablar");
      expect(music.channel("guild")).toBeUndefined();
      expect(request(v.room)).toContain("Buscando");
      expect(request(other.room, "stop")).toContain("mismo canal");
      for (let i = 2; i <= QUEUE_LIMIT; i++) expect(request(v.room)).toContain(`puesto ${i}`);
      expect(request(v.room)).toContain("llena");
      expect(request(v.room, "queue")).toContain("más.");
      v.disconnect();
      v.disconnect();
      expect(v.closed).toBe(1);
      expect(other.closed).toBe(0);
      expect(music.channel("guild")).toBeUndefined();
    } finally { music.shutdown(); gate.resolve(); }
  });

  test("avanza una sola vez tras un fallo y cancela una descarga pendiente al salir", async () => {
    const v = voice("escuchar");
    const started: string[] = [], messages: string[] = [];
    let aborted = 0;
    const music = new Music(async (query, signal) => {
      started.push(query);
      if (query === "error") throw new Error("fallo simulado");
      return new Promise<Track>((_, reject) => signal.addEventListener("abort", () => {
        aborted++; reject(signal.reason);
      }, { once: true }));
    });
    try {
      for (const q of ["error", "segunda", "tercera"]) {
        music.execute("prueba", v.room, "play", q, (r) => messages.push(r));
      }
      await until(() => started.length === 2);
      expect(started).toEqual(["error", "segunda"]);
      expect(messages[0]).toContain("No pude reproducir");
      music.leave("prueba");
      await Bun.sleep(5);
      expect(aborted).toBe(1);
      expect(started).toHaveLength(2);
      expect(v.closed).toBe(1);
    } finally { music.shutdown(); }
  });

  test("un error al entrar cierra la sesión antes de buscar en YouTube", async () => {
    const v = voice("voz", Promise.reject(new Error("prueba")));
    const messages: string[] = [];
    const music = new Music(async () => { throw new Error("no debería descargar"); });
    music.execute("guild", v.room, "play", "tema", (text) => messages.push(text));
    await until(() => v.closed === 1);
    expect(messages[0]).toContain("No pude conectar");
    expect(music.channel("guild")).toBeUndefined();
  });
});
