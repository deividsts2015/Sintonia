import { useEffect, useRef } from "react";
import { create } from "zustand";
import { toast } from "sonner";
import { ensureEqGraph, isEqSafeTrack } from "@/lib/music/equalizer";
import { useLibrary } from "@/lib/music/library";
import { fadeFactorForRemaining } from "@/lib/music/player-utils";
import { loadAudioUrl } from "@/lib/music/local-db";
import {
  armVisibilityShield,
  installVisibilityShield,
  isNativeApp,
  notifyNativePlayback,
  realDocumentHidden,
} from "@/lib/music/native";
import { relatedTracks } from "@/lib/music/youtube";
import type { Track } from "@/lib/music/types";

export type RepeatMode = "off" | "all" | "one";

/** Timer pra dormir: minutos (com horário-alvo) ou fim da faixa atual. */
export type SleepTimer = { mode: "minutes"; endsAt: number } | { mode: "track" };

type PlayerState = {
  queue: Track[];
  index: number;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  expanded: boolean;
  sleepTimer: SleepTimer | null;
  sleepRemainingSec: number | null;
  setSleepTimer: (timer: SleepTimer | null) => void;
  playTrack: (track: Track, queue?: Track[]) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seekRatio: (ratio: number) => void;
  setVolume: (volume: number) => void;
  toggleMuted: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  enqueue: (track: Track) => void;
  removeAt: (index: number) => void;
  setExpanded: (expanded: boolean) => void;
};

type YTPlayer = {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  setVolume: (volume: number) => void;
  getCurrentTime: () => number;
  getPlayerState?: () => number;
  getDuration: () => number;
  getVideoData?: () => { video_id?: string };
  destroy?: () => void;
};

type YTEvent = { data: number; target: YTPlayer };

declare global {
  interface Window {
    YT?: { Player: new (el: HTMLElement, opts: unknown) => YTPlayer };
    onYouTubeIframeAPIReady?: () => void;
  }
}

// Dois elementos: o do EQ só recebe fontes seguras pro WebAudio
// (blob local/baixada, arquivo do aparelho same-origin); o direto toca
// streams cross-origin sem grafo, pra nunca serem silenciados por taint.
let plainEl: HTMLAudioElement | null = null;
let eqEl: HTMLAudioElement | null = null;
let fadeFactor = 1;

function isDownloaded(track: Track): boolean {
  return useLibrary.getState().downloadedIds.includes(track.id);
}

function elementFor(track: Track | null | undefined): HTMLAudioElement | null {
  if (!track) return plainEl;
  return isEqSafeTrack(track, useLibrary.getState().downloadedIds) ? eqEl : plainEl;
}

function activeEl(): HTMLAudioElement | null {
  return elementFor(currentTrack());
}

function pauseAudioElements(except?: HTMLAudioElement | null) {
  if (plainEl && plainEl !== except) plainEl.pause();
  if (eqEl && eqEl !== except) eqEl.pause();
}
let yt: YTPlayer | null = null;
let hostEl: HTMLDivElement | null = null;
let scriptRequested = false;
let errorStreak = 0;
let generation = 0;
// Intenção do usuário, separada do estado que o embed reporta: se o
// YouTube pausar sozinho ao minimizar, `playing` continua true (UI e
// notificação seguem) e tentamos retomar; pausa do usuário zera isto.
let wantPlaying = false;
let resumeAttempts = 0;
let resumeTimer: ReturnType<typeof setTimeout> | null = null;
const RESUME_DELAYS_MS = [300, 1000, 2500, 5000, 9000, 15000];

function isAudioSource(track: Track | null | undefined): boolean {
  return Boolean(track && track.source !== "youtube");
}

function currentTrack(): Track | null {
  const { queue, index } = usePlayer.getState();
  return queue[index] ?? null;
}

function cancelResume() {
  if (resumeTimer) clearTimeout(resumeTimer);
  resumeTimer = null;
}

