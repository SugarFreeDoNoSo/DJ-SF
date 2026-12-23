import { AudioPlayerStatus, type AudioPlayer } from "@discordjs/voice";
import { escapeMarkdown } from "discord.js";
import { playTrack } from "./player";
import { openTrack, RequestError, youtubeTarget, type Track } from "./youtube";

export const QUEUE_LIMIT = 25;
const PAUSE_LIMIT_MS = 5 * 60_000;

export interface VoiceOutput {
  player: AudioPlayer;
  ready: Promise<void>;
  close(): void;
}

export interface Room {
  id: string;
  canPlay: boolean;
  connect(onDisconnect: () => void): VoiceOutput;
}

type Song = { query: string; notify: (text: string) => void };
type Current = Song & { controller: AbortController; track?: Track };

function label(text: string) {
  return escapeMarkdown(text.replace(/[\r\n]+/g, " ").replaceAll("@", "＠").slice(0, 80));
}

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function description(track: Track) {
  return `[${label(track.title)}](<https://youtu.be/${track.id}>) · ${time(track.duration)}`;
}

class Session {
  readonly pending: Song[] = [];
  current?: Current;
  closed = false;
  private pauseTimer?: ReturnType<typeof setTimeout>;

  constructor(
    readonly channelId: string,
    private output: VoiceOutput,
    private load: typeof openTrack,
    private onClose: () => void,
  ) {}

  enqueue(song: Song) {
    const position = this.pending.length + (this.current ? 1 : 0);
    if (position >= QUEUE_LIMIT) return `La cola está llena. El máximo es de ${QUEUE_LIMIT} pistas.`;
    this.pending.push(song);
    if (!this.current) void this.run();
    return position ? `En cola · puesto ${position + 1} · ${label(song.query)}` : "Buscando en YouTube…";
  }

  // Un único bucle consume la cola. Ni Idle ni error inician una segunda pista por su cuenta.
  private async run() {
    while (!this.closed && this.pending.length) {
      const song = this.pending.shift()!;
      const controller = new AbortController();
      const { signal } = controller;
      this.current = { ...song, controller };
      try {
        await this.output.ready;
      } catch {
        if (!this.closed) song.notify("No pude conectar con el canal de voz. Revisa los permisos y la red.");
        this.stop();
        return;
      }
      try {
        signal.throwIfAborted();
        const track = await this.load(song.query, signal);
        if (signal.aborted) {
          track.stream.destroy();
          continue;
        }
        this.current.track = track;
        await playTrack(this.output.player, track, signal, () => {
          song.notify(`Reproduciendo ${description(track)}`);
        });
      } catch {
        if (!signal.aborted) {
          song.notify("No pude reproducir esta pista. Prueba otro vídeo público de hasta 30 minutos, sin directo.");
        }
      } finally {
        controller.abort();
        clearTimeout(this.pauseTimer);
        this.current = undefined;
      }
    }
    this.stop();
  }

  queue() {
    const current = this.current;
    if (!current) return "La cola está vacía.";
    const state = this.output.player.state;
    const status = state.status === AudioPlayerStatus.Paused ? "En pausa" : "Sonando";
    const lines = [current.track && state.status !== AudioPlayerStatus.Buffering && state.status !== AudioPlayerStatus.Idle
      ? `**${status}** · ${description(current.track)} · transcurrido ${time(state.resource.playbackDuration / 1000)}`
      : `**Preparando** · ${label(current.query)}`];
    this.pending.slice(0, 8).forEach((song, index) => lines.push(`${index + 2}. ${label(song.query)}`));
    if (this.pending.length > 8) lines.push(`Y ${this.pending.length - 8} más.`);
    return lines.join("\n");
  }

  control(command: string) {
    switch (command) {
      case "queue":
        return this.queue();
      case "pause":
        if (!this.output.player.pause()) return "No hay ninguna canción sonando ahora.";
        this.pauseTimer = setTimeout(() => this.stop(), PAUSE_LIMIT_MS);
        return "En pausa. Usa /sf-resume en los próximos 5 minutos para continuar.";
      case "resume":
        if (!this.output.player.unpause()) return "La reproducción no está en pausa.";
        clearTimeout(this.pauseTimer);
        return "Reproducción reanudada.";
      case "skip":
        if (!this.current || this.current.controller.signal.aborted) return "No hay una pista que saltar.";
        this.current.controller.abort();
        return "Pista saltada.";
      case "stop":
        this.stop();
        return "Cola vaciada. Salí del canal de voz.";
      default:
        return "Comando desconocido.";
    }
  }

  stop() {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.pauseTimer);
    this.pending.length = 0;
    this.current?.controller.abort();
    this.onClose();
    this.output.player.stop(true);
    this.output.close();
  }
}

export class Music {
  private sessions = new Map<string, Session>();

  constructor(private load: typeof openTrack = openTrack) {}

  channel(guildId: string) {
    return this.sessions.get(guildId)?.channelId;
  }

  execute(guildId: string, room: Room | null, command: string, query: string, notify: Song["notify"]) {
    if (!room) return "Únete primero a un canal de voz normal.";
    let session = this.sessions.get(guildId);
    if (session && session.channelId !== room.id) {
      return "Entra al mismo canal de voz que el bot para controlar la música.";
    }
    if (command !== "play") return session?.control(command) ?? "La cola está vacía. Usa /sf-play para empezar.";
    if (!room.canPlay) return "Necesito poder ver el canal, conectarme y hablar. Comprueba también si está lleno.";
    try {
      youtubeTarget(query);
    } catch (error) {
      if (error instanceof RequestError) return error.message;
      throw error;
    }
    if (!session) {
      const output = room.connect(() => session?.stop());
      session = new Session(room.id, output, this.load, () => this.sessions.delete(guildId));
      this.sessions.set(guildId, session);
    }
    return session.enqueue({ query, notify });
  }

  leave(guildId: string) {
    this.sessions.get(guildId)?.stop();
  }

  shutdown() {
    for (const session of this.sessions.values()) session.stop();
  }
}
