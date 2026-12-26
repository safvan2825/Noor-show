import { useState, useEffect, useRef } from "react";
import { towns, sites, photos, outline, themes, eras } from "./heritage";
import "./heritage.css";

const cities = Object.keys(towns) as (keyof typeof towns)[];
const languages = ["English", "ಕನ್ನಡ", "മലയാളം"];
export function HeritageIntro() {
  useEffect(() => {
    if (["#heritage", "#quest"].includes(location.hash))
      document.getElementById("heritage")?.scrollIntoView();
  }, []);
  return (
    <section id="heritage" aria-labelledby="heritage-title">
      <header>
        <span lang="ar">نور على نور</span>
        <h2 id="heritage-title">Muslim Karnataka</h2>
        <p>✦　A journey through heritage　✦</p>
      </header>
      <a className="hm-toggle" href="/heritage">
        Explore the Legacy <span aria-hidden="true">→</span>
      </a>
    </section>
  );
}

export function HeritageMap() {
  const [filter, setFilter] = useState("");
  const [index, choose] = useState(0);
  const [lang, translate] = useState(0);
  const panel = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    document.title = "Muslim Karnataka · Heritage Map | NOOR SHOW 26";
  }, []);
  const stops = sites.filter(
    (s) => !filter || themes[s[2]] === filter || eras[s[3]] === filter,
  );
  const site = stops[index];
  const [city, name, theme, era, id] = site;
  const [file, author, license] = photos[id] || [];
  const map =
    city === "Madannoor"
      ? "https://maps.app.goo.gl/cJPZCEWQm8Dvfs5QA"
      : "https://www.google.com/maps/search/?api=1&query=" +
        encodeURIComponent(name + " " + city + " Karnataka India");
  function visit(i: number) {
    choose(i);
    panel.current?.showModal();
    panel.current?.scrollTo(0, 0);
  }
  return (
    <main id="heritage" className="hm-page">
      <nav>
        <a href="/#heritage">← Back to NOOR SHOW 26</a>
        <span lang="ar">نور على نور</span>
      </nav>
      <div className="hm-layout">
        <div className="hm-heading">
          <p>✦　Heritage explorer</p>
          <h1>
            Muslim <em>Karnataka</em>
          </h1>
          <div>
            Choose a town on the map or a landmark from the list to read its
            story.
          </div>
        </div>
        <div className="hm-directory">
          <div className="hm-controls">
            <strong>
              {stops.length} {stops.length === 1 ? "landmark" : "landmarks"}
            </strong>
            <select
              aria-label="Filter by theme or period"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                choose(0);
              }}
            >
              <option value="">All landmarks · {sites.length}</option>
              {[themes, eras].map((list, i) => (
                <optgroup key={i} label={i ? "Period" : "Theme"}>
                  {list.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <div key={filter} className="hm-list">
            {stops.map(([town, title, , , photo], i) => (
              <button
                key={town + title}
                aria-haspopup="dialog"
                onClick={() => visit(i)}
              >
                <img
                  alt=""
                  src={
                    photo
                      ? "/heritage/" + photo + ".jpg"
                      : "/assets/cinema/deccan.svg"
                  }
                />
                <span>
                  {title}
                  <small>{town}</small>
                </span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
        </div>
        <div id="heritage-map" className="hm-atlas">
          <svg viewBox="0 0 560 700" aria-hidden="true">
            <defs>
              <linearGradient id="hm-land" x2=".8" y2="1">
                <stop stopColor="#22766d" />
                <stop offset="1" stopColor="#063d40" />
              </linearGradient>
              <pattern
                id="hm-tile"
                width="28"
                height="28"
                patternUnits="userSpaceOnUse"
              >
                <path
                  d="M14 0L28 14 14 28 0 14Z M4 4H24V24H4Z"
                  fill="none"
                  stroke="#ffeaa3"
                  opacity=".12"
                />
              </pattern>
            </defs>
            <path
              d={outline}
              fill="url(#hm-land)"
              stroke="#efc983"
              strokeWidth="2"
            />
            <path d={outline} fill="url(#hm-tile)" />
            <path
              d="M403 119Q375 126 352 166T244 225Q132 302 140 434L168 522 168 527 205 541Q240 530 274 558T397 514"
              fill="none"
              stroke="#ffde88"
              strokeWidth="2"
              strokeDasharray="3 7"
            />
            <g transform="translate(67 112)" fill="#f2d392">
              <circle r="29" stroke="currentColor" fill="none" />
              <path d="M0 -41L7 -7 34 0 7 7 0 41 -7 7 -34 0 -7 -7Z" />
              <text y="-48" textAnchor="middle">
                N
              </text>
            </g>
            <text
              x="195"
              y="375"
              fill="#f8e0a8"
              letterSpacing="4"
              fontSize="15"
            >
              KARNATAKA
            </text>
            {[...cities.filter((c) => c !== city), city].map((c) => {
              const [x, y, a, b] = towns[c];
              if (!stops.some((s) => s[0] === c)) return null;
              return (
                <g
                  key={c}
                  onClick={() => visit(stops.findIndex((s) => s[0] === c))}
                  style={{ cursor: "pointer" }}
                >
                  <path
                    d={`M${x} ${y} L${a} ${b}`}
                    stroke="#efd394"
                    strokeWidth="1.6"
                  />
                  <circle
                    cx={x}
                    cy={y}
                    r={city === c ? 11 : 7}
                    fill={city === c ? "#c4fa55" : "#ffbf44"}
                    stroke="#452446"
                    strokeWidth="3"
                  />
                  <circle
                    cx={x}
                    cy={y + (c === "Ullal" ? 15 : c === "Mangaluru" ? -15 : 0)}
                    r="17"
                    fill="transparent"
                  />
                </g>
              );
            })}
          </svg>
          {cities.map((c) => {
            const [, , a, b] = towns[c],
              i = stops.findIndex((s) => s[0] === c);
            return i < 0 ? null : (
              <button
                key={c}
                aria-haspopup="dialog"
                data-active={city === c}
                style={{ left: a / 5.6 + "%", top: b / 7 + "%" }}
                onClick={() => visit(i)}
              >
                {c}
              </button>
            );
          })}
        </div>
      </div>
      <dialog
        ref={panel}
        aria-labelledby="hm-title"
        className="hm-card"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            event.currentTarget.close();
        }}
      >
        <div className="hm-row">
          <select
            aria-label="Choose landmark"
            value={index}
            onChange={(e) => choose(+e.target.value)}
          >
            {stops.map(([town, title], i) => (
              <option key={title + town} value={i}>
                {town} · {title}
              </option>
            ))}
          </select>
          <button
            aria-label="Close landmark"
            onClick={() => panel.current?.close()}
          >
            ×
          </button>
        </div>
        <figure key={city + name}>
          <img
            src={
              id
                ? "/heritage/" + id + ".jpg"
                : "/assets/cinema/" +
                  (city === "Madannoor"
                    ? "lighthouse-vines-mobile.webp"
                    : "deccan.svg")
            }
            alt={id ? name : ""}
            loading="lazy"
            className={id ? "" : "hm-art"}
          />
          <figcaption>
            {id ? (
              <>
                <a
                  href={"https://commons.wikimedia.org/wiki/File:" + file}
                  target="_blank"
                  rel="noreferrer"
                >
                  {author}
                </a>{" "}
                ·{" "}
                {license === "PD" ? (
                  "Public domain"
                ) : (
                  <a
                    href={
                      "https://creativecommons.org/licenses/by-sa/" +
                      license +
                      "/"
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    CC BY-SA {license}
                  </a>
                )}
              </>
            ) : (
              "Festival illustration"
            )}
          </figcaption>
        </figure>
        <div className="hm-story">
          <div className="hm-row">
            {languages.map((v, i) => (
              <button
                key={v}
                aria-pressed={lang === i}
                onClick={() => translate(i)}
              >
                {v}
              </button>
            ))}
          </div>
          <div aria-live="polite">
            <small>
              {city}　·　{eras[era]}　·　{themes[theme]}
            </small>
            <h3 id="hm-title">{name}</h3>
            <p lang={["en", "kn", "ml"][lang]}>{site[5 + lang]}</p>
          </div>
          <a href={map} target="_blank" rel="noreferrer">
            Open in Google Maps
          </a>
          <div className="hm-row hm-nav">
            <button
              disabled={stops.length === 1}
              onClick={() => choose((index + stops.length - 1) % stops.length)}
            >
              ← Previous
            </button>
            {index + 1} / {stops.length}
            <button
              disabled={stops.length === 1}
              onClick={() => choose((index + 1) % stops.length)}
            >
              Next →
            </button>
          </div>
        </div>
      </dialog>
    </main>
  );
}
