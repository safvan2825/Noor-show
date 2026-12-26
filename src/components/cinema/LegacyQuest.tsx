import { useEffect, useRef, useState } from "react";
import {
  Landmark,
  Lightbulb,
  CircleCheck,
  Sparkles,
  X,
  ArrowRight,
} from "lucide-react";
import { cards, places, questions } from "./questData";
import "./quest.css";

const games = [
  { name: "Guess the Landmark", icon: Landmark, detail: "5 photo clues" },
  { name: "Did You Know?", icon: Lightbulb, detail: "6 discovery cards" },
  { name: "True or False", icon: CircleCheck, detail: "5 rounds of 5" },
  { name: "Light Up the Lighthouse", icon: Sparkles, detail: "Your rewards" },
];
const badges = [
  [1, "First Spark"],
  [5, "Knowledge Seeker"],
  [10, "Heritage Explorer"],
  [20, "Light Bearer"],
  [30, "Legacy Keeper"],
] as const;
const key = "noor26.quest.v1";
const total = places.length + questions.length;
function loadWins(): number[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(saved))
      return [
        ...new Set<number>(
          saved.filter((n) => Number.isInteger(n) && n >= 0 && n < total),
        ),
      ];
  } catch {
    /* Private browsing can disable storage. */
  }
  return [];
}

