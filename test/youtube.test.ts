import { describe, expect, test } from "bun:test";
import { downloadArgs, MAX_SECONDS, openTrack, QUERY_LIMIT, RequestError, youtubeTarget } from "../src/youtube";

const id = "BaW_jenozKc";
const watch = `https://www.youtube.com/watch?v=${id}`;

describe("MUS-001 · YouTube", () => {
  test("busca exactamente un resultado incluso si el texto parece una opción", () => {
    const query = "--exec echo $(not-a-shell) & música";
    const args = downloadArgs(`  ${query}  `);
    expect(args.slice(-2)).toEqual(["--", `ytsearch1:${query}`]);
    expect(args).toContain("--ignore-config");
    expect(args).toContain("--no-playlist");
    expect(args).toContain("--no-cache-dir");
    expect(args).toContain(`!is_live & duration <= ${MAX_SECONDS}`);
    expect(args[args.indexOf("--output") + 1]).toBe("-");
    expect(youtubeTarget("x".repeat(QUERY_LIMIT))).toBe(`ytsearch1:${"x".repeat(QUERY_LIMIT)}`);
  });

  test("conserva solo el vídeo, también en enlaces compartidos por Discord", () => {
    for (const link of [
      watch, `<${watch}&list=PLotra&index=2>`, `youtu.be/${id}?si=foo`,
      `https://music.youtube.com/watch?v=${id}&t=2`, `http://m.youtube.com/watch?v=${id}`,
      `https://www.youtube.com/shorts/${id}`, `https://youtube.com/embed/${id}/`,
    ]) expect(youtubeTarget(link)).toBe(watch);
  });

  test("rechaza opciones de extractor, protocolos, otros hosts y entradas inválidas", () => {
    for (const input of [
      "  ", "\n", "ab\u0000cd", "x".repeat(QUERY_LIMIT + 1), "abc\ncde", "ytsearch10:varias",
      "https://otro.example/track", "file:///etc/passwd", "//localhost/a", "javascript:alert(1)",
      `https://usuario@youtu.be/${id}`, `https://youtu.be:8080/${id}`, `https://youtu.be.evil.test/${id}`,
      "youtube.com/playlist?list=lista", "youtu.be/corto", `https://youtu.be/${id}/otra`,
      "https://www.youtube.com/watch?v=abcdefghij%21",
    ]) expect(() => downloadArgs(input)).toThrow(RequestError);
  });

  test("respeta la cancelación antes de invocar yt-dlp", async () => {
    const reason = new Error("cancelado");
    await expect(openTrack("música", AbortSignal.abort(reason))).rejects.toBe(reason);
    await expect(openTrack("file:///tmp/track", new AbortController().signal)).rejects.toBeInstanceOf(RequestError);
  });
});
