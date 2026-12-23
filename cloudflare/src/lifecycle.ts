export const IDLE_MS = 10 * 60_000;

export interface Settings {
  BUILD: { id: string };
  BOT_ENABLED: string;
  DISCORD_TOKEN?: string;
  DISCORD_GUILD_ID?: string;
}

type Instance = Pick<Container, "running" | "images" | "inspect" | "start" | "monitor" |
  "signal" | "destroy" | "setInactivityTimeout">;

async function stop(instance: Instance) {
  if (!instance.running) return;
  const exited = instance.monitor().catch(() => {});
  instance.signal(15);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([exited, new Promise((resolve) => { timer = setTimeout(resolve, 8_000); })]);
  } finally {
    clearTimeout(timer);
  }
  if (instance.running) await instance.destroy();
}

// El ID de versión cambia al publicar o rotar secretos. Nunca guardar valores de secretos en etiquetas.
export async function reconcile(instance: Instance, env: Settings, program: string) {
  const token = env.DISCORD_TOKEN?.trim();
  const guildId = env.DISCORD_GUILD_ID?.trim();
  const image = instance.images.bot;
  if (env.BOT_ENABLED !== "1" || !image || !token) {
    await stop(instance);
    return "paused";
  }
  if (instance.running) {
    const current = await instance.inspect();
    if (current?.labels.build !== env.BUILD.id) await stop(instance);
  }
  const starting = !instance.running;
  if (starting) {
    instance.start({
      image,
      entrypoint: ["/usr/local/bin/bun", "--no-env-file", "-e", program],
      instance: "basic",
      enableInternet: true,
      labels: { build: env.BUILD.id },
      env: { DISCORD_TOKEN: token, ...(guildId ? { DISCORD_GUILD_ID: guildId } : {}) },
    });
  }
  await instance.setInactivityTimeout(IDLE_MS);
  return starting ? "starting" : "running";
}
