import type { Track } from "@/lib/music/types";

/**
 * Ponte com o APK Android (WebView). No navegador comum `window.SintoniaNative`
 * não existe e tudo aqui vira no-op — a Biblioteca mantém o envio manual.
 */
export type SintoniaNativeBridge = {
  hasAudioPermission: () => boolean;
  requestAudioPermission: () => void;
  /** JSON: [{id,title,artist,album,durationMs}] ou "[]" sem permissão. */
  getDeviceTracks: () => string;
  setPlaybackState: (title: string, artist: string, playing: boolean) => void;
};

declare global {
  interface Window {
    SintoniaNative?: SintoniaNativeBridge;
    /** Chamado pelo Android ao concluir o pedido de permissão de áudio. */
    __sintoniaPermissionResult?: (granted: boolean) => void;
    /** Chamado pelos botões da notificação: play|pause|next|prev. */
    __sintoniaNativeCommand?: (command: string) => void;
  }
}

export function nativeBridge(): SintoniaNativeBridge | null {
  if (typeof window === "undefined") return null;
  return window.SintoniaNative ?? null;
}

export function isNativeApp(): boolean {
  return nativeBridge() !== null;
}

type DeviceTrackJson = {
  id: number | string;
  title?: string;
  artist?: string;
  album?: string;
  durationMs?: number;
};

export function loadDeviceTracks(): Track[] {
  const bridge = nativeBridge();
  if (!bridge) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(bridge.getDeviceTracks());
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const tracks: Track[] = [];
  for (const item of parsed as DeviceTrackJson[]) {
    const mediaId = String(item.id ?? "").replace(/[^0-9]/g, "");
    if (!mediaId) continue;
    tracks.push({
      id: `device:${mediaId}`,
      source: "device",
      title: item.title?.trim() || "Sem título",
      artist: item.artist?.trim() || "Artista desconhecido",
      album: item.album?.trim() || undefined,
      durationSec:
        typeof item.durationMs === "number" && item.durationMs > 0
          ? Math.round(item.durationMs / 1000)
          : null,
      thumbnail: "",
      // Same-origin de propósito: o Android intercepta este caminho em
      // shouldInterceptRequest e serve o arquivo do MediaStore (com Range),
      // sem CORS e sem a requisição sair para a rede/Vercel.
      url: `https://sintonia-liard.vercel.app/__device_audio/${mediaId}`,
    });
  }
  return tracks;
}

export function notifyNativePlayback(track: Track | null, playing: boolean) {
  const bridge = nativeBridge();
  if (!bridge) return;
  try {
    bridge.setPlaybackState(track?.title ?? "", track?.artist ?? "", Boolean(track && playing));
  } catch {
    /* bridge antiga ou página saindo */
  }
}