function scheduleYouTubeResume() {
  if (!isNativeApp() || !wantPlaying || resumeTimer) return;
  const track = currentTrack();
  if (!track || track.source !== "youtube") return;
  if (resumeAttempts >= RESUME_DELAYS_MS.length) {
    // O embed impôs a pausa mesmo assim: aceita e reflete na UI/serviço.
    wantPlaying = false;
    armVisibilityShield(false);
    usePlayer.setState({ playing: false });
    return;
  }
  const delay = RESUME_DELAYS_MS[resumeAttempts];
  resumeAttempts += 1;
  const trackId = track.id;
  resumeTimer = setTimeout(() => {
    resumeTimer = null;
    const now = currentTrack();
    if (!wantPlaying || !now || now.id !== trackId || now.source !== "youtube") return;
    try {
      yt?.playVideo();
    } catch {
      /* player ainda não pronto */
    }
    // Se continuar pausado, o onStateChange/watchdog agenda a próxima.
    scheduleYouTubeResume();
  }, delay);
}

function applyVolume() {
  const { volume, muted } = usePlayer.getState();
  const level = (muted ? 0 : volume) * fadeFactor;
  yt?.setVolume(Math.round(level * 100));
  if (plainEl) plainEl.volume = level;
  if (eqEl) eqEl.volume = level;
}

function setFade(factor: number) {
  const next = Math.max(0, Math.min(1, factor));
  if (Math.abs(next - fadeFactor) < 0.01 && next !== 0 && next !== 1) return;
  fadeFactor = next;
  applyVolume();
}

/** Pausa imposta pelo timer: igual pausa do usuário, sem retomada. */
function expireSleepTimer() {
  wantPlaying = false;
  cancelResume();
  armVisibilityShield(false);
  try {
    yt?.pauseVideo();
  } catch {
    /* player ainda não pronto */
  }
  pauseAudioElements();
  usePlayer.setState({ playing: false, sleepTimer: null, sleepRemainingSec: null });
  setFade(1);
  toast.message("Timer pra dormir: pausei a música. Bons sonhos.");
}

/**
 * Confere o timer por horário-alvo (timestamp), não por contagem de
 * intervalos: se a página for estrangulada/congelada em segundo plano,
 * ao acordar ele percebe que venceu e pausa. Limite honesto: se o
 * sistema congelar a página de vez (tela apagada por muito tempo fora
 * do APK), a pausa só acontece quando o JS voltar a rodar.
 */
function checkSleepTimer() {
  const { sleepTimer, playing, duration, currentTime } = usePlayer.getState();
  if (!sleepTimer) return;
  if (sleepTimer.mode === "minutes") {
    const remaining = (sleepTimer.endsAt - Date.now()) / 1000;
    usePlayer.setState({ sleepRemainingSec: Math.max(0, remaining) });
    if (remaining <= 0) {
      if (playing) expireSleepTimer();
      else usePlayer.setState({ sleepTimer: null, sleepRemainingSec: null });
      return;
    }
    setFade(playing ? fadeFactorForRemaining(remaining) : 1);
    return;
  }
  // Fim da faixa: fade nos últimos 10s dela (rádio ao vivo não tem fim).
  const track = currentTrack();
  if (!track || track.live || duration <= 0) {
    setFade(1);
    return;
  }
  const remaining = duration - currentTime;
  setFade(playing ? fadeFactorForRemaining(remaining) : 1);
}

function waitForHost(): Promise<void> {
  if (hostEl || yt) return Promise.resolve();
  return new Promise((resolve) => {
    const started = Date.now();
    const timer = setInterval(() => {
      if (hostEl || yt || Date.now() - started > 2500) {
        clearInterval(timer);
        resolve();
      }
    }, 40);
  });
}

function handleEnded() {
  if (usePlayer.getState().sleepTimer?.mode === "track") {
    expireSleepTimer();
    return;
  }
  if (usePlayer.getState().repeat === "one") {
    const track = currentTrack();
    const el = elementFor(track);
    if (track && isAudioSource(track) && !track.live && el) {
      el.currentTime = 0;
      void el.play();
    } else {
      yt?.seekTo(0, true);
      yt?.playVideo();
    }
    return;
  }
  usePlayer.getState().next();
}

