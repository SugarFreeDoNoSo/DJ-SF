import {
  createAudioPlayer,
  entersState,
  joinVoiceChannel,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
} from "@discordjs/voice";
import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  ApplicationIntegrationType,
  ChannelType,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  ApplicationCommand,
  type ChatInputApplicationCommandData,
  type ChatInputCommandInteraction,
  type Client,
  type VoiceChannel,
  type VoiceState,
} from "discord.js";
import type { Music, Room, VoiceOutput } from "./music";
import { QUERY_LIMIT } from "./youtube";

export const BOT_NAME = "DJ SF";
const PREFIX = "sf-";
const original: ChatInputApplicationCommandData[] = [
  {
    name: "play",
    description: "Busca música en YouTube o añade un vídeo a la cola.",
    options: [{
      name: "busqueda", description: "Canción y artista o enlace de YouTube.",
      type: ApplicationCommandOptionType.String, required: true, minLength: 1, maxLength: QUERY_LIMIT,
    }],
  },
  { name: "queue", description: "Muestra la pista actual y las siguientes." },
  { name: "pause", description: "Pausa la pista durante un máximo de cinco minutos." },
  { name: "resume", description: "Reanuda la pista en pausa." },
  { name: "skip", description: "Salta a la siguiente canción." },
  { name: "stop", description: "Vacía la cola y desconecta al bot de voz." },
];

export const commands = original.map((definition) => ({
  ...definition, name: PREFIX + definition.name,
  integrationTypes: [ApplicationIntegrationType.GuildInstall],
  contexts: [InteractionContextType.Guild],
}));

export async function updateName(client: Client<true>, guildId?: string) {
  if (client.user.username !== BOT_NAME) {
    await client.user.setUsername(BOT_NAME).catch(() => {
      console.warn("Discord no permitió cambiar el nombre de usuario. Comprueba Bot → Username en el portal.");
    });
  }
  const me = guildId ? client.guilds.cache.get(guildId)?.members.me : undefined;
  if (me && me.displayName !== BOT_NAME && me.permissions.has(PermissionFlagsBits.ChangeNickname)) {
    await me.setNickname(BOT_NAME).catch(() => console.warn("No se pudo actualizar el apodo de DJ SF."));
  }
  return client.user.username === BOT_NAME && (!me?.nickname || me.nickname === BOT_NAME);
}

function matches(item: ApplicationCommand, command: (typeof commands)[number]) {
  if (item.type !== ApplicationCommandType.ChatInput || item.description !== command.description) return false;
  // Discord puede devolver valores predeterminados que no estaban en el registro original.
  const options = item.options.map((option) => {
    if (option.type !== ApplicationCommandOptionType.String || option.autocomplete) return option;
    return { ...option, autocomplete: undefined, choices: option.choices?.length ? option.choices : undefined };
  });
  return ApplicationCommand.optionsEqual(options, command.options ?? []);
}

function serverOnly(command: ApplicationCommand) {
  return command.contexts?.length === 1 && command.contexts[0] === InteractionContextType.Guild &&
    command.integrationTypes?.length === 1 && command.integrationTypes[0] === ApplicationIntegrationType.GuildInstall;
}