export function LegacyQuest() {
  const [wins, setWins] = useState(loadWins);
  const [temporary, setTemporary] = useState(false);
  const [game, setGame] = useState(0);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState("");
  const [hint, setHint] = useState(false);
  const [score, setScore] = useState(0);
  const [summary, setSummary] = useState(false);
  const [award, setAward] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const touch = useRef(0);
  const count = wins.length;
  const round = Math.floor(index / 5);
  const place = places[index % places.length];
  const [name, file, source, author, license, clue, story] = place;
  const [statement, truth, why] = questions[index];
  const answer = game === 0 ? name : truth ? "True" : "False";
  const options =
    game === 0
      ? Array.from(
          { length: 4 },
          (_, i) => places[(index + i + 5 - ((index + 1) % 4)) % 5][0],
        )
      : ["True", "False"];
  const badge = badges.filter(([n]) => count >= n).at(-1)?.[1];

  useEffect(() => {
    const page = document.querySelector<HTMLElement>(".festival-page");
    page?.style.setProperty("--quest-light", String(count / total));
    return () => {
      page?.style.removeProperty("--quest-light");
    };
  }, [count]);

  function move(next: number) {
    setIndex(next);
    setPicked("");
    setHint(false);
    setAward("");
    setSummary(false);
    dialog.current?.scrollTo(0, 0);
  }
  function start(which: number, from?: number) {
    const missing = questions.findIndex(
      (_, i) => !wins.includes(i + places.length),
    );
    setGame(which);
    setScore(0);
    move(
      from ?? (which === 2 && missing >= 0 ? Math.floor(missing / 5) * 5 : 0),
    );
    dialog.current?.showModal();
  }
  function choose(choice: string) {
    if (picked) return;
    setPicked(choice);
    if (choice !== answer) return;
    setScore((s) => s + 1);
    const id = game === 0 ? index : index + places.length;
    if (wins.includes(id)) return;
    const next = [...wins, id];
    setWins(next);
    setAward(badges.find(([n]) => n === next.length)?.[1] || "+1 spark");
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setTemporary(true);
    }
  }
  const meter = (
    <div className="quest-meter">
      <div>
        <span>{badge || "Your lighthouse"}</span>
        <b>
          {count} / {total} sparks
        </b>
      </div>
      <progress value={count} max={total} aria-label="Lighthouse progress" />
    </div>
  );
  return (
    <section id="quest" aria-labelledby="quest-title">
      <p className="q-label">✦　 Explore Karnataka　 ✦</p>
      <h2 id="quest-title">
        Legacy <em>Quest</em>
      </h2>
      <p>
        Earn a spark for each new correct answer. Collect 30 to light the
        lighthouse.
      </p>
      {meter}
      {temporary && (
        <small>Progress is available only until you leave this page.</small>
      )}
      <div className="q-grid">
        {games.map(({ name, icon: Icon, detail }, i) => (
          <button key={name} onClick={() => start(i)}>
            <Icon size={30} strokeWidth={1.5} />
            <strong>{name}</strong>
            <small>{detail}</small>
          </button>
        ))}
      </div>
      <dialog ref={dialog} aria-labelledby="game-title">
        <button
          className="q-close"
          aria-label="Close activity"
          onClick={() => dialog.current?.close()}
        >
          <X />
        </button>
        <h3 id="game-title">{games[game].name}</h3>
        <div aria-live="polite">
          {game === 3 ? (
            <>
              <div className="q-tower">
                <img
                  alt="Festival lighthouse"
                  src="/assets/cinema/lighthouse-vines-mobile.webp"
                />
              </div>
              {meter}
              <p>
                {count === total
                  ? "You’ve rekindled the legacy!"
                  : "Win each question once. Replay missed questions to earn more sparks."}
              </p>
              {badges.map(([n, title]) => (
                <div className="q-rank" key={n}>
                  <span>{title}</span>
                  <span>{count >= n ? "✓ Unlocked" : n + " sparks"}</span>
                </div>
              ))}
              <button
                className="q-main"
                onClick={() => {
                  dialog.current?.close();
                  location.hash = "hero";
                  document.getElementById("hero")?.scrollIntoView();
                }}
              >
                See the lighthouse ↑
              </button>
            </>
          ) : game === 1 ? (
            <>
              <p className="q-label">
                Card {index + 1} / {cards.length}
              </p>
              <button
                className="q-fact"
                onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
                onTouchEnd={(e) => {
                  const dx = e.changedTouches[0].clientX - touch.current;
                  if (Math.abs(dx) > 55)
                    move(
                      (index + (dx < 0 ? 1 : -1) + cards.length) % cards.length,
                    );
                }}
                onClick={() => setHint(!hint)}
              >
                <Lightbulb />
                <strong>{cards[index][hint ? 1 : 0]}</strong>
                <small>{hint ? "Show question" : "Tap to reveal"}</small>
              </button>
              <div className="q-row">
                <button
                  onClick={() =>
                    move((index + cards.length - 1) % cards.length)
                  }
                >
                  Previous
                </button>
                <button onClick={() => move((index + 1) % cards.length)}>
                  Next card →
                </button>
              </div>
            </>
          ) : summary ? (
            <>
              <p className="q-label">Round complete</p>
              <strong className="q-score">{score} / 5</strong>
              {meter}
              <button className="q-main" onClick={() => start(game, round * 5)}>
                Play again
              </button>
              <button
                onClick={() =>
                  game === 0
                    ? start(2)
                    : start(2, (index + 1) % questions.length)
                }
              >
                {game === 0 ? "Try True or False" : "Next round"}
              </button>
              <button onClick={() => start(3)}>View rewards</button>
            </>
          ) : (
            <>
              <p className="q-label">
                {game === 2 && "Round " + (round + 1) + " · "}Question{" "}
                {(index % 5) + 1} / 5
              </p>
              {game === 0 ? (
                <>
                  <div className="q-photo">
                    <img
                      key={file}
                      src={"/quest/" + file + ".jpg"}
                      alt={picked ? name : clue}
                      style={{ filter: picked ? "none" : "blur(5px)" }}
                    />
                  </div>
                  <small>
                    Photo by{" "}
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={"https://commons.wikimedia.org/wiki/File:" + source}
                    >
                      {author}
                    </a>{" "}
                    ·{" "}
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={
                        "https://creativecommons.org/licenses/" + license + "/"
                      }
                    >
                      CC {license.replace("/", " ").toUpperCase()}
                    </a>
                  </small>
                  {!picked &&
                    (hint ? (
                      <p>{clue}</p>
                    ) : (
                      <button onClick={() => setHint(true)}>
                        Reveal a hint
                      </button>
                    ))}
                </>
              ) : (
                <h4>{statement}</h4>
              )}
              <div className="q-row">
                {options.map((option) => (
                  <button
                    key={option}
                    disabled={!!picked}
                    data-right={!!picked && answer === option}
                    data-wrong={picked === option && answer !== option}
                    onClick={() => choose(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
              {picked && (
                <>
                  <div className="spark-status" data-milestone={!!award && award === badge}>{meter}</div>
                  <p>
                    <b>
                      {picked === answer
                        ? "Correct! " + (award ? award + "!" : "Spark already earned.")
                        : "Answer — " + answer + "."}
                    </b>{" "}
                    {game === 0 ? story : why}
                  </p>
                  <button
                    className="q-main"
                    onClick={() =>
                      index % 5 === 4 ? setSummary(true) : move(index + 1)
                    }
                  >
                    {index % 5 === 4 ? "See score" : "Next question"}{" "}
                    <ArrowRight size={17} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </dialog>
    </section>
  );
}
