import type { Request, Response } from "express";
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
        .slice(0, 30)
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
            canvas.width = canvas.height = 192;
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
                192,
                192,
              );
            images.set(id, canvas.toDataURL("image/jpeg", 0.83));
          } catch {
            /* A missing photo must never block scores. */
          }
        }),
      );
      for (const person of people) {
        if (person.sid)
          Object.assign(person, { photo: images.get(person.sid) });
        delete person.sid;
      }
      return { teams, toppers, results, hidden, updated: Date.now() };
    });
  } finally {
    await browser.close();
  }
}
let pending: ReturnType<typeof snapshot> | undefined;
export default async function tv(req: Request, res: Response) {
  if (req.method !== "GET") return res.status(405).end();
  try {
    pending ??= snapshot().finally(() => {
      pending = undefined;
    });
    const data = await pending;
    res.setHeader("Cache-Control", "public, max-age=0, s-maxage=120, stale-while-revalidate=300, stale-if-error=3600");
    res.json(data);
  } catch (e) {
    console.error("Festora TV", e instanceof Error ? e.message : "Unavailable");
    const message = e instanceof Error ? e.message : "";
    const stage = message.includes("page.goto") ? "navigation" : message.includes("waitFor") ? "loading" : message.includes("evaluate") ? "results" : "startup";
    res.status(503).json({ error: "TV unavailable", stage });
  }
}
