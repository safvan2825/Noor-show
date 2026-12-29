const $ = (s) => document.querySelector(s);
const el = (tag, text, style = "") => {
  const node = document.createElement(tag);
  node.className = style;
  node.textContent = text ?? "";
  return node;
};
const statusButton = $("#status");
statusButton.onclick = () =>
  document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen?.();
const indianTime = (options) =>
  new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", ...options });
function clock() {
  $("#date").textContent = indianTime({
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  $("time").textContent = indianTime({
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).toUpperCase();
}
clock();
setInterval(clock, 1000);
function fit() {
  for (const n of document.querySelectorAll(".fit,.pair b")) {
    n.style.fontSize = "";
    let size = parseFloat(getComputedStyle(n).fontSize);
    const multi = n.matches(".pair b");
    while (
      size > 5 &&
      (n.scrollWidth > n.clientWidth + 1 ||
        (multi && n.offsetHeight > n.parentElement.clientHeight))
    ) {
      size *= 0.96;
      n.style.fontSize = size + "px";
    }
  }
}
window.addEventListener("resize", fit);
document.fonts.ready.then(fit);
let data,
  slide = 0;
function portrait(person) {
  const fallback = (person.name || "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const avatar = el("span", fallback, "portrait");
  avatar.setAttribute("aria-hidden", "true");
  if (person.photo?.startsWith("data:image/jpeg;base64,")) {
    const img = new Image();
    img.alt = "";
    img.onerror = () => img.remove();
    img.src = person.photo;
    avatar.append(img);
  }
  return avatar;
}
function show() {
  const r = data?.results[slide];
  const panel = $("#result");
  $("#position").textContent = r ? `${slide + 1} / ${data.results.length}` : "";
  if (!r) {
    panel.textContent = data ? "Awaiting results" : "Connecting to Festora…";
    return;
  }
  panel.replaceChildren(el("h1", r.title, "fit"), el("small", r.category));
  if (!r.winners.length) panel.append(el("small", "No placings published."));
  for (const w of r.winners) {
    const row = el("div", "", "winner");
    const team = data.teams.find((t) => t.name === w.team);
    if (team?.color) row.style.setProperty("--accent", team.color);
    const person = el("div");
    if (r.winners.length > 3) row.style.fontSize = 6 / r.winners.length + "rem";
    person.append(el("div", w.name, "fit"), el("small", w.team, "fit"));
    person.firstChild.style.fontWeight = "700";
    row.append(
      el("strong", w.rank, w.rank === 1 ? "first" : ""),
      portrait(w),
      person,
    );
    panel.append(row);
  }
  fit();
}
function render() {
  const points = (t) => Number(String(t.points).replaceAll(",", "")) || 0;
  const highest = Math.max(1, ...data.teams.map(points));
  $("#teams").replaceChildren(
    ...data.teams.map((t) => {
      const row = el("div", "", t.rank === 1 ? "team first" : "team");
      const dot = el("i");
      row.style.setProperty("--accent", t.color || "#622699");
      row.style.setProperty(
        "--score",
        Math.max(0, points(t) / highest) * 100 + "%",
      );
      row.append(
        el("span", String(t.rank).padStart(2, "0"), "rank"),
        dot,
        el("b", t.name, "fit"),
        el("strong", t.points),
      );
      return row;
    }),
  );
  $("#top").replaceChildren(
    ...data.toppers.map((t) => {
      const card = el("article"),
        pair = el("div", "", "pair");
      pair.append(el("b", t.name), el("strong", t.points + " pts"));
      card.append(portrait(t), el("h2", t.category, "fit"), pair);
      return card;
    }),
  );
  for (const id of ["#teams", "#top"])
    if (!$(id).childElementCount)
      $(id).textContent = data.hidden
        ? "Standings hidden by Festora"
        : "Awaiting standings";
  fit();
}
let rotation;
function restart() {
  slide = 0;
  show();
  clearInterval(rotation);
  rotation = setInterval(() => {
    if (data.results.length > 1) {
      slide = (slide + 1) % data.results.length;
      show();
    }
  }, 10000);
}
const HOUR = 60 * 60 * 1000;
async function sync() {
  const started = Date.now();
  let delay = 20000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 49000);
  try {
    const response = await fetch("/api/tv", { signal: controller.signal });
    if (!response.ok) throw Error();
    const next = await response.json();
    if (
      !next.updated ||
      !Array.isArray(next.results) ||
      !Array.isArray(next.teams) ||
      !Array.isArray(next.toppers)
    )
      throw Error();
    const changed =
      JSON.stringify(data?.results) !== JSON.stringify(next.results);
    data = next;
    render();
    if (changed) restart();
    statusButton.textContent = "Live TV";
    statusButton.className = "live";
    delay = Math.max(0, HOUR - (Date.now() - started));
  } catch {
    statusButton.textContent = data
      ? "Reconnecting · Last update " +
        new Date(data.updated).toLocaleTimeString("en-GB", {
          timeZone: "Asia/Kolkata",
        })
      : "Reconnecting";
    statusButton.className = "";
    if (!data) $("#result").textContent = "Waiting for Festora. Retrying…";
  } finally {
    clearTimeout(timeout);
    setTimeout(sync, delay);
  }
}
show();
sync();

// Synchronize poster breaks across venue screens using the IST wall clock.
function schedulePoster() {
  const start = Date.parse("2026-12-30T00:00:00+05:30");
  const end = Date.parse("2026-12-30T18:00:00+05:30");
  if (Date.now() >= end) return;
  if (location.hash !== "#poster") {
    scheduleDrivePosters(start, end);
    return;
  }
  const panel = el("label", "Choose poster for this screen · Every 5 min until 6 PM IST ", "poster-picker");
  const poster = el("div", "", "tv-poster");
  const artwork = new Image();
  artwork.alt = "Mahfil-e Ishq · Sufi Song · Tonight at Venue 1";
  poster.hidden = true;
  poster.append(artwork);
  document.body.append(poster);
  let timer;
  function update() {
    clearTimeout(timer);
    const now = Date.now();
    if (now >= end) {
      panel.remove();
      poster.remove();
      document.removeEventListener("visibilitychange", update);
      return;
    }
    const offset = (now - start) % 300000;
    poster.hidden = now < start || offset >= 15000 || !artwork.naturalWidth;
    const next = now < start ? start - now : (offset < 15000 ? 15000 : 300000) - offset;
    timer = setTimeout(update, Math.min(next, end - now));
  }
  document.addEventListener("visibilitychange", update);
  artwork.onload = () => {
    poster.style.setProperty("--artwork", `url("${artwork.src}")`);
    panel.remove();
    update();
  };
  const picker = el("input");
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";
  panel.append(picker);
  document.body.append(panel);
  picker.onchange = () => {
    const file = picker.files[0];
    if (!file) return;
    if (artwork.src) URL.revokeObjectURL(artwork.src);
    artwork.src = URL.createObjectURL(file);
  };
  artwork.onerror = () => {
    panel.firstChild.textContent = "Unable to load poster. Choose a JPG or PNG ";
  };
  update();
}
schedulePoster();

function scheduleDrivePosters(start, end) {
  const interval = 300000;
  const original = "18Vom8ocJg2FeSP0TsaR4zcCv12bOep5b";
  const key = "noor-posters-dec30-2026";
  const seen = new Set();
  try {
    for (const id of JSON.parse(localStorage.getItem(key) || "[]")) seen.add(id);
  } catch { /* Keep session progress when storage is disabled. */ }

  async function play() {
    if (Date.now() >= end) return;
    scheduleNext();
    const deadline = Date.now() + 45000;
    if (document.hidden) return;
    let ids = [original];
    try {
      const response = await fetch("/api/posters", { cache: "no-store" });
      if (response.ok) ids = await response.json();
    } catch { /* The bundled original is available during a Drive outage. */ }
    for (const id of ids) {
      if (seen.has(id) || !/^[\w-]{15,100}$/.test(id)) continue;
      const image = new Image();
      image.alt = "Noor Show announcement";
      image.referrerPolicy = "no-referrer";
      image.src = id === original ? "/board/mahfil.jpg" :
        "https://drive.google.com/thumbnail?id=" + id + "&sz=w3840";
      try {
        await image.decode();
      } catch { continue; }
      if (document.hidden || Date.now() > deadline || Date.now() >= end || seen.has(id)) return;
      const slide = el("div", "", "tv-poster");
      slide.style.setProperty("--artwork", `url("${image.src}")`);
      slide.append(image);
      document.body.append(slide);
      setTimeout(() => slide.remove(), Math.min(15000, end - Date.now()));
      seen.add(id);
      try { localStorage.setItem(key, JSON.stringify([...seen])); } catch {}
      return;
    }
  }

  function scheduleNext() {
    const now = Date.now();
    const next = Math.max(start, now + interval - now % interval);
    if (next < end) setTimeout(play, next - now);
  }
  scheduleNext();
}
