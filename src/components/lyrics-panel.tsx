import { useEffect, useMemo, useRef, useState } from "react";
import { Mic2 } from "lucide-react";
import { getLyrics, type LyricsResult } from "@/lib/music/lyrics";
import type { Track } from "@/lib/music/types";

/* Cache da sessão: reabrir a letra da mesma faixa não repete a chamada. */
const cache = new Map<string, LyricsResult | null>();

type State =
  | { kind: "loading" }
  | { kind: "error" }
  | { kind: "done"; lyrics: LyricsResult | null };

export function LyricsPanel({
  track,
  currentTime,
  duration,
  onSeek,
}: {
  track: Track;
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
}) {
  const key = `${track.id}|${track.title}|${track.artist}`;
  const [state, setState] = useState<State>(() =>
    cache.has(key) ? { kind: "done", lyrics: cache.get(key) ?? null } : { kind: "loading" },
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const manualUntilRef = useRef(0);

  useEffect(() => {
    if (cache.has(key)) {
      setState({ kind: "done", lyrics: cache.get(key) ?? null });
      return;
    }
    let alive = true;
    setState({ kind: "loading" });
    getLyrics({
      data: { title: track.title, artist: track.artist, durationSec: track.durationSec },
    })
      .then((lyrics) => {
        cache.set(key, lyrics);
        if (alive) setState({ kind: "done", lyrics });
      })
      .catch(() => {
        if (alive) setState({ kind: "error" });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const synced = state.kind === "done" ? state.lyrics?.synced : null;
  const activeIndex = useMemo(() => {
    if (!synced?.length) return -1;
    let index = -1;
    for (let i = 0; i < synced.length; i += 1) {
      if (synced[i].time <= currentTime + 0.15) index = i;
      else break;
    }
    return index;
  }, [synced, currentTime]);

  useEffect(() => {
    if (activeIndex < 0) return;
    if (Date.now() < manualUntilRef.current) return;
    const container = scrollRef.current;
    const line = lineRefs.current[activeIndex];
    if (!container || !line) return;
    const target = line.offsetTop - container.clientHeight / 2 + line.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, target), behavior: "smooth" });
  }, [activeIndex]);

  const shell =
    "flex h-[52dvh] w-full flex-col overflow-hidden rounded-xl border border-border bg-surface/80 backdrop-blur";

  if (state.kind === "loading") {
    return (
      <div className={`${shell} items-center justify-center gap-3 text-muted`}>
        <Mic2 className="size-6 animate-pulse text-primary" />
        <p className="font-mono text-sm tracking-widest uppercase">Buscando a letra…</p>
      </div>
    );
  }
  if (state.kind === "error" || !state.lyrics || (!state.lyrics.synced && !state.lyrics.plain)) {
    return (
      <div className={`${shell} items-center justify-center gap-2 px-6 text-center`}>
        <Mic2 className="size-6 text-muted" />
        <p className="text-sm text-fg">Letra não encontrada pra essa música.</p>
        <p className="text-xs text-muted">
          {state.kind === "error"
            ? "A fonte de letras não respondeu. Tenta de novo daqui a pouco."
            : "Nem toda faixa tem letra no acervo — segue o som. 🎧"}
        </p>
      </div>
    );
  }

  const { lyrics } = state;
  if (!lyrics.synced) {
    return (
      <div className={shell}>
        <p className="border-b border-border px-4 py-2 font-mono text-[11px] tracking-widest text-muted uppercase">
          Letra sem sincronia
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {lyrics.plain?.split("\n").map((line, i) => (
            <p key={i} className="min-h-6 text-base leading-6 text-fg/90">
              {line || "\u00a0"}
            </p>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className={shell}>
      <div
        ref={scrollRef}
        onTouchMove={() => {
          manualUntilRef.current = Date.now() + 4000;
        }}
        onWheel={() => {
          manualUntilRef.current = Date.now() + 4000;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-[18dvh]"
      >
        {lyrics.synced.map((line, i) => {
          const active = i === activeIndex;
          const past = i < activeIndex;
          return (
            <button
              key={`${line.time}-${i}`}
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              type="button"
              disabled={!duration}
              onClick={() => onSeek(line.time)}
              className={`block w-full py-1.5 text-left text-xl leading-snug font-semibold transition-all duration-300 ${
                active
                  ? "text-primary [text-shadow:0_0_18px_rgba(0,255,136,0.55)]"
                  : past
                    ? "text-muted/50"
                    : "text-fg/70"
              }`}
            >
              {line.text || "♪"}
            </button>
          );
        })}
      </div>
      <p className="border-t border-border px-4 py-2 text-center font-mono text-[11px] tracking-widest text-muted uppercase">
        Toque numa linha pra pular pra ela
      </p>
    </div>
  );
}
