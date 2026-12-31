import { createServerFn } from "@tanstack/react-start";

/* Letras via LRCLIB (gratuito, sem chave). Prefere sincronizada (LRC). */

const UA = "Sintonia/1.0 (player pessoal; contato via GitHub deividsts2015)";

export type LyricLine = { time: number; text: string };

export type LyricsResult = {
  synced: LyricLine[] | null;
  plain: string | null;
  trackName: string;
  artistName: string;
};

type LrclibRow = {
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
};

const JUNK =
  /\b(clipe oficial|official (music )?video|official audio|audio oficial|áudio oficial|lyric video|lyrics|letra|visualizer|hd|4k|full hd|ao vivo|live|remaster(ed)?|sped up|slowed|nightcore|explicit|vevo)\b/gi;

function cleanPart(value: string): string {
  return value
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\(([^)]*)\)/g, (match, inner: string) =>
      JUNK.test(inner) || /feat\.?|ft\.?|prod\.?/i.test(inner) ? " " : match,
    )
    .replace(JUNK, " ")
    .replace(/\s*(feat\.?|ft\.?|part\.?)\s+.*$/i, "")
    .replace(/[-–—|•·]\s*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanArtist(value: string): string {
  return cleanPart(value.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, ""));
}

/** Extrai artista/título prováveis de títulos sujos do YouTube. */
function candidates(rawTitle: string, rawArtist: string): { title: string; artist: string }[] {
  const out: { title: string; artist: string }[] = [];
  const push = (title: string, artist: string) => {
    const t = cleanPart(title);
    const a = cleanArtist(artist);
    if (t && !out.some((c) => c.title === t && c.artist === a)) out.push({ title: t, artist: a });
  };
  const split = rawTitle.split(/\s+[-–—]\s+/);
  if (split.length >= 2) {
    // "Artista - Título" é o formato mais comum no YouTube.
    push(split.slice(1).join(" - "), split[0]);
    push(split[0], rawArtist);
  }
  push(rawTitle, rawArtist);
  push(rawTitle, "");
  if (split.length >= 2) push(split.slice(1).join(" - "), "");
  return out.slice(0, 4);
}

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function similarity(a: string, b: string): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  if (na.includes(nb) || nb.includes(na)) return 0.8;
  const wordsA = new Set(na.split(" "));
  const wordsB = nb.split(" ");
  const hits = wordsB.filter((w) => wordsA.has(w)).length;
  return hits / Math.max(wordsA.size, wordsB.length);
}

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split("\n")) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    for (const stamp of stamps) {
      const time = Number(stamp[1]) * 60 + Number(stamp[2].replace(":", "."));
      if (Number.isFinite(time)) lines.push({ time, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

async function searchLrclib(title: string, artist: string): Promise<LrclibRow[]> {
  const params = new URLSearchParams({ track_name: title });
  if (artist) params.set("artist_name", artist);
  const response = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
    headers: { "user-agent": UA, accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) return [];
  const json = (await response.json()) as LrclibRow[];
  return Array.isArray(json) ? json : [];
}

export const getLyrics = createServerFn({ method: "POST" })
  .validator((input: { title: string; artist: string; durationSec?: number | null }) => ({
    title: typeof input?.title === "string" ? input.title.trim().slice(0, 200) : "",
    artist: typeof input?.artist === "string" ? input.artist.trim().slice(0, 120) : "",
    durationSec:
      typeof input?.durationSec === "number" && input.durationSec > 0 ? input.durationSec : null,
  }))
  .handler(async ({ data }): Promise<LyricsResult | null> => {
    if (!data.title) return null;
    let best: { row: LrclibRow; score: number } | null = null;
    for (const candidate of candidates(data.title, data.artist)) {
      let rows: LrclibRow[] = [];
      try {
        rows = await searchLrclib(candidate.title, candidate.artist);
      } catch {
        rows = [];
      }
      for (const row of rows.slice(0, 20)) {
        if (row.instrumental) continue;
        if (!row.syncedLyrics && !row.plainLyrics) continue;
        let score = similarity(candidate.title, row.trackName ?? "") * 3;
        if (candidate.artist) score += similarity(candidate.artist, row.artistName ?? "") * 2;
        if (row.syncedLyrics) score += 2;
        if (data.durationSec && row.duration) {
          const diff = Math.abs(data.durationSec - row.duration);
          if (diff <= 3) score += 2;
          else if (diff <= 10) score += 1;
          else if (diff > 45) score -= 2;
        }
        if (!best || score > best.score) best = { row, score };
      }
      // Achou sincronizada boa: não precisa tentar mais variações.
      if (best && best.row.syncedLyrics && best.score >= 6) break;
    }
    if (!best || best.score < 2.5) return null;
    const synced = best.row.syncedLyrics ? parseLrc(best.row.syncedLyrics) : null;
    return {
      synced: synced && synced.length ? synced : null,
      plain: best.row.plainLyrics?.trim() || null,
      trackName: best.row.trackName ?? data.title,
      artistName: best.row.artistName ?? data.artist,
    };
  });