function ensureYt(videoId: string) {
  installVisibilityShield();
  armVisibilityShield(true);
  const boot = () => {
    if (!hostEl || !window.YT?.Player) return;
    if (!yt) {
      const node = hostEl;
      yt = new window.YT.Player(node, {
        videoId,
        playerVars: {
          autoplay: 1,
          rel: 0,
          modestbranding: 1,
          playsinline: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: (ev: YTEvent) => {
            applyVolume();
            if (usePlayer.getState().playing) ev.target.playVideo();
          },
          onStateChange: (ev: YTEvent) => {
            const track = currentTrack();
            if (!track || track.source !== "youtube") return;
            const playingId = ev.target.getVideoData?.().video_id;
            if (playingId && playingId !== track.id) return;
            if (ev.data === 1) {
              errorStreak = 0;
              resumeAttempts = 0;
              cancelResume();
              usePlayer.setState({ playing: true });
            } else if (ev.data === 2) {
              if (wantPlaying && isNativeApp()) {
                // Pausa imposta (minimizou/tela apagou), não do usuário:
                // mantém playing=true e tenta retomar com limite.
                scheduleYouTubeResume();
              } else {
                usePlayer.setState({ playing: false });
              }
            } else if (ev.data === 0) {
              handleEnded();
            }
          },
          onError: () => {
            errorStreak += 1;
            if (errorStreak >= 3) {
              wantPlaying = false;
              armVisibilityShield(false);
              usePlayer.setState({ playing: false });
              toast.error("Não consegui tocar as próximas faixas.");
              return;
            }
            toast.error("Esse vídeo não toca embutido. Pulando.");
            usePlayer.getState().next();
          },
        },
      });
      return;
    }
    yt.loadVideoById(videoId);
    applyVolume();
  };

  if (window.YT?.Player) {
    boot();
    return;
  }
  const previous = window.onYouTubeIframeAPIReady;
  window.onYouTubeIframeAPIReady = () => {
    previous?.();
    boot();
  };
  if (!scriptRequested) {
    scriptRequested = true;
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    document.body.appendChild(script);
  }
}

async function startPlayback(track: Track) {
  const gen = ++generation;
  useLibrary.getState().remember(track);
  useLibrary.getState().touchRecent(track);
  if (isAudioSource(track)) {
    armVisibilityShield(false);
    cancelResume();
    try {
      yt?.pauseVideo();
    } catch {
      /* player ainda não pronto */
    }
    const downloaded = isDownloaded(track);
    let url =
      track.source === "local" || downloaded ? await loadAudioUrl(track.id) : track.url;
    if (!url && downloaded) url = track.url; // blob sumiu: volta pro online
    if (gen !== generation) return;
    // Elemento pelo que vai tocar de verdade: blob/same-origin vai pro EQ;
    // fallback online de uma baixada (blob sumiu) vai pro direto, nunca
    // pro grafo (cross-origin sem CORS silenciaria).
    const el = url && (url.startsWith("blob:") || track.source === "device") ? eqEl : plainEl;
    if (!url || !el) {
      toast.error(
        track.source === "local" || track.source === "device"
          ? "Não achei esse arquivo neste aparelho."
          : "Essa estação/episódio não tem endereço de áudio válido.",
      );
      usePlayer.setState({ playing: false });
      return;
    }
    if (!url.startsWith("https://") && !url.startsWith("blob:")) {
      toast.error("Esse áudio só existe em endereço inseguro (http) e o navegador bloqueia.");
      usePlayer.setState({ playing: false });
      return;
    }
    pauseAudioElements(el);
    if (el === eqEl) ensureEqGraph(el);
    el.src = url;
    // load() explícito: garante nova seleção de recurso ao trocar de faixa
    // (inclusive retry da mesma faixa do aparelho após um erro).
    el.load();
    applyVolume();
    try {
      await el.play();
      if (gen === generation) usePlayer.setState({ playing: true });
    } catch {
      if (gen === generation) {
        usePlayer.setState({ playing: false });
        toast.error(
          track.live
            ? "Não consegui conectar nessa rádio agora. Tente outra estação."
            : "Não consegui tocar esse áudio. Toque em play para tentar de novo.",
        );
      }
    }
    return;
  }
  pauseAudioElements();
  await waitForHost();
  await new Promise((resolve) => {
    requestAnimationFrame(() => resolve(null));
  });
  if (gen !== generation) return;
  ensureYt(track.id);
}