export async function registerCommands(client: Client<true>, previousGuildId?: string) {
  const manager = client.application.commands;
  const existing = await manager.fetch({ cache: false });
  let changed = 0;
  for (const command of commands) {
    const current = existing.find((item) =>
      item.type === ApplicationCommandType.ChatInput && item.name === command.name);
    if (!current) {
      await manager.create(command);
      changed++;
    } else if (!matches(current, command) || !serverOnly(current)) {
      await manager.edit(current.id, command);
      changed++;
    }
  }

  // La segunda lectura confirma el registro global antes de quitar una copia de pruebas.
  const verified = changed ? await manager.fetch({ cache: false }) : existing;
  const complete = commands.every((command) => verified.some((item) =>
    item.name === command.name && serverOnly(item) && matches(item, command)));
  if (!complete) throw new Error("Discord aún no confirmó los seis comandos globales.");

  let retired = 0;
  if (previousGuildId && client.guilds.cache.has(previousGuildId)) {
    try {
      const local = await manager.fetch({ guildId: previousGuildId, cache: false });
      for (const item of local.values()) {
        const owned = commands.some((command) =>
          (command.name === item.name || command.name.slice(PREFIX.length) === item.name) &&
          matches(item, command));
        if (owned) {
          await manager.delete(item.id, previousGuildId);
          retired++;
        }
      }
    } catch {
      console.warn("DJ_SF migration=pending");
    }
  }
  return { changed, retired, verified: commands.length };
}

function connect(channel: VoiceChannel, onDisconnect: () => void): VoiceOutput {
  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
    selfDeaf: true,
    selfMute: false,
    daveEncryption: true,
  });
  const player = createAudioPlayer({
    behaviors: { noSubscriber: NoSubscriberBehavior.Pause, maxMissedFrames: 150 },
  });
  const closed = new AbortController();
  connection.subscribe(player);
  connection.on("error", onDisconnect);
  connection.once(VoiceConnectionStatus.Disconnected, onDisconnect);
  connection.once(VoiceConnectionStatus.Destroyed, onDisconnect);
  const signal = AbortSignal.any([closed.signal, AbortSignal.timeout(20_000)]);
  return {
    player,
    ready: entersState(connection, VoiceConnectionStatus.Ready, signal).then(() => undefined),
    close() {
      closed.abort();
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
    },
  };
}

function roomFor(interaction: ChatInputCommandInteraction<"cached">): Room | null {
  const channel = interaction.member.voice.channel;
  if (channel?.type !== ChannelType.GuildVoice) return null;
  const permissions = channel.permissionsFor(interaction.client.user);
  const alreadyInside = interaction.guild.members.me?.voice.channelId === channel.id;
  return {
    id: channel.id,
    canPlay: channel.viewable && channel.speakable && !!permissions?.has(PermissionFlagsBits.Connect) &&
      (alreadyInside || channel.joinable),
    connect: (disconnected) => connect(channel, disconnected),
  };
}

export async function handleCommand(
  interaction: ChatInputCommandInteraction,
  music: Music,
) {
  const guildId = interaction.guildId;
  if (!guildId || !commands.some((command) => command.name === interaction.commandName)) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  if (!interaction.inCachedGuild()) {
    await interaction.editReply("No tengo los datos del servidor. Vuelve a intentarlo.");
    return;
  }

  // Serializar las ediciones impide que «Buscando» reemplace la confirmación de reproducción.
  let sent = Promise.resolve();
  const notify = (content: string) => {
    sent = sent.then(async () => {
      if (Date.now() - interaction.createdTimestamp < 14 * 60_000) {
        await interaction.editReply({ content, allowedMentions: { parse: [] } });
      }
    }).catch(() => console.warn("No se pudo actualizar la respuesta de Discord."));
  };
  try {
    const result = music.execute(
      guildId, roomFor(interaction), interaction.commandName.slice(PREFIX.length),
      interaction.options.getString("busqueda") ?? "", notify,
    );
    notify(result);
  } catch {
    notify("No pude abrir el canal de voz. Comprueba los permisos e inténtalo de nuevo.");
  }
  await sent;
}

export function handleVoiceChange(before: VoiceState, after: VoiceState, music: Music) {
  const channelId = music.channel(after.guild.id);
  if (!channelId || before.channelId !== channelId || after.channelId === channelId) return;
  const botId = after.client.user.id;
  if (after.id === botId || !after.guild.voiceStates.cache.some(
    (state) => state.channelId === channelId && state.id !== botId && !state.member?.user.bot,
  )) {
    music.leave(after.guild.id);
  }
}
