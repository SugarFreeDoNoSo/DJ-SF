import { DurableObject } from "cloudflare:workers";
import { IDLE_MS, reconcile, type Settings } from "./lifecycle";

// Vite sustituye esta constante durante la compilación. Ningún argumento proviene de Discord.
declare const __DJ_SF_PROGRAM__: string;

interface Env extends Settings {
  MUSIC: DurableObjectNamespace<MusicBot>;
}

export class MusicBot extends DurableObject<Env> {
  private pending?: Promise<string>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const container = ctx.container;
    if (container?.running) {
      void ctx.blockConcurrencyWhile(() => container.setInactivityTimeout(IDLE_MS));
    }
  }

  async sync(): Promise<string> {
    const container = this.ctx.container;
    if (!container) throw new Error("Falta la aplicación de Containers.");
    this.pending ??= reconcile(container, this.env, __DJ_SF_PROGRAM__).finally(() => { this.pending = undefined; });
    return this.pending;
  }
}

export default {
  async scheduled(_event, env) {
    const status = await env.MUSIC.getByName("discord-music").sync();
    if (status === "starting") console.log("Iniciando el bot de música.");
  },
} satisfies ExportedHandler<Env>;
