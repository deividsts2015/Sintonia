import { create } from "zustand";
import { toast } from "sonner";
import { useLibrary } from "@/lib/music/library";
import { deleteAudioFile, saveDownloadBlob } from "@/lib/music/local-db";
import { formatBytes, MAX_DOWNLOAD_BYTES } from "@/lib/music/player-utils";
import type { Track } from "@/lib/music/types";

/**
 * Downloads offline DENTRO do app: Audius/Archive/podcast viram blob no
 * IndexedDB e tocam sem internet (Biblioteca > Baixadas). YouTube nunca:
 * sem download de faixa do YouTube. CORS da fonte pode impedir alguns
 * downloads — nesse caso erro em pt-BR e a faixa segue tocando online.
 */

export type DownloadProgress = { received: number; total: number | null };

type DownloadsState = {
  progress: Record<string, DownloadProgress>;
};

export const useDownloads = create<DownloadsState>(() => ({ progress: {} }));

function setProgress(id: string, value: DownloadProgress | null) {
  useDownloads.setState((s) => {
    const progress = { ...s.progress };
    if (value) progress[id] = value;
    else delete progress[id];
    return { progress };
  });
}

export function isDownloadable(track: Track): boolean {
  return (
    Boolean(track.url) &&
    !track.live &&
    (track.source === "audius" || track.source === "archive" || track.source === "podcast")
  );
}

export async function downloadOffline(track: Track): Promise<void> {
  if (!isDownloadable(track) || !track.url) return;
  const library = useLibrary.getState();
  if (library.downloadedIds.includes(track.id)) {
    toast.message("Essa faixa já está baixada no app.");
    return;
  }
  if (useDownloads.getState().progress[track.id]) return;
  setProgress(track.id, { received: 0, total: null });
  toast.message(`Baixando “${track.title}” pro app…`);
  try {
    // Aviso de espaço: se o armazenamento já está quase cheio, avisa antes.
    try {
      const estimate = await navigator.storage?.estimate?.();
      if (estimate?.quota && estimate.usage != null && estimate.usage / estimate.quota > 0.85) {
        toast.message("Armazenamento quase cheio: o download pode falhar por falta de espaço.");
      }
    } catch {
      /* estimate opcional */
    }
    const response = await fetch(track.url);
    if (!response.ok) throw new Error(`http-${response.status}`);
    const totalHeader = Number(response.headers.get("content-length"));
    const total = Number.isFinite(totalHeader) && totalHeader > 0 ? totalHeader : null;
    if (total && total > MAX_DOWNLOAD_BYTES) {
      throw new Error("too-large");
    }
    let blob: Blob;
    if (response.body) {
      const reader = response.body.getReader();
      const chunks: BlobPart[] = [];
      let received = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          received += value.byteLength;
          if (received > MAX_DOWNLOAD_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new Error("too-large");
          }
          chunks.push(value);
          setProgress(track.id, { received, total });
        }
      }
      blob = new Blob(chunks, { type: response.headers.get("content-type") ?? "audio/mpeg" });
    } else {
      blob = await response.blob();
      if (blob.size > MAX_DOWNLOAD_BYTES) throw new Error("too-large");
    }
    if (blob.size === 0) throw new Error("empty");
    await saveDownloadBlob(track.id, blob);
    useLibrary.getState().addDownloaded(track, blob.size);
    toast.success(`Baixada no app (${formatBytes(blob.size)}). Biblioteca > Baixadas.`);
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : "";
    if (message === "too-large") {
      toast.error(`Arquivo maior que ${formatBytes(MAX_DOWNLOAD_BYTES)}: não baixei pra não lotar o aparelho.`);
    } else if (reason instanceof DOMException && reason.name === "QuotaExceededError") {
      toast.error("Sem espaço no aparelho pra guardar esse download. Apague downloads antigos na Biblioteca.");
    } else {
      toast.error(
        "Não consegui baixar essa faixa (a fonte pode bloquear download direto). Ela continua tocando online.",
      );
    }
  } finally {
    setProgress(track.id, null);
  }
}

export async function removeDownload(track: Track): Promise<void> {
  await deleteAudioFile(track.id).catch(() => undefined);
  useLibrary.getState().removeDownloaded(track.id);
  toast.message("Download removido do app.");
}
