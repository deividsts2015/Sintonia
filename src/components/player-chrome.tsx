import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ExternalLink,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Cover } from "@/components/cover";
import { LyricsPanel } from "@/components/lyrics-panel";
import { TrackRow } from "@/components/track-row";
import { useLibrary } from "@/lib/music/library";
import { bindHostElement, PlayerEngine, usePlayer } from "@/lib/music/player";
import { formatDuration } from "@/lib/music/types";

export function PlayerChrome() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const playing = usePlayer((s) => s.playing);
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const volume = usePlayer((s) => s.volume);
  const muted = usePlayer((s) => s.muted);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const expanded = usePlayer((s) => s.expanded);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const seekRatio = usePlayer((s) => s.seekRatio);
  const setVolume = usePlayer((s) => s.setVolume);
  const toggleMuted = usePlayer((s) => s.toggleMuted);
  const toggleShuffle = usePlayer((s) => s.toggleShuffle);
  const cycleRepeat = usePlayer((s) => s.cycleRepeat);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const removeAt = usePlayer((s) => s.removeAt);
  const liked = useLibrary((s) => (queue[index] ? s.likedIds.includes(queue[index].id) : false));
  const toggleLike = useLibrary((s) => s.toggleLike);
  const current = queue[index] ?? null;
  const [showLyrics, setShowLyrics] = useState(false);
  const canLyrics = !!current && !current.live && current.source !== "stream" && current.source !== "podcast";
  const lyricsOpen = expanded && showLyrics && canLyrics;
  const ratio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const inner = document.createElement("div");
    inner.style.width = "100%";
    inner.style.height = "100%";
    wrap.appendChild(inner);
    bindHostElement(inner);
    return () => {
      wrap.replaceChildren();
      bindHostElement(null);
    };
  }, []);

  const art = (
    <div
      className={`yt-slot overflow-hidden bg-surface-2 ${lyricsOpen ? "pointer-events-none opacity-0" : ""} ${
        !current
          ? "fixed top-0 left-0 z-0 size-px opacity-0"
          : expanded
            ? "fixed top-20 right-4 left-4 z-50 mx-auto aspect-video max-w-lg rounded-xl"
            : "mini-art"
      }`}
    >
      <div ref={wrapRef} className={`absolute inset-0 ${current?.source === "youtube" ? "" : "invisible"}`} />
      {current && (current.source !== "youtube" || !expanded) ? (
        <Cover track={current} className="pointer-events-none absolute inset-0 h-full w-full text-lg" />
      ) : null}
    </div>
  );

  return (
    <>
      <PlayerEngine />
      {art}
      {current ? (
        <div className="pip-card" aria-hidden="true">
          <Cover track={current} className="pip-card-cover" />
          <span className="pip-card-text">
            <span className="pip-card-title">{current.title}</span>
            <span className="pip-card-artist">{current.artist}</span>
          </span>
          {playing ? (
            <span className="eq pip-card-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          ) : null}
        </div>
      ) : null}
      <section
        className={
          current
            ? expanded
              ? "fixed inset-0 z-40 flex flex-col bg-bg"
              : "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-30 border-t border-border bg-surface md:inset-x-auto md:right-0 md:bottom-0 md:left-60"
            : "pointer-events-none fixed top-0 -left-96 z-30 h-16 w-64 overflow-hidden opacity-0"
        }
      >
        {current && expanded ? (
          <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">
            {current.thumbnail ? (
              <img
                src={current.thumbnail}
                alt=""
                className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-25 blur-3xl"
              />
            ) : null}
            <div className="relative mx-auto flex w-full max-w-lg flex-1 flex-col px-4 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-[calc(2rem+env(safe-area-inset-bottom,0px))]">
              <div className="flex h-16 items-center justify-between">
                <button
                  type="button"
                  aria-label="Fechar player"
                  onClick={() => setExpanded(false)}
                  className="grid size-11 place-items-center"
                >
                  <ChevronDown className="size-6" />
                </button>
                <p className="text-xs tracking-wide text-muted uppercase">Tocando agora</p>
                {canLyrics ? (
                  <button
                    type="button"
                    aria-label={showLyrics ? "Mostrar capa" : "Mostrar letra"}
                    aria-pressed={showLyrics}
                    onClick={() => setShowLyrics((v) => !v)}
                    className={`flex h-11 items-center gap-1.5 rounded-full border px-3 font-mono text-xs tracking-widest uppercase ${
                      showLyrics ? "border-primary text-primary" : "border-border text-muted"
                    }`}
                  >
                    <Mic2 className="size-4" />
                    Letra
                  </button>
                ) : (
                  <span className="size-11" />
                )}
              </div>
              {lyricsOpen && current ? (
                <LyricsPanel
                  track={current}
                  currentTime={currentTime}
                  duration={duration || current.durationSec || 0}
                  onSeek={(seconds) => {
                    const total = duration || current.durationSec || 0;
                    if (total > 0) seekRatio(Math.min(1, seconds / total));
                  }}
                />
              ) : (
                <div className={expanded ? "aspect-video w-full" : "hidden"} />
              )}
              <div className="mt-5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-3xl font-semibold tracking-tight text-fg">{current.title}</h2>
                  <p className="mt-1 text-sm text-muted">{current.artist}</p>
                </div>
                <button
                  type="button"
                  aria-label={liked ? "Remover das curtidas" : "Curtir"}
                  onClick={() => toggleLike(current)}
                  className={`mt-2 text-sm ${liked ? "text-primary" : "text-muted"}`}
                >
                  {liked ? "Curtida" : "Curtir"}
                </button>
              </div>
              {current.live ? (
                <div className="mt-5 flex items-center gap-2 text-sm text-primary">
                  <span className="eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="font-mono font-bold tracking-widest uppercase">Ao vivo</span>
                  <span className="text-muted tabular-nums">· {formatDuration(currentTime)} ouvindo</span>
                </div>
              ) : (
                <label className="mt-5 block">
                  <span className="sr-only">Posição</span>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    value={Math.round(ratio * 1000)}
                    onChange={(event) => seekRatio(Number(event.target.value) / 1000)}
                    className="w-full"
                  />
                  <span className="mt-1 flex justify-between text-xs text-muted tabular-nums">
                    <span>{formatDuration(currentTime)}</span>
                    <span>{formatDuration(duration || current.durationSec)}</span>
                  </span>
                </label>
              )}
              <div className="mt-2 flex items-center justify-center gap-2">
                <button type="button" aria-label="Aleatório" onClick={toggleShuffle} className={`grid size-11 place-items-center ${shuffle ? "text-primary" : "text-muted"}`}>
                  <Shuffle className="size-5" />
                </button>
                <button type="button" aria-label="Anterior" onClick={prev} className="grid size-12 place-items-center">
                  <SkipBack className="size-6" />
                </button>
                <button type="button" aria-label={playing ? "Pausar" : "Tocar"} onClick={toggle} className="grid size-16 place-items-center rounded-full bg-primary text-primary-fg">
                  {playing ? <Pause className="size-7" /> : <Play className="size-7" />}
                </button>
                <button type="button" aria-label="Próxima" onClick={next} className="grid size-12 place-items-center">
                  <SkipForward className="size-6" />
                </button>
                <button type="button" aria-label="Repetir" onClick={cycleRepeat} className={`grid size-11 place-items-center ${repeat === "off" ? "text-muted" : "text-primary"}`}>
                  {repeat === "one" ? <Repeat1 className="size-5" /> : <Repeat className="size-5" />}
                </button>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <button type="button" aria-label={muted || volume === 0 ? "Ativar som" : "Silenciar"} onClick={toggleMuted} className="grid size-11 place-items-center text-muted">
                  {muted || volume === 0 ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}
                </button>
                <input
                  aria-label="Volume"
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round((muted ? 0 : volume) * 100)}
                  onChange={(event) => setVolume(Number(event.target.value) / 100)}
                  className="w-full"
                />
              </div>
              {current.source === "youtube" ? (
                <a
                  href={`https://www.youtube.com/watch?v=${current.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 inline-flex items-center gap-2 text-sm text-muted"
                >
                  <ExternalLink className="size-4" />
                  Abrir no YouTube
                </a>
              ) : current.live ? (
                <p className="mt-3 text-sm text-muted">Rádio ao vivo. Pausar e tocar volta para o momento atual da transmissão.</p>
              ) : current.source === "podcast" ? (
                <p className="mt-3 text-sm text-muted">Episódio de podcast, direto do feed do programa.</p>
              ) : (
                <p className="mt-3 text-sm text-muted">Arquivo deste aparelho. Não passa pelo YouTube.</p>
              )}
              <div className="mt-6">
                <p className="mb-2 text-xs tracking-wide text-muted uppercase">Fila</p>
                {queue.map((track, at) => (
                  <div key={`${track.id}-${at}`} className="flex items-center">
                    <div className="min-w-0 flex-1">
                      <TrackRow track={track} queue={queue} />
                    </div>
                    <button type="button" aria-label="Tirar da fila" onClick={() => removeAt(at)} className="grid size-11 place-items-center text-muted">
                      <X className="size-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {current && !expanded ? (
          <div className="relative">
            <div className="absolute inset-x-0 top-0 h-0.5 bg-border">
              <div className="h-full bg-primary" style={{ width: `${current.live ? 100 : ratio * 100}%` }} />
            </div>
            <div className="flex items-center gap-3 px-3 py-2 md:px-4">
              <button type="button" onClick={() => setExpanded(true)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <span className="size-12 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-fg">{current.title}</span>
                  <span className="block truncate text-xs text-muted">{current.artist}</span>
                </span>
              </button>
              <button type="button" aria-label={playing ? "Pausar" : "Tocar"} onClick={toggle} className="grid size-11 place-items-center rounded-full bg-primary text-primary-fg">
                {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
              </button>
              <button type="button" aria-label="Próxima" onClick={next} className="hidden size-11 place-items-center sm:grid">
                <SkipForward className="size-5" />
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </>
  );
}
