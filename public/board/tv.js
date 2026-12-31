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
sync();

let championPage;
window.addEventListener("hashchange", () => { if (location.hash === "#titan") location.reload(); });
if (location.hash === "#titan") {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = ".html,.htm";
  picker.style.cssText = "position:fixed;top:1rem;left:1rem;z-index:200;background:white;color:black;padding:1rem";
  picker.onchange = async () => {
    if (!picker.files.length) return;
    championPage = await picker.files[0].text();
    picker.remove();
  };
  document.body.append(picker);
}

function scheduleChampions() {
  setTimeout(() => {
    const panel = el("div", "", "tv-poster");
    panel.style.cssText = "position:fixed;inset:0;z-index:100;background:#200c3b;display:grid;place-items:center";
    if (championPage) {
      const frame = document.createElement("iframe");
      frame.title = "TITAN Champions";
      frame.setAttribute("sandbox", "allow-scripts");
      frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:none";
      frame.srcdoc = championPage;
      panel.append(frame);
    } else {
      const title = el("div", "TITAN");
      title.style.cssText = "position:relative;text-align:center;color:#ffcf59;font:700 min(26vw,46vh)/1 Nippo,sans-serif";
      const caption = el("div", "CHAMPIONS");
      caption.style.cssText = "font-size:.29em;letter-spacing:.24em;padding-left:.24em;color:white";
      title.append(caption);
      panel.append(title);
    }
    document.body.append(panel);
    setTimeout(() => {
      panel.remove();
      scheduleChampions();
    }, 20000);
  }, 60000);
}
const ready = setInterval(() => {
  if (!data?.results.length) return;
  clearInterval(ready);
  scheduleChampions();
}, 250);
