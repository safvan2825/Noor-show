import type { Request, Response } from "express";

const folder = "1kfpzp3K7YoWNVht41LtGJkcIqtKv6J2h";

// Read only the linked public folder. No visitor credentials or arbitrary URLs.
export default async function posters(_req: Request, res: Response) {
  try {
    const response = await fetch("https://drive.google.com/drive/folders/" + folder + "?hl=en", {
      signal: AbortSignal.timeout(9000),
    });
    if (!response.ok || new URL(response.url).hostname !== "drive.google.com") {
      throw Error("Folder unavailable");
    }
    const html = await response.text();
    const ids = new Set<string>();
    for (const [tag] of html.matchAll(/<[^>]*\bdata-id="[^"]+"[^>]*>/g)) {
      const id = tag.match(/data-id="([\w-]{15,100})"/)?.[1];
      if (id && /data-(?:mime-type|mimetype)="image\/(jpeg|png|webp|avif)"/i.test(tag)) ids.add(id);
    }
    // Drive also embeds the initial file list as an escaped JSON string.
    const raw = html.match(/_DRIVE_ivd(?:'\])?\s*=\s*'([^']+)'/)?.[1];
    if (raw) {
      const files = JSON.parse(raw.replace(/\\x([0-9a-f]{2})/gi, (_, code) =>
        String.fromCharCode(parseInt(code, 16))))[0];
      for (const file of files ?? []) {
        if (/^[\w-]{15,100}$/.test(file[0]) && /^image\/(jpeg|png|webp|avif)$/.test(file[3])) ids.add(file[0]);
      }
    }
    if (!raw && !ids.size) throw Error("Missing listing");
    res.setHeader("Cache-Control", "public, max-age=30, s-maxage=60");
    res.json([...ids]);
  } catch {
    res.status(503).json({ error: "Poster folder unavailable" });
  }
}
