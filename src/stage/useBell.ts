import { useEffect, useState } from "react";
import { Program, remaining } from "./model";

export function useBell(
  enabled: boolean,
  p: Program | undefined,
  offset: { current: number },
) {
  const [muted, mute] = useState(
    () => sessionStorage.getItem("stageMuted") === "yes",
  );
  const [audio, ready] = useState<{
    ctx: AudioContext;
    buffer: AudioBuffer;
  } | null>(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    if (!enabled || !window.AudioContext) return;
    const ctx = new AudioContext();
    const resume = () => {
      if (ctx.state !== "running") void ctx.resume().catch(() => {});
    };
    const status = () => setRunning(ctx.state === "running");
    ctx.onstatechange = status;
    status();
    window.addEventListener("click", resume, true);
    window.addEventListener("keydown", resume, true);
    const abort = new AbortController();
    fetch("/audio/bell.mp3", { signal: abort.signal })
      .then((r) => r.arrayBuffer())
      .then((b) => ctx.decodeAudioData(b))
      .then((buffer) => {
        if (!abort.signal.aborted) ready({ ctx, buffer });
      })
      .catch(() => {});
    return () => {
      abort.abort();
      window.removeEventListener("click", resume, true);
      window.removeEventListener("keydown", resume, true);
      ctx.onstatechange = null;
      void ctx.close();
    };
  }, [enabled]);
  // Schedule against the audio clock. Polling the same run must never retrigger a strike.
  useEffect(() => {
    if (!enabled || !audio || !running || muted || !p?.since) return;
    const { ctx, buffer } = audio;
    const left = remaining(p, Date.now() + offset.current);
    const sources: AudioBufferSourceNode[] = [];
    for (const threshold of [60000, 0]) {
      if (left <= threshold) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(ctx.currentTime + (left - threshold) / 1000);
      sources.push(source);
    }
    return () =>
      sources.forEach((s) => {
        if (!s.context || s.context.state === "closed") return;
        s.stop();
      });
  }, [
    enabled,
    audio,
    running,
    muted,
    p?.id,
    p?.opened,
    p?.current,
    p?.since,
    p?.minutes,
    p?.used,
    offset,
  ]);
  const label = muted
    ? "Unmute timer bells"
    : !running || !audio
      ? "Enable timer bells"
      : "Mute timer bells";
  return {
    label,
    active: !muted && running && !!audio,
    toggle: () => {
      if (audio && audio.ctx.state !== "running") void audio.ctx.resume();
      const off = !muted && running && !!audio;
      sessionStorage.setItem("stageMuted", off ? "yes" : "no");
      mute(off);
    },
  };
}
