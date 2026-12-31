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
  /** APK 1.1.2+: avisa que a faixa atual é do YouTube (para o PiP). */
  setYouTubePlaying?: (playing: boolean) => void;
};

declare global {
  interface Window {
    SintoniaNative?: SintoniaNativeBridge;
    /** Chamado pelo Android ao concluir o pedido de permissão de áudio. */
    __sintoniaPermissionResult?: (granted: boolean) => void;
    /** Chamado pelos botões da notificação: play|pause|next|prev. */
    __sintoniaNativeCommand?: (command: string) => void;
    /** Chamado pelo Android ao entrar/sair do PiP compacto (1.1.4+). */
    __sintoniaPipMode?: (on: boolean) => void;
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
    bridge.setYouTubePlaying?.(Boolean(track && playing && track.source === "youtube"));
  } catch {
    /* bridge antiga ou página saindo */
  }
}

// ------------------------------------------------------- segundo plano (YouTube)
//
// O embed oficial do YouTube pausa quando a página fica "hidden"
// (Page Visibility). Dentro do APK queremos o contrário: sair do app não
// pausa a música. A blindagem abaixo só é instalada quando a bridge nativa
// existe — no navegador comum nada muda.
//
// Limite honesto: o iframe do YouTube é cross-origin e tem o próprio
// document; sobrescrever o document da página principal não alcança o de
// dentro do iframe. Por isso a blindagem é combinada, no player, com
// retomada automática limitada e, no APK 1.1.2+, com Picture-in-Picture
// (a janela continua visível de verdade para o Android/Chromium).

let shieldInstalled = false;
let shieldArmed = false;
let realHiddenGetter: (() => boolean) | null = null;

/** Hidden real do navegador, mesmo com a blindagem instalada. */
export function realDocumentHidden(): boolean {
  if (typeof document === "undefined") return false;
  try {
    return realHiddenGetter ? realHiddenGetter.call(document) : document.hidden;
  } catch {
    return document.hidden;
  }
}

/** Arma a interceptação de blur só enquanto uma faixa do YouTube toca. */
export function armVisibilityShield(armed: boolean) {
  shieldArmed = armed;
}

export function installVisibilityShield() {
  if (shieldInstalled || typeof document === "undefined" || !isNativeApp()) return;
  shieldInstalled = true;
  try {
    const descriptor =
      Object.getOwnPropertyDescriptor(Document.prototype, "hidden") ??
      Object.getOwnPropertyDescriptor(document, "hidden");
    if (descriptor?.get) realHiddenGetter = descriptor.get as () => boolean;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
    Object.defineProperty(document, "webkitHidden", { configurable: true, get: () => false });
  } catch {
    /* WebView antigo sem suporte: segue sem blindagem */
  }
  const swallow = (event: Event) => {
    event.stopImmediatePropagation();
    event.stopPropagation();
  };
  // Captura, antes de qualquer listener da página/embed na página principal.
  document.addEventListener("visibilitychange", swallow, true);
  window.addEventListener("pagehide", swallow, true);
  document.addEventListener("freeze", swallow, true);
  // Blur só é engolido com faixa do YouTube tocando, para não quebrar
  // foco de inputs/botões no uso normal.
  window.addEventListener(
    "blur",
    (event) => {
      if (shieldArmed) swallow(event);
    },
    true,
  );
}
