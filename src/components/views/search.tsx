import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { SectionTitle, TrackRow, TrackSkeleton } from "@/components/track-row";
import { useNav } from "@/lib/music/nav";
import { usePlayer } from "@/lib/music/player";
import { searchTracks } from "@/lib/music/youtube";
import { QUICK_QUERIES, type Track } from "@/lib/music/types";

const STORAGE_KEY = "sintonia-searches";

function readRecents(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

function writeRecent(query: string) {
  const next = [query, ...readRecents().filter((item) => item !== query)].slice(0, 8);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function SearchView() {
  const view = useNav((s) => s.view);
  const preset = view.name === "search" ? (view.query ?? "") : "";
  const playTrack = usePlayer((s) => s.playTrack);
  const [draft, setDraft] = useState(preset);
  const [recents, setRecents] = useState<string[]>([]);
  const [results, setResults] = useState<Track[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRecents(readRecents());
  }, []);

  useEffect(() => {
    if (preset) setDraft(preset);
  }, [preset]);

  useEffect(() => {
    const query = draft.trim();
    if (!query) {
      setResults(null);
      setError(null);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      searchTracks({ data: { query } })
        .then((rows) => {
          if (!live) return;
          setResults(rows);
          setError(null);
          if (rows.length) setRecents(writeRecent(query));
        })
        .catch((reason: unknown) => {
          if (!live) return;
          setResults([]);
          setError(reason instanceof Error ? reason.message : "A busca falhou.");
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <SectionTitle title="Buscar" subtitle="Puxa clipes e áudios direto do YouTube" />
      <label className="flex items-center gap-3 rounded-full border border-border bg-surface px-4 py-3">
        <Search className="size-5 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Música, artista ou verso"
          className="w-full bg-transparent text-base text-fg outline-none placeholder:text-muted"
        />
      </label>

      {!draft.trim() ? (
        <div className="mt-8">
          {recents.length > 0 ? (
            <>
              <p className="mb-2 text-xs tracking-wide text-muted uppercase">Recentes</p>
              <div className="mb-6 flex flex-wrap gap-2">
                {recents.map((query) => (
                  <button
                    key={query}
                    type="button"
                    onClick={() => setDraft(query)}
                    className="rounded-full bg-surface-2 px-4 py-2 text-sm text-fg"
                  >
                    {query}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <p className="mb-2 text-xs tracking-wide text-muted uppercase">Explorar</p>
          <div className="flex flex-wrap gap-2">
            {QUICK_QUERIES.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => setDraft(item.query)}
                className="rounded-full border border-border px-4 py-2 text-sm text-fg"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="mt-6">
          {Array.from({ length: 6 }, (_, index) => (
            <TrackSkeleton key={index} />
          ))}
        </div>
      ) : null}

      {error ? <p className="mt-6 text-sm text-danger">{error}</p> : null}

      {results && !loading ? (
        <div className="mt-6">
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {results.length ? `${results.length} faixas no YouTube` : "Nenhum vídeo de música encontrado."}
            </p>
            {results.length ? (
              <button
                type="button"
                onClick={() => playTrack(results[0], results)}
                className="rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
              >
                Tocar tudo
              </button>
            ) : null}
          </div>
          {results.map((track) => (
            <TrackRow key={track.id} track={track} queue={results} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
