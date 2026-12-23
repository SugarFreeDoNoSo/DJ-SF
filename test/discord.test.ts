import { describe, expect, test } from "bun:test";
import {
  ApplicationCommandType,
  MessageFlags,
  type ChatInputApplicationCommandData,
  type ChatInputCommandInteraction,
  type Client,
} from "discord.js";
import { BOT_NAME, commands, handleCommand, registerCommands, updateName } from "../src/discord";
import type { Music } from "../src/music";

const guild = "123456789012345678";
const names = ["sf-play", "sf-queue", "sf-pause", "sf-resume", "sf-skip", "sf-stop"];

function setup() {
  const rows = commands.map((cmd, index) => ({
    ...cmd, type: ApplicationCommandType.ChatInput, name: cmd.name.slice(3), id: String(index),
    options: (cmd.options ?? []).map((option) => ({ ...option, autocomplete: false, choices: [] })),
  }));
  const calls: string[] = [];
  const globals: typeof rows = [];
  const manager = {
    async fetch(options: { guildId?: string; cache: boolean }) {
      expect(options.cache).toBe(false);
      if (options.guildId) {
        expect(options.guildId).toBe(guild);
        return [...rows];
      }
      return [...globals];
    },
    async edit(id: string, patch: Partial<ChatInputApplicationCommandData>, guildId?: string) {
      expect(guildId).toBeUndefined();
      calls.push(`edit ${id}`);
      Object.assign(globals.find((c) => c.id === id)!, patch);
    },
    async create(data: (typeof commands)[number], guildId?: string) {
      expect(guildId).toBeUndefined();
      calls.push(`create ${data.name}`);
      globals.push({
        ...data, type: ApplicationCommandType.ChatInput, id: `g${globals.length}`,
        options: (data.options ?? []).map((o) => ({ ...o, autocomplete: false, choices: [] })),
      });
    },
    async delete(id: string, guildId: string) {
      expect(guildId).toBe(guild);
      calls.push(`delete ${id}`);
      rows.splice(rows.findIndex((c) => c.id === id), 1);
    },
  };
  const user = {
    username: "Anterior",
    async setUsername(name: string) { calls.push(`user ${name}`); this.username = name; },
  };
  const me = {
    nickname: "Alias anterior", get displayName() { return this.nickname || user.username; },
    permissions: { has: () => true },
    async setNickname(name: string) { calls.push(`nick ${name}`); this.nickname = name; },
  };
  const client = {
    application: { commands: manager }, user,
    guilds: { cache: new Map([[guild, { members: { me } }]]) },
  } as unknown as Client<true>;
  return { rows, globals, client, calls, me, manager };
}

describe("MUS-007 y MUS-008 · DJ SF en todos los servidores", () => {
  test("publica seis comandos solo para servidores y retira las copias verificadas una vez", async () => {
    const { client, calls, rows, globals } = setup();
    rows[1]!.name = "sf-queue";
    rows.push({ ...rows[5]!, id: "7", name: "sf-stop" });
    const extra = { ...rows[1]!, name: "info", id: "42" };
    rows.push(extra);
    expect(await registerCommands(client, guild)).toEqual({ changed: 6, retired: 7, verified: 6 });
    expect(globals.map((c) => c.name)).toEqual(names);
    for (const command of globals) {
      expect(command.integrationTypes).toEqual([0]);
      expect(command.contexts).toEqual([0]);
    }
    expect(calls.slice(0, 6)).toEqual(names.map((n) => `create ${n}`));
    expect(rows).toEqual([extra]);
    expect(await registerCommands(client, guild)).toEqual({ changed: 0, retired: 0, verified: 6 });
    expect(calls).toHaveLength(13);
  });

  test("conserva las variantes con otra descripción, opciones o tipo", async () => {
    const { client, rows } = setup();
    rows[0]!.options = [];
    rows[1]!.description = "Consulta la cola de otra función.";
    Object.assign(rows[2]!, { type: ApplicationCommandType.User });
    await registerCommands(client, guild);
    expect(rows.map((row) => row.name)).toEqual(["play", "queue", "pause"]);
  });

  test("una instalación nueva no depende del ID inicial ni reescribe otros comandos globales", async () => {
    const { client, calls, rows, globals } = setup();
    const extra = { ...rows[2]!, name: "otro", id: "global" };
    globals.push(extra);
    await registerCommands(client);
    expect(globals[0]).toBe(extra);
    expect(rows).toHaveLength(6);
    globals[1]!.contexts = [];
    calls.length = 0;
    expect(await registerCommands(client, "otro")).toEqual({ changed: 1, verified: 6, retired: 0 });
    expect(calls).toEqual(["edit g1"]);
    expect(globals.map((g) => g.name)).toEqual(["otro", ...names]);
  });

  test("si Discord no confirma una de las altas, conserva todos los comandos originales", async () => {
    const { client, rows, manager, calls } = setup();
    const create = manager.create;
    manager.create = async (data) => { if (data.name !== "sf-pause") await create(data); };
    await expect(registerCommands(client, guild)).rejects.toThrow("seis comandos globales");
    expect(calls.some((c) => c.startsWith("delete "))).toBe(false);
    expect(rows).toHaveLength(6);
  });

  test("DJ SF se aplica una vez al usuario y al apodo previo", async () => {
    const { client, calls } = setup();
    expect(BOT_NAME).toBe("DJ SF");
    expect(await updateName(client, guild)).toBe(true);
    expect(await updateName(client, guild)).toBe(true);
    expect(calls).toEqual(["user DJ SF", "nick DJ SF"]);
  });

  test("si el apodo está protegido, lo deja intacto y señala que falta confirmar", async () => {
    const { client, calls, me } = setup();
    me.permissions.has = () => false;
    expect(await updateName(client, guild)).toBe(false);
    expect(calls).toEqual(["user DJ SF"]);
  });

  test("despacha los seis comandos en dos servidores e ignora mensajes directos y comandos sin prefijo", async () => {
    const seen: string[] = [];
    const music = {
      execute: (server: string, room: unknown, command: string, query: string) => {
        expect(room).toBeNull();
        seen.push(server + "/" + command);
        return query;
      },
    } as unknown as Music;
    const responses: unknown[] = [];
    function interaction(name: string, guildId: string | null = guild) {
      return {
        commandName: name, guildId, createdTimestamp: Date.now(), inCachedGuild: () => true,
        member: { voice: { channel: null } }, options: { getString: () => "pista" },
        async deferReply(data: unknown) { expect(data).toEqual({ flags: MessageFlags.Ephemeral }); },
        async editReply(data: unknown) { responses.push(data); },
      } as unknown as ChatInputCommandInteraction;
    }
    for (const name of names) {
      await handleCommand(interaction(name.slice(3)), music);
      await handleCommand(interaction(name, null), music);
      await handleCommand(interaction(name, "otro"), music);
      await handleCommand(interaction(name), music);
    }
    await handleCommand(interaction("sf-otro"), music);
    expect(seen).toEqual(names.flatMap((name) => ["otro/" + name.slice(3), guild + "/" + name.slice(3)]));
    expect(responses).toHaveLength(12);
    expect(responses[0]).toEqual({ content: "pista", allowedMentions: { parse: [] } });
  });
});
