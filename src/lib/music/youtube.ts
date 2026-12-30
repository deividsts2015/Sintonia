import { createServerFn } from "@tanstack/react-start";
import type { HomeShelf, Track } from "@/lib/music/types";

const CLIENT = {
  clientName: "WEB",
  clientVersion: "2.20241201.00.00",
  hl: "pt",
  gl: "BR",
};

const SHELVES: { id: string; title: string; subtitle: string; query: string }[] = [
  { id: "br", title: "Brasil agora", subtitle: "Clipes que estão saindo", query: "anitta luisa sonza clipe oficial" },
  { id: "sertanejo", title: "Sertanejo", subtitle: "Modão e sofrência", query: "sertanejo clipe oficial" },
  { id: "funk", title: "Funk", subtitle: "Baile e batidão", query: "funk brasileiro 2026 clipe" },
  { id: "mpb", title: "MPB", subtitle: "Canção brasileira", query: "mpb clipe oficial" },
  { id: "pop", title: "Pop global", subtitle: "Hits de fora", query: "taylor swift official music video" },
  { id: "foco", title: "Para focar", subtitle: "Piano baixo, sem pressa", query: "relaxing piano music" },
];

type CacheEntry = { at: number; tracks: Track[] };
const cache = new Map<string, CacheEntry>();
const TTL = 10 * 60 * 1000;

function textOf(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const record = node as { simpleText?: string; content?: string; runs?: { text?: string }[] };
  if (typeof record.simpleText === "string") return record.simpleText;
  if (typeof record.content === "string") return record.content;
  if (Array.isArray(record.runs)) return record.runs.map((run) => run?.text ?? "").join("");
  return "";
}

function parseDuration(raw: string): number | null {
  const value = raw.trim();
  if (!value || /ao vivo|live/i.test(value)) return null;
  const parts = value.split(":").map((part) => Number(part));
  if (parts.length < 2 || parts.length > 3 || parts.some((part) => Number.isNaN(part))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
}

function cleanTitle(title: string): string {
  return title
    .replace(/\s*[\[(][^)\]]*(official|oficial|áudio|audio|lyric|lyrics|vídeo|video|clipe|hd|4k|visualizer|pseudo)[^)\]]*[\])]/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function toTrack(videoId: string, titleRaw: string, channelRaw: string, lengthRaw: string): Track | null {
  if (!/^[\w-]{11}$/.test(videoId)) return null;
  const durationSec = parseDuration(lengthRaw);
  if (durationSec == null || durationSec < 45 || durationSec > 20 * 60) return null;
  let title = cleanTitle(titleRaw);
  let artist = channelRaw.replace(/\s+-\s+Topic$/, "").trim();
  const split = title.match(/^(.{2,70}?)\s+[-–—|]\s+(.{2,})$/);
  if (
    split &&
    (artist.toLowerCase().includes(split[1].trim().toLowerCase().slice(0, 8)) || /vevo|topic/i.test(artist))
  ) {
    artist = split[1].trim();
    title = cleanTitle(split[2]);
  }
  if (!title || !artist) return null;
  return {
    id: videoId,
    source: "youtube",
    title,
    artist,
    durationSec,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

function collect(root: unknown): Track[] {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const record = node as Record<string, unknown>;
    const video = (record.videoRenderer ?? record.compactVideoRenderer) as Record<string, unknown> | undefined;
    if (video && typeof video.videoId === "string") {
      const track = toTrack(
        video.videoId,
        textOf(video.title),
        textOf(video.ownerText) || textOf(video.shortBylineText) || textOf(video.longBylineText),
        textOf(video.lengthText),
      );
      if (track && !seen.has(track.id)) {
        seen.add(track.id);
        tracks.push(track);
      }
    }
    for (const value of Object.values(record)) walk(value);
  };
  walk(root);
  return tracks;
}

async function ytPost(path: string, body: Record<string, unknown>): Promise<unknown> {
  const response = await fetch(`https://www.youtube.com/youtubei/v1/${path}?prettyPrint=false`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "accept-language": "pt-BR,pt;q=0.9,en;q=0.8",
      origin: "https://www.youtube.com",
      referer: "https://www.youtube.com/",
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    },
    body: JSON.stringify({ context: { client: CLIENT }, ...body }),
  });
  if (!response.ok) throw new Error("O YouTube não respondeu. Tente de novo.");
  return response.json();
}

async function searchQuery(query: string): Promise<Track[]> {
  const key = query.trim().toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.tracks;
  const json = await ytPost("search", { query: key });
  const tracks = collect(json).slice(0, 18);
  if (tracks.length) cache.set(key, { at: Date.now(), tracks });
  return tracks;
}

export const searchTracks = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => {
    const query = typeof input?.query === "string" ? input.query.trim().slice(0, 140) : "";
    if (!query) throw new Error("Digite o nome da música ou do artista.");
    return { query };
  })
  .handler(async ({ data }) => searchQuery(data.query));

export const loadHome = createServerFn({ method: "GET" }).handler(async () => {
  const pending = [...SHELVES];
  const shelves: HomeShelf[] = [];
  const workers = Array.from({ length: 3 }, async () => {
    for (;;) {
      const shelf = pending.shift();
      if (!shelf) return;
      try {
        const tracks = (await searchQuery(shelf.query)).slice(0, 12);
        shelves.push({ id: shelf.id, title: shelf.title, subtitle: shelf.subtitle, tracks });
      } catch {
        shelves.push({ id: shelf.id, title: shelf.title, subtitle: shelf.subtitle, tracks: [] });
      }
    }
  });
  await Promise.all(workers);
  const order = new Map(SHELVES.map((shelf, index) => [shelf.id, index]));
  shelves.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return shelves;
});

export const relatedTracks = createServerFn({ method: "POST" })
  .validator((input: { videoId: string }) => {
    const videoId = typeof input?.videoId === "string" ? input.videoId : "";
    if (!/^[\w-]{11}$/.test(videoId)) throw new Error("Faixa inválida.");
    return { videoId };
  })
  .handler(async ({ data }) => {
    const key = `next:${data.videoId}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.tracks;
    const json = await ytPost("next", { videoId: data.videoId });
    const tracks = collect(json)
      .filter((track) => track.id !== data.videoId)
      .slice(0, 12);
    if (tracks.length) cache.set(key, { at: Date.now(), tracks });
    return tracks;
  });
