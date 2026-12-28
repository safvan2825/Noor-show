import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize, X } from "lucide-react";
import { Program, queue, remaining } from "./model";

export function delay(p: Program, t: number) {
  const late =
    p.opened && p.end && t > p.end ? t - p.end : (p.opened || t) - p.start;
  const m = Math.floor(late / 60000);
  return m
    ? m +
        " min " +
        (p.opened && p.end && t > p.end
          ? "behind schedule"
          : p.opened
            ? "late start"
            : "overdue")
    : "On time";
}

export function Performance({
  p,
  t,
  label,
  clock,
  offline,
}: {
  p: Program;
  t: number;
  label: string;
  clock: string;
  offline: boolean;
}) {
  const [full, show] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [awake, setAwake] = useState(false);
  const timed = !!p.current || p.mode === "whole";
  const left = remaining(p, t);
  const codes = queue(p)
    .slice(0, 3)
    .map((x) => x.code);
  useEffect(() => {
    let stopped = false,
      lock: WakeLockSentinel | undefined;
    async function acquire() {
      if (!navigator.wakeLock || document.hidden || (lock && !lock.released))
        return;
      try {
        const handle = await navigator.wakeLock.request("screen");
        if (stopped) {
          void handle.release();
          return;
        }
        lock = handle;
        setAwake(true);
        handle.addEventListener("release", () => {
          if (!stopped) setAwake(false);
        });
      } catch {
        if (!stopped) setAwake(false);
      }
    }
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release();
    };
  }, []);
  useEffect(() => {
    if (!timed || !p.since || !navigator.vibrate) return;
    const now = performance.now();
    const timers = [60000, 0]
      .filter((x) => left > x)
      .map((x) =>
        setTimeout(() => {
          if (performance.now() - now - (left - x) < 2500)
            navigator.vibrate(x ? 180 : 500);
        }, left - x),
      );
    return () => timers.forEach(clearTimeout);
  }, [p.current, p.since, p.used, p.minutes, timed]);
  const next = p.mode === "individual" && (
    <div className="next-codes">
      Up next{" "}
      {codes.length
        ? codes.map((code) => <b key={code}>{code}</b>)
        : " · None waiting"}
    </div>
  );
  return (
    <>
      <div className="performance-tools">
        {next}
        <span>{delay(p, t)}</span>
        <span>{awake ? "Screen awake" : "Check screen timeout"}</span>
        <button
          onClick={() => {
            const d = dialog.current!;
            d.showModal();
            show(true);
            if (document.fullscreenEnabled)
              void document.documentElement.requestFullscreen().catch(() => {});
          }}
        >
          <Maximize size={16} /> Full-screen timer
        </button>
      </div>
      {createPortal(
        <dialog
          className="performance-screen"
          ref={dialog}
          onClose={() => {
            show(false);
            if (document.fullscreenElement) void document.exitFullscreen();
          }}
        >
          {full && (
            <>
              <button
                aria-label="Exit timer"
                onClick={() => dialog.current?.close()}
              >
                <X /> Exit
              </button>
              <small>
                {label} {offline ? " · Offline" : ""}
              </small>
              <h2>{p.title}</h2>
              {p.current && (
                <div>
                  On stage <b>{p.current}</b>
                </div>
              )}
              {timed ? (
                <>
                  <strong
                    style={
                      left >= 3600000
                        ? { fontSize: "min(16vw,28vh)" }
                        : undefined
                    }
                    className={left <= 60000 ? "final-minute" : ""}
                  >
                    {clock.replace(/^00:/, "")}
                  </strong>
                  <span>
                    {!left ? "Time up" : p.since ? "Time remaining" : "Paused"}
                  </span>
                </>
              ) : (
                <h2>
                  {p.mode === "individual"
                    ? "Between performances"
                    : "In progress"}
                </h2>
              )}
              {next}
            </>
          )}
        </dialog>,
        document.body,
      )}
    </>
  );
}
