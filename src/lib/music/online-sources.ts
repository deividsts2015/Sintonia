import { createServerFn } from "@tanstack/react-start";
import type { Track } from "@/lib/music/types";

const UA = "Sintonia/1.0 (player pessoal; contato via GitHub deividsts2015)";

/* ------------- Audius (API pública, sem chave) ------------- */
/* Áudio direto: toca no <audio>, segundo plano só com notificação. */

type AudiusRow = {
  id?: string;
  title?: string;
  duration?: number;
  genre?: string;
  is_streamable?: boolean;
  is_unlisted?: boolean;
  artwork?: { "150x150"?: string; "480x480"?: string; "1000x1000"?: string } | null;
  user?: { name?: string; handle?: string } | null;
};

const AUDIUS_HOSTS = [
  "https://discoveryprovider.audius.co",
  "https://discoveryprovider2.audius.co",
  "https://discoveryprovider3.audius.co",
];

export const searchAudius = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => {
    const query = typeof input?.query === "string" ? input.query.trim().slice(0, 100) : "";
    if (!query) throw new Error("Digite o que procurar no Audius.");
    return { query };
  })
  .handler(async ({ data }): Promise<Track[]> => {
    let lastError: unknown = null;
    for (const host of AUDIUS_HOSTS) {
      try {
        const params = new URLSearchParams({ query: data.query, app_name: "Sintonia" });
        const response = await fetch(`${host}/v1/tracks/search?${params.toString()}`, {
          headers: { "user-agent": UA, accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`audius ${response.status}`);
        const json = (await response.json()) as { data?: AudiusRow[] };
        const tracks: Track[] = [];
        const seen = new Set<string>();
        for (const row of json.data ?? []) {
          const id = (row.id ?? "").trim();
          const title = (row.title ?? "").trim();
          if (!id || !title || seen.has(id)) continue;
          if (row.is_streamable === false || row.is_unlisted) continue;
          seen.add(id);
          tracks.push({
            id: `audius:${id}`,
            source: "audius",
            title,
            artist: row.user?.name?.trim() || row.user?.handle?.trim() || "Audius",
            durationSec: typeof row.duration === "number" && row.duration > 0 ? row.duration : null,
            thumbnail: row.artwork?.["480x480"] ?? row.artwork?.["150x150"] ?? "",
            album: row.genre?.trim() || undefined,
            url: `${host}/v1/tracks/${encodeURIComponent(id)}/stream?app_name=Sintonia`,
          });
          if (tracks.length >= 20) break;
        }
        return tracks;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error ? new Error("O Audius não respondeu. Tente de novo.") : new Error("O Audius não respondeu.");
  });

/* ------------- Internet Archive (advancedsearch + metadata) ------------- */

type ArchiveDoc = {
  identifier?: string;
  title?: string;
  creator?: string | string[];
  downloads?: number;
};

type ArchiveFile = {
  name?: string;
  format?: string;
  size?: string;
  length?: string;
  title?: string;
  creator?: string;
  artist?: string;
};

const AUDIO_EXT = /\.(mp3|ogg|oga|m4a|aac|opus|wav)$/i;
const MAX_SECONDS = 2 * 3600;
const MAX_BYTES = 200 * 1024 * 1024;

function pickAudioFile(files: ArchiveFile[]): { file: ArchiveFile; seconds: number | null } | null {
  let best: { file: ArchiveFile; seconds: number | null; score: number } | null = null;
  for (const file of files) {
    const name = file.name ?? "";
    if (!AUDIO_EXT.test(name)) continue;
    if (/(_sample|preview|64kb|_vbr\.mp3$)/i.test(name) && /\.mp3$/i.test(name) === false) continue;
    const seconds = file.length ? Number(file.length) : null;
    const size = file.size ? Number(file.size) : null;
    if (seconds != null && Number.isFinite(seconds) && (seconds < 20 || seconds > MAX_SECONDS)) continue;
    if (size != null && Number.isFinite(size) && size > MAX_BYTES) continue;
    // Prefere mp3/ogg/m4a (toca em todo navegador), depois o resto.
    let score = /\.mp3$/i.test(name) ? 3 : /\.(ogg|oga|m4a)$/i.test(name) ? 2 : 1;
    if (/vbr mp3|mp3/i.test(file.format ?? "")) score += 1;
    if (!best || score > best.score) {
      best = { file, seconds: seconds != null && Number.isFinite(seconds) ? seconds : null, score };
    }
  }
  return best ? { file: best.file, seconds: best.seconds } : null;
}

async function archiveTrack(doc: ArchiveDoc): Promise<Track | null> {
  const identifier = (doc.identifier ?? "").trim();
  if (!identifier) return null;
  try {
    const response = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { files?: ArchiveFile[] };
    const picked = pickAudioFile(json.files ?? []);
    if (!picked?.file.name) return null;
    const creator = Array.isArray(doc.creator) ? doc.creator[0] : doc.creator;
    return {
      id: `archive:${identifier}`,
      source: "archive",
      title: picked.file.title?.trim() || doc.title?.trim() || identifier,
      artist: picked.file.artist?.trim() || picked.file.creator?.trim() || creator?.trim() || "Internet Archive",
      durationSec: picked.seconds,
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
      album: doc.title?.trim() || undefined,
      url: `https://archive.org/download/${encodeURIComponent(identifier)}/${picked.file.name
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
    };
  } catch {
    return null;
  }
}

export const searchArchive = createServerFn({ method: "POST" })
  .validator((input: { query: string }) => {
    const query = typeof input?.query === "string" ? input.query.trim().slice(0, 100) : "";
    if (!query) throw new Error("Digite o que procurar no Internet Archive.");
    return { query };
  })
  .handler(async ({ data }): Promise<Track[]> => {
    const params = new URLSearchParams({
      q: `(${data.query}) AND mediatype:audio`,
      rows: "14",
      page: "1",
      output: "json",
    });
    params.append("fl[]", "identifier");
    params.append("fl[]", "title");
    params.append("fl[]", "creator");
    params.append("fl[]", "downloads");
    params.append("sort[]", "downloads desc");
    const response = await fetch(`https://archive.org/advancedsearch.php?${params.toString()}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error("O Internet Archive não respondeu. Tente de novo.");
    const json = (await response.json()) as { response?: { docs?: ArchiveDoc[] } };
    const docs = (json.response?.docs ?? []).slice(0, 12);
    const settled = await Promise.all(docs.map((doc) => archiveTrack(doc)));
    const tracks: Track[] = [];
    const seen = new Set<string>();
    for (const track of settled) {
      if (!track || seen.has(track.id)) continue;
      seen.add(track.id);
      tracks.push(track);
      if (tracks.length >= 12) break;
    }
    return tracks;
  });
