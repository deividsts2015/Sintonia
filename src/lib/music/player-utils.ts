/** Lógica pura dos upgrades do player (timer, EQ, downloads) — testável. */

export const EQ_MIN_DB = -12;
export const EQ_MAX_DB = 12;

export type EqPreset = { id: string; label: string; bassDb: number; trebleDb: number };

export const EQ_PRESETS: EqPreset[] = [
  { id: "normal", label: "Normal", bassDb: 0, trebleDb: 0 },
  { id: "grave", label: "Grave+", bassDb: 8, trebleDb: 0 },
  { id: "agudo", label: "Agudo+", bassDb: 0, trebleDb: 8 },
  { id: "voz", label: "Voz", bassDb: -3, trebleDb: 5 },
  { id: "festa", label: "Festa", bassDb: 7, trebleDb: 5 },
];

export function clampDb(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(EQ_MIN_DB, Math.min(EQ_MAX_DB, Math.round(value)));
}

/** Compensação de ganho pra boost de grave/agudo não estourar (clip). */
export function eqGainCompensation(bassDb: number, trebleDb: number): number {
  const boost = Math.max(0, bassDb, trebleDb);
  return Math.max(0.5, 1 - boost / 30);
}

/** Fade-out do timer: 1 até faltar `fadeSec`, depois cai linear até 0. */
export function fadeFactorForRemaining(remainingSec: number, fadeSec = 10): number {
  if (!Number.isFinite(remainingSec)) return 1;
  if (remainingSec >= fadeSec) return 1;
  if (remainingSec <= 0) return 0;
  return remainingSec / fadeSec;
}

export function formatCountdown(totalSec: number): string {
  const s = Math.max(0, Math.ceil(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  return `${m}:${String(sec).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1).replace(".", ",")} MB`;
  return `${(mb / 1024).toFixed(2).replace(".", ",")} GB`;
}

export const MAX_DOWNLOAD_BYTES = 150 * 1024 * 1024;