function armQueue(track: Track, queue: Track[] | undefined) {
  wantPlaying = true;
  resumeAttempts = 0;
  cancelResume();
  const list = queue && queue.length > 0 ? queue : [track];
  const index = Math.max(
    0,
    list.findIndex((item) => item.id === track.id),
  );
  const chosen = list[index] ?? track;
  usePlayer.setState({
    queue: list,
    index,
    playing: true,
    currentTime: 0,
    duration: chosen.durationSec ?? 0,
  });
  void startPlayback(chosen);
}

export const usePlayer = create<PlayerState>((set, get) => ({
  queue: [],
  index: 0,
  playing: false,
  currentTime: 0,
  duration: 0,
  volume: 0.9,
  muted: false,
  shuffle: false,
  repeat: "off",
  expanded: false,
  sleepTimer: null,
  sleepRemainingSec: null,
  setSleepTimer: (timer) => {
    setFade(1);
    set({
      sleepTimer: timer,
      sleepRemainingSec:
        timer?.mode === "minutes" ? Math.max(0, (timer.endsAt - Date.now()) / 1000) : null,
    });
  },
  playTrack: (track, queue) => {
    const current = currentTrack();
    if (current?.id === track.id) {
      get().toggle();
      return;
    }
    errorStreak = 0;
    armQueue(track, queue);
  },
  toggle: () => {
    const track = currentTrack();
    if (!track) return;
    if (get().playing) {
      // Pausa do usuário: nenhuma retomada automática depois disto.
      wantPlaying = false;
      cancelResume();
      armVisibilityShield(false);
      if (track.source === "youtube") yt?.pauseVideo();
      else pauseAudioElements();
      set({ playing: false });
      return;
    }
    wantPlaying = true;
    resumeAttempts = 0;
    if (track.source === "youtube") armVisibilityShield(true);
    set({ playing: true });
    if (track.source === "youtube") {
      if (yt) yt.playVideo();
      else void startPlayback(track);
    } else if (track.live && track.url && plainEl) {
      // Volta para a borda do ao vivo em vez de retomar do buffer velho.
      pauseAudioElements(plainEl);
      plainEl.src = track.url;
      plainEl.load();
      applyVolume();
      void plainEl.play().catch(() => set({ playing: false }));
    } else if (eqEl?.src || plainEl?.src) {
      const el = elementFor(track)?.src ? elementFor(track) : eqEl?.src ? eqEl : plainEl;
      if (el && el === eqEl) ensureEqGraph(el);
      void el?.play().catch(() => set({ playing: false }));
    } else {
      void startPlayback(track);
    }
  },
  next: () => {
    const { queue, index, repeat } = get();
    if (queue.length === 0) return;
    wantPlaying = true;
    resumeAttempts = 0;
    cancelResume();
    if (index < queue.length - 1) {
      const track = queue[index + 1];
      set({ index: index + 1, currentTime: 0, playing: true, duration: track.durationSec ?? 0 });
      void startPlayback(track);
      return;
    }
    if (repeat === "all") {
      const track = queue[0];
      set({ index: 0, currentTime: 0, playing: true, duration: track.durationSec ?? 0 });
      void startPlayback(track);
      return;
    }
    const current = queue[index];
    if (current?.source === "youtube") {
      void relatedTracks({ data: { videoId: current.id } })
        .then((more) => {
          const fresh = more.filter((track) => !queue.some((item) => item.id === track.id));
          if (!fresh.length) {
            wantPlaying = false;
            armVisibilityShield(false);
            set({ playing: false });
            return;
          }
          const track = fresh[0];
          for (const item of fresh) useLibrary.getState().remember(item);
          set({
            queue: [...queue, ...fresh].slice(0, 60),
            index: index + 1,
            playing: true,
            currentTime: 0,
            duration: track.durationSec ?? 0,
          });
          void startPlayback(track);
        })
        .catch(() => {
          wantPlaying = false;
          armVisibilityShield(false);
          set({ playing: false });
        });
      return;
    }
    wantPlaying = false;
    armVisibilityShield(false);
    pauseAudioElements();
    set({ playing: false });
  },
  prev: () => {
    const { currentTime, index, queue } = get();
    const current = queue[index];
    if (current?.live && index === 0) return;
    if (!current?.live && (currentTime > 3 || index === 0)) {
      get().seekRatio(0);
      const track = currentTrack();
      if (track && get().playing) {
        if (track.source === "youtube") yt?.playVideo();
        else void activeEl()?.play();
      }
      return;
    }
    const track = queue[index - 1];
    wantPlaying = true;
    resumeAttempts = 0;
    cancelResume();
    set({ index: index - 1, currentTime: 0, playing: true, duration: track.durationSec ?? 0 });
    void startPlayback(track);
  },
  seekRatio: (ratio) => {
    if (currentTrack()?.live) return;
    const duration = get().duration;
    const time = Math.max(0, Math.min(1, ratio)) * (duration || 0);
    set({ currentTime: time });
    const track = currentTrack();
    if (!track) return;
    if (track.source === "youtube") yt?.seekTo(time, true);
    else if (activeEl()) activeEl()!.currentTime = time;
  },
  setVolume: (volume) => {
    const next = Math.max(0, Math.min(1, volume));
    set({ volume: next, muted: false });
    applyVolume();
  },
  toggleMuted: () => {
    set({ muted: !get().muted });
    applyVolume();
  },
  toggleShuffle: () => {
    const { shuffle, queue, index } = get();
    if (shuffle) {
      set({ shuffle: false });
      return;
    }
    const current = queue[index];
    const rest = queue.filter((_, i) => i !== index);
    for (let i = rest.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [rest[i], rest[j]] = [rest[j], rest[i]];
    }
    set({ shuffle: true, queue: current ? [current, ...rest] : rest, index: current ? 0 : index });
  },
  cycleRepeat: () => {
    const order: RepeatMode[] = ["off", "all", "one"];
    const i = order.indexOf(get().repeat);
    set({ repeat: order[(i + 1) % order.length] });
  },
  enqueue: (track) => {
    useLibrary.getState().remember(track);
    const { queue, index } = get();
    if (queue.length === 0) {
      armQueue(track, [track]);
      return;
    }
    if (queue.some((item) => item.id === track.id)) {
      toast.message("Essa faixa já está na fila.");
      return;
    }
    const next = [...queue];
    next.splice(index + 1, 0, track);
    set({ queue: next });
    toast.success("Entrou na fila.");
  },
  removeAt: (at) => {
    const { queue, index } = get();
    if (!queue[at]) return;
    const next = queue.filter((_, i) => i !== at);
    let nextIndex = index;
    if (at < index) nextIndex = index - 1;
    if (at === index) {
      nextIndex = Math.min(at, next.length - 1);
      set({ queue: next, index: Math.max(0, nextIndex), currentTime: 0 });
      const track = next[nextIndex];
      if (track) void startPlayback(track);
      else set({ playing: false, queue: [], index: 0 });
      return;
    }
    set({ queue: next, index: nextIndex });
  },
  setExpanded: (expanded) => set({ expanded }),
}));

