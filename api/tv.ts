import type { Request, Response } from "express";
import chrome from "@sparticuz/chromium";
import { chromium } from "playwright-core";

// Read only Festora's public TV view, so ties, penalties and publication
// rules stay with Festora. Never send raw student or programme records.
let state = "launch";
async function snapshot() {
  state = "launch";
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
    state = "loading";
    const stats = new Set<string>();
    page.on("response", (r) => {
      const kind = r.request().resourceType();
      if (["document", "script", "fetch", "xhr"].includes(kind))
        stats.add(kind + r.status()+ (r.url().match(/\/(platform_settings|teams|colleges|students|programs|results|team_results|festora_minus_totals)\b/)?.[1]||""));
    });
    page.on("requestfailed", (r) => {
      if (["document", "script", "fetch", "xhr"].includes(r.resourceType()))
        stats.add(
          r.resourceType() +
            (r.failure()?.errorText.match(/ERR_\w+/)?.[0] || "failed"),
        );
    });
    page.on("pageerror", (e) =>
      stats.add(e.name.replace(/[^a-zA-Z]/g, "").slice(0, 24)),
    );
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
    try {
      await page.goto("https://noorshow.festora.pro/tv", {
        waitUntil: "domcontentloaded",
        timeout: 18000,
      });
      await page.waitForSelector("#fx-tv .tv-res > *", { state:"attached",timeout: 13000 });
    } catch (e) {
      state = [...stats].join(",")+await page.evaluate(()=>JSON.stringify({tv:!!document.querySelector("#fx-tv"),public:!!document.querySelector("#portal-college-public.active"),hasTeams:!!window["_cpTvTeams"],hasResults:!!window["_cpResultGroupsAll"],hasScores:!!window["_cpSbLastArgs"],title:document.title.includes("Noor"),tvScript:!!document.getElementById("festora-tv-mode-js"),size:document.documentElement.outerHTML.length})).catch(()=>"timeout");
      throw e;
    }
    state = "reading";
    return await page.evaluate(() => {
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
      const groups =
        (window as Window & { _cpResultGroupsAll?: Group[] })
          ._cpResultGroupsAll || [];
      const results = groups
        .map((group) => {
          const winners = group.rows
            .map((r) => {
              const rank = parseInt(r.pos || r.rank, 10),
                team = r.teamName || r.team || "";
              return {
                rank,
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
        })
        .filter((r) => r.winners.length)
        .sort((a, b) => b.at - a.at)
        .slice(0, 8);
      if (root.querySelector(".tv-prog") && !results.length)
        throw Error("Unexpected TV format");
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
    res.setHeader(
      "Cache-Control",
      "public, max-age=0, s-maxage=20, stale-while-revalidate=20",
    );
    res.json(data);
  } catch (e) {
    console.error("Festora TV", e instanceof Error ? e.message : "Unavailable");
    res
      .status(503)
      .json({
        error: "TV unavailable",
        state,
        reason:
          e instanceof Error
            ? e.message.match(/ERR_\w+|Timeout|ReferenceError|TypeError/)?.[0]
            : undefined,
      });
  }
}
