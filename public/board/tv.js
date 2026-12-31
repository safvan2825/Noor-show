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
  const photo = data.photos?.[person.photoIndex] ?? person.photo;
  if (photo?.startsWith("data:image/jpeg;base64,")) {
    const img = new Image();
    img.alt = "";
    img.onerror = () => img.remove();
    img.src = photo;
    avatar.append(img);
  }
  return avatar;
}
function show() {
  const r = data?.results[slide];
  const panel = $("#result");
  $("#position").textContent = data?.totalPublished != null ? `Total results published: ${data.totalPublished}` : "";
  if (!r) {
    panel.textContent = data ? "Awaiting results" : "Connecting to Festora…";
    return;
  }
  panel.replaceChildren(el("h1", r.title, "fit"), el("small", r.category, "fit"));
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
function restart(index = 0) {
  slide = index;
  show();
  clearInterval(rotation);
  rotation = setInterval(() => {
    if (!$(".tv-poster") && data.results.length > 1) {
      slide = (slide + 1) % data.results.length;
      show();
    }
  }, 10000);
}
const HOUR = 60 * 60 * 1000;
const cacheKey = "noor-public-board-v1";
function validBoard(board) {
  return Number.isFinite(board?.updated) && Array.isArray(board.results) &&
    Array.isArray(board.teams) && Array.isArray(board.toppers);
}
function restoreBoard() {
  try {
    const saved = JSON.parse(localStorage.getItem(cacheKey));
    if (!validBoard(saved) || Date.now() - saved.updated > 6 * HOUR) return;
    data = saved;
    render();
    restart();
    statusButton.textContent = "Saved results";
  } catch {
    data = undefined;
    clearInterval(rotation);
  }
}
function showBackup() {
  if (data) return;
  const link = el("a", "Open Festora results ↗");
  link.href = "https://noorshow.festora.pro/tv";
  link.style.color = "white";
  $("#result").replaceChildren("Refreshing results…", link);
}
async function sync() {
  const started = Date.now();
  let delay = 20000;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 49000);
  try {
    const response = await fetch("/api/tv", { signal: controller.signal });
    if (!response.ok) throw Error();
    const next = await response.json();
    if (!validBoard(next)) throw Error();
    if (next.saved && data && data.updated >= next.updated) throw Error();
    // Keep long rotations moving across hourly refreshes.
    const current = data?.results[slide];
    const index = current ? next.results.findIndex(r =>
      r.title === current.title && r.category === current.category
    ) : -1;
    data = next;
    render();
    restart(Math.max(0, index));
    if (next.saved) throw Error("Using saved results");
    try { localStorage.setItem(cacheKey, JSON.stringify(next)); } catch {}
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
    showBackup();
  } finally {
    clearTimeout(timeout);
    setTimeout(sync, delay);
  }
}
restoreBoard();
show();
if (!data) {
  fetch("/api/tv?saved=1").then(r => r.json()).then(board => {
    if (data || !validBoard(board)) return;
    data = board;
    render();
    restart();
    statusButton.textContent = "Saved results";
  }).catch(() => {});
}
sync().finally(schedulePoster);

async function schedulePoster() {
  const resultsMs = 60000;
  const postersMs = 30000;
  const waitUntil = (time) => new Promise((resolve) =>
    setTimeout(resolve, Math.max(0, time - Date.now()))
  );

  const local = location.hash === "#local";
  let localImage;
  if (local) {
    const panel = el("label", "Choose poster · 60s results / 30s poster ", "poster-picker");
    const picker = el("input");
    picker.type = "file";
    picker.accept = "image/jpeg,image/png,image/webp";
    panel.append(picker);
    document.body.append(panel);
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      localImage = await load(url);
      if (localImage) panel.remove();
      else {
        URL.revokeObjectURL(url);
        panel.firstChild.textContent = "Unable to load poster. Choose a JPG or PNG ";
      }
    };
  }

  async function load(url) {
    const image = new Image();
    image.alt = "Noor Show announcement";
    image.referrerPolicy = "no-referrer";
    image.src = url;
    try {
      await image.decode();
      return image;
    } catch {
      return null;
    }
  }

  async function preload(images) {
    try {
      const response = await fetch("/api/posters", { cache: "no-store" });
      if (!response.ok) return;
      const ids = await response.json();
      await Promise.all(ids.map(async (id, i) => {
        if (/^[\w-]{15,100}$/.test(id)) {
          images[i] = await load("https://drive.google.com/thumbnail?id=" + id + "&sz=w3840");
        }
      }));
    } catch {
      // Leave results visible when Drive is unavailable.
    }
  }

  while (true) {
    const deadline = Date.now() + resultsMs;
    const images = [];
    // Fetch during results so network latency never extends the break.
    await waitUntil(deadline - 30000);
    if (!local) void preload(images);
    await waitUntil(deadline);
    const ready = (local ? [localImage] : images).filter(Boolean);
    const until = deadline + postersMs;
    if (document.hidden || Date.now() >= until || !ready.length) continue;
    const panel = el("div", "", "tv-poster");
    for (const [i, image] of ready.entries()) {
      const next = Math.min(until, deadline + postersMs * (i + 1) / ready.length);
      if (Date.now() >= next) continue;
      panel.style.setProperty("--artwork", `url("${image.src}")`);
      panel.replaceChildren(image);
      if (!panel.isConnected) document.body.append(panel);
      await waitUntil(next);
    }
    panel.remove();
  }
}
