import {
  AudioPlayerStatus,
  createAudioResource,
  StreamType,
  type AudioPlayer,
} from "@discordjs/voice";
import type { Track } from "./youtube";

export async function playTrack(
  player: AudioPlayer,
  track: Track,
  signal: AbortSignal,
  onPlaying: () => void,
): Promise<number> {
  signal.throwIfAborted();
  const resource = createAudioResource(track.stream, {
    inputType: track.format === "webm" ? StreamType.WebmOpus : StreamType.OggOpus,
  });
  const finished = Promise.withResolvers<number>();
  const timeout = setTimeout(() => finished.reject(new Error("No llegó el audio.")), 15_000);
  const start = () => {
    clearTimeout(timeout);
    onPlaying();
  };
  const abort = () => finished.reject(signal.reason);
  const end = () => {
    if (resource.playbackDuration === 0 || resource.playbackDuration + 2500 < track.duration * 1000) {
      finished.reject(new Error("El audio terminó antes de tiempo."));
    } else {
      finished.resolve(resource.playbackDuration);
    }
  };

  signal.addEventListener("abort", abort, { once: true });
  player.once(AudioPlayerStatus.Playing, start);
  player.once(AudioPlayerStatus.Idle, end);
  player.once("error", finished.reject);
  try {
    player.play(resource);
    return await finished.promise;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
    player.off(AudioPlayerStatus.Playing, start);
    player.off(AudioPlayerStatus.Idle, end);
    player.off("error", finished.reject);
    player.stop(true);
    track.stream.destroy();
  }
}
