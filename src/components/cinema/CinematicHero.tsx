import { OceanSound } from "./OceanSound";
import { SkyDetails } from "./SkyDetails";
import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  CalendarDays,
  Download,
  Images,
  MapPin,
  Pause,
  Play,
  Trophy,
  UserRound,
} from "lucide-react";
import { PUBLIC_RESOURCE_LINKS } from "./ShowcaseSections";
import "./festival.css";

interface CinematicHeroProps {
  paused: boolean;
  setPaused: (value: boolean) => void;
  onLoginClick: () => void;
}

export function CinematicHero({
  paused, setPaused,
  onLoginClick,
}: CinematicHeroProps) {
  const scene = useRef<HTMLElement>(null);
  const ocean = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    if (!scene.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) =>
      setVisible(entry.isIntersecting),
    );
    observer.observe(scene.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const video = ocean.current;
    if (!video) return;
    if (paused || !visible) video.pause();
    else video.play().catch((error) => {
      if (error.name !== "AbortError") setPaused(true);
    });
  }, [paused, visible, setPaused]);

  return (
    <section
      id="hero"
      ref={scene}
      className="festival"
      data-paused={paused}
      data-still={paused || !visible}
    >
      <div className="scenery" aria-hidden="true">
        <SkyDetails />
        <div className="beacon">
          <div className="ray" />
          <div className="lamp" />
        </div>
        <video
          ref={ocean}
          className="festival-ocean"
          muted
          loop
          playsInline
          preload="none"
          poster="/assets/cinema/ocean-still.webp"
          src="/assets/cinema/ocean-loop.mp4"
        />
        <div className="water-light" />
      </div>
      <header>
        <a className="wordmark" href="#hero">
          <img src="/assets/cinema/emblem-gold.webp" alt="" />
          NOOR SHOW <span>26</span>
        </a>
        <button onClick={onLoginClick}>
          <UserRound size={17} /> Sign In
        </button>
      </header>
      <div className="invitation">
        <p>✦　Noor Show 2026</p>
        <h1>
          Rekindle
          <br />
          <em>the Legacy</em>
        </h1>
        <div className="details">
          <CalendarDays />
          30 December 2026 <i /> <MapPin />
          Madannoor
        </div>
        <div className="actions">
          <a
            href={PUBLIC_RESOURCE_LINKS.schedule}
            target="_blank"
            rel="noopener noreferrer"
          >
            View Schedule <ArrowUpRight />
          </a>
          <a
            href={PUBLIC_RESOURCE_LINKS.results}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Trophy /> Results
          </a>
          <a href={PUBLIC_RESOURCE_LINKS.posters} target="_blank" rel="noopener noreferrer">
            Download Poster <Download />
          </a>
          <a href={PUBLIC_RESOURCE_LINKS.youtube} target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <rect x="0" y="4" width="24" height="16" rx="5" fill="#ff0033" />
              <path d="M10 8.5v7l6-3.5z" fill="white" />
            </svg>
            Watch Live
          </a>
          <a className="festival-gallery" href={PUBLIC_RESOURCE_LINKS.gallery} target="_blank" rel="noopener noreferrer">
            <Images aria-hidden="true" /> Gallery <ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </div>
      <OceanSound />
      <a className="discover" href="#about" aria-label="Scroll to About">
        <ArrowDown size={23} aria-hidden="true" />
      </a>
      <button
        className="motion"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? "Play animation" : "Pause animation"}
      >
        {paused ? <Play size={16} /> : <Pause size={16} />}
      </button>
    </section>
  );
}
