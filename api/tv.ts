import type { Request, Response } from "express";
import { Pool } from "pg";
import chrome from "@sparticuz/chromium";
import { chromium } from "playwright-core";

// Read only Festora's public TV view, so ties, penalties and publication
// rules stay with Festora. Never send raw student or programme records.
async function snapshot() {
  const browser = await chromium.launch({
    executablePath: await chrome.executablePath(),
    args: chrome.args,
    headless: true,
    env: {
      HOME: "/tmp",
      PATH: process.env.PATH,
      LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
    },
  });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (
        url.protocol === "https:" &&
        [
          "noorshow.festora.pro",
          "cdn.jsdelivr.net",
          "wwlcvhpgkbmjlqobjfnb.supabase.co",
        ].includes(url.hostname) &&
        ["document", "script", "fetch", "xhr"].includes(req.resourceType())
      )
        return route.continue();
      return route.abort();
    });
    await page.goto("https://noorshow.festora.pro/tv", {
      waitUntil: "commit",
      timeout: 18000,
    });
    await page.waitForSelector("#fx-tv .tv-res > *", {
      state: "attached",
      timeout: 18000,
    });
    return await page.evaluate(async () => {
      const root = document.querySelector("#fx-tv")!;
      const hidden = root.classList.contains("no-board");
      const teams = hidden
        ? []
        : Array.from(root.querySelectorAll(".tv-tr"), (el) => ({
            rank: Number(el.querySelector(".tv-pos")!.textContent),
            name: el.querySelector(".tv-nm")!.textContent,
            points: el.querySelector(".tv-pts")!.textContent,
            color:
              el.querySelector<HTMLElement>(".tv-bar i")!.style.backgroundColor,
          }));
      const toppers = hidden
        ? []
        : Array.from(root.querySelectorAll(".tv-bt"), (el) => ({
            sid: el.closest(".tv-bc")?.querySelector<HTMLElement>(".tv-av")
              ?.dataset.sid,
            category: el
              .querySelector("small")!
              .textContent!.replace(/ topper$/i, ""),
            name: el.querySelector("b")!.textContent,
            points: el.querySelector("strong")!.textContent,
          })).filter((t) => t.category !== "Overall");
      type Row = Record<string, string>;
      type Group = {
        prog: string;
        stuCat: string;
        publishedAt: number;
        isGroup: boolean;
        rows: Row[];
      };
      // Festora's #results page and TV share this public dataset. Read it
      // before either view paginates it or truncates it for the TV carousel.
      const feed = window as Window & {
        cpResultsGetDataset?: () => Group[];
        _cpResultGroupsAll?: Group[];
      };
      const groups = feed.cpResultsGetDataset?.() ?? feed._cpResultGroupsAll;
      if (!Array.isArray(groups)) throw Error("Results unavailable");
      const results = groups
        .slice()
        .sort((a, b) => (b.publishedAt || 0) - (a.publishedAt || 0))
        .map((group) => {
          const winners = group.rows
            .map((r) => {
              const rank = parseInt(r.pos || r.rank, 10),
                team = r.teamName || r.team || "";
              return {
                rank,
                sid: group.isGroup ? undefined : r.sid,
                name: group.isGroup ? r.squad_display_name || team : r.name,
                team: group.isGroup && !r.squad_display_name ? "" : team,
              };
            })
            .filter((w) => w.rank >= 1 && w.rank <= 3)
            .sort((a, b) => a.rank - b.rank);
          return {
            title: group.prog,
            category: group.stuCat,
            at: group.publishedAt || 0,
            winners: winners.filter(
              (w, i) =>
                !group.isGroup ||
                winners.findIndex(
                  (x) => x.rank === w.rank && x.name === w.name,
                ) === i,
            ),
          };
        });
      if (root.querySelector(".tv-prog") && !results.length)
        throw Error("Unexpected TV format");
      // Only request public portraits for the individuals shown on this board.
      const people = [...toppers, ...results.flatMap((r) => r.winners)];
      const images = new Map<string, string>();
      const source = window as Window & {
        fxPhotoGet?: (id: string) => Promise<string>;
      };
      await Promise.all(
        [...new Set(people.map((p) => p.sid))].map(async (id) => {
          if (!id) return;
          try {
            const url = await source.fxPhotoGet?.(id);
            if (!url || !/^data:image\/(jpeg|jpg|webp|png);base64,/i.test(url))
              return;
            const image = new Image();
            image.src = url;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 128;
            const side = Math.min(image.width, image.height);
            canvas
              .getContext("2d")!
              .drawImage(
                image,
                (image.width - side) / 2,
                (image.height - side) * 0.25,
                side,
                side,
                0,
                0,
                128,
                128,
              );
            images.set(id, canvas.toDataURL("image/jpeg", 0.83));
          } catch {
            /* A missing photo must never block scores. */
          }
        }),
      );
      // Send each portrait once even if the candidate won several events.
      const photos = [...images.values()];
      const photoIndex = new Map([...images.keys()].map((id, i) => [id, i]));
      for (const person of people) {
        if (person.sid)
          Object.assign(person, { photoIndex: photoIndex.get(person.sid) });
        delete person.sid;
      }
      return { teams, toppers, results, totalPublished: results.length, photos, hidden, updated: Date.now() };
    });
  } finally {
    await browser.close();
  }
}
// One replaceable snapshot of the public scoreboard, shared across cold starts.
const db = new Pool({
  connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL,
  max: 1,
  connectionTimeoutMillis: 2500,
  query_timeout: 3000,
});
async function refresh() {
  const board = await snapshot();
  try {
    await db.query("CREATE TABLE IF NOT EXISTS tv_public_cache (id integer PRIMARY KEY, board jsonb NOT NULL)");
    await db.query(
      "INSERT INTO tv_public_cache VALUES (1,$1) ON CONFLICT (id) DO UPDATE SET board=EXCLUDED.board WHERE (tv_public_cache.board->>'updated')::bigint < $2",
      [JSON.stringify(board), board.updated],
    );
  } catch {
    console.warn("TV snapshot storage unavailable");
  }
  return board;
}
async function backup(res: Response) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const { rows } = await db.query("SELECT board FROM tv_public_cache WHERE id=1");
    const board = rows[0]?.board;
    if (board && Date.now() - board.updated < 6 * 3600000)
      return res.json({ ...board, saved: true });
  } catch {
    console.warn("TV snapshot unavailable");
  }
  return res.status(503).json({error: "No recent scoreboard"});
}
let pending: ReturnType<typeof snapshot> | undefined;
export default async function tv(req: Request, res: Response) {
  if (req.method !== "GET") return res.status(405).end();
  if (req.query.saved === "1") return backup(res);
  try {
    pending ??= refresh().finally(() => {
      pending = undefined;
    });
    const data = await pending;
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=120, stale-while-revalidate=300, stale-if-error=3600");
    res.json(data);
  } catch (e) {
    console.error("Festora TV", e instanceof Error ? e.message : "Unavailable");
    return backup(res);
  }
}
