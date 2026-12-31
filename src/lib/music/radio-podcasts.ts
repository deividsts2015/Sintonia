import { createServerFn } from "@tanstack/react-start";
import type { Track } from "@/lib/music/types";

export type PodcastShow = {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  feedUrl: string;
  genre: string;
};

const UA = "Sintonia/1.0 (player pessoal; contato via GitHub deividsts2015)";

/* ---------------- Rádio (Radio Browser, pública e sem chave) ---------------- */

type RadioStation = {
  stationuuid?: string;
  name?: string;
  url_resolved?: string;
  favicon?: string;
  tags?: string;
  state?: string;
  codec?: string;
  bitrate?: number;
  hls?: number;
};

async function fetchRadio(params: URLSearchParams): Promise<Track[]> {
  const hosts = ["de1.api.radio-browser.info", "de2.api.radio-browser.info"];
  let lastError: unknown = null;
  for (const host of hosts) {
    try {
      const response = await fetch(`https://${host}/json/stations/search?${params.toString()}`, {
        headers: { "user-agent": UA, accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`radio-browser ${response.status}`);
      const rows = (await response.json()) as RadioStation[];
      const tracks: Track[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        const url = (row.url_resolved ?? "").trim();
        // Só HTTPS: stream http é bloqueado como mixed content no site/APK.
        if (!url.startsWith("https://")) continue;
        if (row.hls === 1) continue; // HLS não toca no <audio> da maioria dos navegadores
        if (/flv/i.test(row.codec ?? "")) continue;
        const name = (row.name ?? "").trim();
        if (!name || !row.stationuuid || seen.has(row.stationuuid)) continue;
        seen.add(row.stationuuid);
        const tags = (row.tags ?? "")
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 3)
          .join(" · ");
        const place = (row.state ?? "").trim();
        tracks.push({
          id: `radio:${row.stationuuid}`,
          source: "stream",
          title: name,
          artist: [place, tags].filter(Boolean).join(" — ") || "Rádio brasileira",
          durationSec: null,
          thumbnail: row.favicon?.startsWith("https://") ? row.favicon : "",
          url,
          live: true,
        });
      }
      return tracks;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("A lista de rádios não respondeu.");
}

export const searchRadio = createServerFn({ method: "POST" })
  .validator((input: { query?: string; tag?: string }) => ({
    query: typeof input?.query === "string" ? input.query.trim().slice(0, 80) : "",
    tag: typeof input?.tag === "string" ? input.tag.trim().toLowerCase().slice(0, 40) : "",
  }))
  .handler(async ({ data }) => {
    const params = new URLSearchParams({
      countrycode: "BR",
      hidebroken: "true",
      order: "votes",
      reverse: "true",
      limit: "80",
    });
    if (data.query) params.set("name", data.query);
    if (data.tag) params.set("tag", data.tag);
    const tracks = await fetchRadio(params);
    return tracks.slice(0, 50);
  });

/* ---------------- Podcasts (iTunes Search + feed RSS) ---------------- */

type ItunesRow = {
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  feedUrl?: string;
  primaryGenreName?: string;
};

export const searchPodcasts = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => {
    const query = typeof input?.query === "string" ? input.query.trim().slice(0, 100) : "";
    if (!query) throw new Error("Digite o nome do podcast.");
    return { query };
  })
  .handler(async ({ data }): Promise<PodcastShow[]> => {
    const params = new URLSearchParams({
      term: data.query,
      media: "podcast",
      entity: "podcast",
      country: "BR",
      lang: "pt_br",
      limit: "30",
    });
    const response = await fetch(`https://itunes.apple.com/search?${params.toString()}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error("A busca de podcasts não respondeu. Tente de novo.");
    const json = (await response.json()) as { results?: ItunesRow[] };
    const shows: PodcastShow[] = [];
    const seen = new Set<string>();
    for (const row of json.results ?? []) {
      const feedUrl = (row.feedUrl ?? "").trim();
      const title = (row.collectionName ?? "").trim();
      if (!feedUrl || !title || seen.has(feedUrl)) continue;
      seen.add(feedUrl);
      shows.push({
        id: String(row.collectionId ?? feedUrl),
        title,
        artist: (row.artistName ?? "").trim() || "Podcast",
        artwork: row.artworkUrl600 ?? row.artworkUrl100 ?? "",
        feedUrl,
        genre: (row.primaryGenreName ?? "").trim(),
      });
    }
    return shows;
  });

function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("Endereço do feed inválido.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Só aceito feed http/https.");
  }
  if (url.username || url.password) throw new Error("Feed com credenciais não é aceito.");
  const host = url.hostname.toLowerCase();
  const privateIp =
    /^(10\.|127\.|192\.168\.|169\.254\.|0\.)/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    host === "::1" ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80");
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || privateIp) {
    throw new Error("Esse endereço de feed não é público.");
  }
  return url;
}

async function fetchFeedText(rawUrl: string): Promise<string> {
  const url = assertPublicHttpUrl(rawUrl);
  const response = await fetch(url, {
    headers: {
      "user-agent": UA,
      accept: "application/rss+xml, application/xml, text/xml, */*",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("O feed do podcast não respondeu.");
  // Valida o destino final depois dos redirects também.
  assertPublicHttpUrl(response.url || rawUrl);
  const MAX = 3 * 1024 * 1024;
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (text.length > MAX) throw new Error("Feed grande demais.");
    return text;
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX) {
      await reader.cancel().catch(() => {});
      throw new Error("Feed grande demais.");
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(merged);
}

function decodeXml(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tagText(block: string, tag: string): string {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function attrOf(block: string, tag: string, attr: string): string {
  const match = block.match(new RegExp(`<${tag}\\b[^>]*\\b${attr}="([^"]*)"`, "i"));
  return match ? decodeXml(match[1]) : "";
}

function parseItunesDuration(raw: string): number | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.split(":").map((part) => Number(part));
  if (parts.some((part) => Number.isNaN(part))) return null;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return null;
}

function hashId(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

export const loadPodcastEpisodes = createServerFn({ method: "POST" })
  .validator((input: { feedUrl: string; showTitle?: string; artwork?: string }) => {
    const feedUrl = typeof input?.feedUrl === "string" ? input.feedUrl.trim().slice(0, 600) : "";
    if (!feedUrl) throw new Error("Podcast sem feed.");
    return {
      feedUrl,
      showTitle: typeof input?.showTitle === "string" ? input.showTitle.slice(0, 140) : "Podcast",
      artwork: typeof input?.artwork === "string" ? input.artwork.slice(0, 600) : "",
    };
  })
  .handler(async ({ data }): Promise<Track[]> => {
    const xml = await fetchFeedText(data.feedUrl);
    const channelImage = attrOf(xml.split(/<item[\s>]/i)[0] ?? "", "itunes:image", "href");
    const items = xml.split(/<item[\s>]/i).slice(1, 81);
    const episodes: Track[] = [];
    for (const rawItem of items) {
      const item = rawItem.split(/<\/item>/i)[0] ?? "";
      const title = tagText(item, "title");
      const enclosure = attrOf(item, "enclosure", "url");
      if (!title || !enclosure) continue;
      // Só HTTPS: episódio http é bloqueado como mixed content no site/APK.
      if (!enclosure.startsWith("https://")) continue;
      const image = attrOf(item, "itunes:image", "href") || channelImage || data.artwork;
      episodes.push({
        id: `pod:${hashId(enclosure)}`,
        source: "podcast",
        title,
        artist: data.showTitle,
        durationSec: parseItunesDuration(tagText(item, "itunes:duration")),
        thumbnail: image.startsWith("https://") ? image : data.artwork,
        url: enclosure,
      });
      if (episodes.length >= 60) break;
    }
    if (!episodes.length) throw new Error("Não achei episódios tocáveis nesse feed.");
    return episodes;
  });
