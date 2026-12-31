export type TrackSource = "youtube" | "local" | "stream" | "podcast" | "device" | "audius" | "archive";

/** Selo da fonte mostrado nos resultados de busca. */
export const SOURCE_LABEL: Partial<Record<TrackSource, string>> = {
  youtube: "YouTube",
  audius: "Audius",
  archive: "Archive",
  podcast: "Podcast",
};

export type Track = {
  id: string;
  source: TrackSource;
  title: string;
  artist: string;
  durationSec: number | null;
  thumbnail: string;
  album?: string;
  /** URL direta de áudio (rádio, podcast ou música do aparelho via APK). */
  url?: string;
  /** true para rádio ao vivo: sem seek, duração infinita. */
  live?: boolean;
};

export type HomeShelf = {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
};

export const QUICK_QUERIES = [
  { label: "Sertanejo", query: "sertanejo 2026 oficial" },
  { label: "Funk", query: "funk brasileiro 2026" },
  { label: "Pagode", query: "pagode 2026" },
  { label: "MPB", query: "mpb melhores" },
  { label: "Pop", query: "pop hits 2026 official music video" },
  { label: "Lo-fi", query: "lofi hip hop beats" },
  { label: "Rock", query: "rock classicos melhores" },
  { label: "Eletrônica", query: "electronic dance music 2026" },
] as const;

export function formatDuration(total: number | null | undefined): string {
  if (total == null || !Number.isFinite(total) || total < 0) return "0:00";
  const s = Math.floor(total);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}