export function bindAudioElement(node: HTMLAudioElement | null, kind: "plain" | "eq" = "plain") {
  if (kind === "eq") eqEl = node;
  else plainEl = node;
  if (!node) return;
  node.volume = usePlayer.getState().volume;
  node.onended = () => {
    const track = currentTrack();
    if (track && isAudioSource(track) && !track.live && elementFor(track) === node) handleEnded();
  };
  node.onerror = () => {
    const track = currentTrack();
    if (!track || !isAudioSource(track) || elementFor(track) !== node || !usePlayer.getState().playing) return;
    usePlayer.setState({ playing: false });
    toast.error(
      track.live
        ? "A rádio caiu ou não respondeu. Tente outra estação."
        : "Esse áudio não carregou. Tente de novo ou pule para o próximo.",
    );
  };
  node.ontimeupdate = () => {
    const track = currentTrack();
    if (!track || !isAudioSource(track) || elementFor(track) !== node) return;
    if (track.live) {
      usePlayer.setState({ currentTime: node.currentTime || 0, duration: 0 });
      return;
    }
    usePlayer.setState({
      currentTime: node.currentTime || 0,
      duration: Number.isFinite(node.duration) && node.duration > 0 ? node.duration : track.durationSec ?? 0,
    });
  };
}

export function bindHostElement(node: HTMLDivElement | null) {
  hostEl = node;
}

