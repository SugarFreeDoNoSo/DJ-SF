import { once } from "node:events";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client, Events, GatewayIntentBits } from "discord.js";
import { handleCommand, handleVoiceChange, registerCommands, updateName } from "./discord";
import { Music } from "./music";

const marker = join(tmpdir(), "discord-ready");

async function start(token: string, previousGuildId?: string) {
  const music = new Music();
  const client = new Client({
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
    allowedMentions: { parse: [] },
  });
  let stopping = false;
  let registered = false;
  function updateStatus() {
    if (registered && !stopping && client.isReady()) writeFileSync(marker, "ready\n");
    else rmSync(marker, { force: true });
  }
  async function shutdown() {
    if (stopping) return;
    stopping = true;
    updateStatus();
    music.shutdown();
    await client.destroy();
  }

  updateStatus();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  client.on(Events.Error, () => console.error("Error en la conexión con Discord."));
  client.on(Events.ShardDisconnect, () => {
    rmSync(marker, { force: true });
    music.shutdown();
  });
  client.on(Events.ShardResume, updateStatus);
  client.on(Events.ClientReady, updateStatus);
  client.on(Events.GuildDelete, (guild) => music.leave(guild.id));
  client.on(Events.VoiceStateUpdate, (before, after) => handleVoiceChange(before, after, music));
  client.on(Events.InteractionCreate, (interaction) => {
    if (!interaction.isChatInputCommand() || stopping) return;
    handleCommand(interaction, music).catch(() => console.warn("No se pudo responder al comando."));
  });

  let stage = "login";
  try {
    await client.login(token);
    stage = "gateway";
    if (!client.isReady()) await once(client, Events.ClientReady, { signal: AbortSignal.timeout(30_000) });
    if (stopping) return;
    if (!client.isReady()) throw new Error("Discord no está listo.");
    stage = "commands";
    const { changed, retired, verified } = await registerCommands(client, previousGuildId);
    stage = "profile";
    const renamed = await updateName(client, previousGuildId);
    if (stopping) return;
    registered = true;
    updateStatus();
    const original = !!previousGuildId && client.guilds.cache.has(previousGuildId);
    console.log(`DJ_SF ready app=${client.application.id} global=${verified} changed=${changed} retired=${retired} name=${renamed} original=${original} servers=${client.guilds.cache.size}`);
  } catch (error) {
    if (stopping) return;
    // Los errores completos de Discord pueden contener encabezados o URL de interacciones.
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    const safe = typeof code === "number" || (typeof code === "string" && /^(?:TokenInvalid|DisallowedIntents|ECONNRESET|ENOTFOUND|ETIMEDOUT|EAI_AGAIN)$/.test(code));
    console.error(`DJ_SF failed stage=${stage} code=${safe ? code : "unknown"}`);
    process.exitCode = 1;
    await shutdown();
  }
}

const token = process.env.DISCORD_TOKEN?.trim();
const guildId = process.env.DISCORD_GUILD_ID?.trim();
if (!token) {
  console.error("Falta DISCORD_TOKEN. Configúralo en .env antes de iniciar el bot.");
  process.exitCode = 1;
} else {
  await start(token, guildId && /^\d{17,20}$/.test(guildId) ? guildId : undefined);
}
