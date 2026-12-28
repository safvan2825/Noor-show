import { Volume2, VolumeX } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function OceanSound() {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const player = ref.current!;
    let enabled = localStorage.getItem("noor-ocean") !== "off";
    function start() {
      if (enabled && player.paused && !document.hidden)
        void player.play().catch(() => {});
    }
    function visibility() {
      if (document.hidden) player.pause();
      else start();
    }
    function toggle() {
      enabled = player.paused;
      if (enabled) start();
      else player.pause();
      localStorage.setItem("noor-ocean", enabled ? "on" : "off");
    }
    const button = player.nextElementSibling!;
    function interact(e: Event) {
      if (!button.contains(e.target as Node)) start();
    }
    button.addEventListener("click", toggle);
    window.addEventListener("click", interact);
    window.addEventListener("keydown", interact);
    document.addEventListener("visibilitychange", visibility);
    start();
    return () => {
      button.removeEventListener("click", toggle);
      window.removeEventListener("click", interact);
      window.removeEventListener("keydown", interact);
      document.removeEventListener("visibilitychange", visibility);
      player.pause();
    };
  }, []);
  const label = playing ? "Mute ocean waves" : "Play ocean waves";
  return (
    <>
      <audio
        ref={ref}
        loop
        preload="none"
        src="/audio/shore.mp3"
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button
        className="motion"
        style={{ right: "auto", left: "6%" }}
        aria-label={label}
        title={label}
        aria-pressed={playing}
      >
        {playing ? <Volume2 size={18} /> : <VolumeX size={18} />}
      </button>
    </>
  );
}