function syncExternalPlayback() {
  const track = currentTrack();
  const playing = usePlayer.getState().playing;
  notifyNativePlayback(track, playing);
  if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
    try {
      navigator.mediaSession.metadata = track
        ? new MediaMetadata({
            title: track.title,
            artist: track.artist,
            album: track.album ?? "Sintonia",
            artwork: track.thumbnail ? [{ src: track.thumbnail }] : [],
          })
        : null;
      navigator.mediaSession.playbackState = track ? (playing ? "playing" : "paused") : "none";
    } catch {
      /* Media Session indisponível neste navegador */
    }
  }
}

export function PlayerEngine() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const eqAudioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    installVisibilityShield();
    bindAudioElement(audioRef.current, "plain");
    bindAudioElement(eqAudioRef.current, "eq");
    // Botões da notificação do APK chamam esta função.
    // PiP compacto do APK: só alterna uma classe no <html>; nada é
    // desmontado, o iframe do YouTube continua montado e tocando atrás
    // do cartão mínimo (ver .sintonia-pip em styles.css).
    window.__sintoniaPipMode = (on: boolean) => {
      document.documentElement.classList.toggle("sintonia-pip", Boolean(on));
    };
    window.__sintoniaNativeCommand = (command: string) => {
      const player = usePlayer.getState();
      if (command === "play" && !player.playing) player.toggle();
      else if (command === "pause" && player.playing) player.toggle();
      else if (command === "next") player.next();
      else if (command === "prev") player.prev();
    };
    if ("mediaSession" in navigator) {
      try {
        navigator.mediaSession.setActionHandler("play", () => {
          if (!usePlayer.getState().playing) usePlayer.getState().toggle();
        });
        navigator.mediaSession.setActionHandler("pause", () => {
          if (usePlayer.getState().playing) usePlayer.getState().toggle();
        });
        navigator.mediaSession.setActionHandler("nexttrack", () => usePlayer.getState().next());
        navigator.mediaSession.setActionHandler("previoustrack", () => usePlayer.getState().prev());
      } catch {
        /* handlers opcionais */
      }
    }
    let lastKey = "";
    const unsubscribe = usePlayer.subscribe((state) => {
      const track = state.queue[state.index] ?? null;
      const key = `${track?.id ?? ""}|${state.playing}`;
      if (key !== lastKey) {
        lastKey = key;
        syncExternalPlayback();
      }
    });
    syncExternalPlayback();
    const onVisible = () => checkSleepTimer();
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(() => {
      checkSleepTimer();
      const track = currentTrack();
      if (!track || track.source !== "youtube" || !yt || !usePlayer.getState().playing) return;
      // Watchdog: embed pausado com o app minimizado e o usuário querendo
      // tocar -> retomada limitada (o timer pode ser estrangulado oculto,
      // por isso ele complementa o onStateChange, não substitui).
      if (wantPlaying && isNativeApp() && realDocumentHidden()) {
        try {
          if (yt.getPlayerState?.() === 2) scheduleYouTubeResume();
        } catch {
          /* player ainda não pronto */
        }
      }
      const duration = yt.getDuration?.() || 0;
      const currentTime = yt.getCurrentTime?.() || 0;
      if (duration > 0) usePlayer.setState({ currentTime, duration });
    }, 500);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
      delete window.__sintoniaNativeCommand;
      delete window.__sintoniaPipMode;
      document.documentElement.classList.remove("sintonia-pip");
      bindAudioElement(null, "plain");
      bindAudioElement(null, "eq");
    };
  }, []);

  return (
    <>
      <audio ref={audioRef} preload="auto" className="hidden" />
      <audio ref={eqAudioRef} preload="auto" className="hidden" />
    </>
  );
}
