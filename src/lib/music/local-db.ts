import type { Track } from "@/lib/music/types";

const DB_NAME = "sintonia";
const STORE = "audio";
const MAX_BYTES = 40 * 1024 * 1024;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Não abri o armazenamento local."));
  });
}

function readDuration(file: File): Promise<number | null> {
  const url = URL.createObjectURL(file);
  return new Promise((resolve) => {
    const audio = document.createElement("audio");
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const d = audio.duration;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(d) ? d : null);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    audio.src = url;
  });
}

export async function saveAudioFile(file: File): Promise<Track> {
  if (!file.type.startsWith("audio/") && !/\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i.test(file.name)) {
    throw new Error("Envie um arquivo de áudio.");
  }
  if (file.size > MAX_BYTES) throw new Error("Arquivo maior que 40 MB.");
  const id = `local:${crypto.randomUUID()}`;
  const base = file.name.replace(/\.[^.]+$/, "").replace(/[_]+/g, " ").trim() || "Faixa local";
  const split = base.match(/^(.{1,80}?)\s+[-–—]\s+(.{1,120})$/);
  const artist = split ? split[1].trim() : "No aparelho";
  const title = split ? split[2].trim() : base;
  const durationSec = await readDuration(file);
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar."));
  });
  db.close();
  return { id, source: "local", title, artist, durationSec, thumbnail: "" };
}

/** Salva um blob baixado (Audius/Archive/podcast) sob o id da faixa. */
export async function saveDownloadBlob(id: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao salvar o download."));
    tx.onabort = () => reject(tx.error ?? new Error("Download interrompido ao salvar."));
  });
  db.close();
  const cached = urls.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    urls.delete(id);
  }
}

const urls = new Map<string, string>();

export async function loadAudioUrl(id: string): Promise<string | null> {
  const cached = urls.get(id);
  if (cached) return cached;
  const db = await openDb();
  const blob = await new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(id);
    req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Falha ao ler."));
  });
  db.close();
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

export async function deleteAudioFile(id: string): Promise<void> {
  const cached = urls.get(id);
  if (cached) {
    URL.revokeObjectURL(cached);
    urls.delete(id);
  }
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Falha ao apagar."));
  });
  db.close();
}
