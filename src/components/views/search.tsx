import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { SectionTitle, TrackRow, TrackSkeleton } from "@/components/track-row";
import { useNav } from "@/lib/music/nav";
import { searchArchive, searchAudius } from "@/lib/music/online-sources";
import { usePlayer } from "@/lib/music/player";
import { searchTracks } from "@/lib/music/youtube";
import { QUICK_QUERIES, type Track } from "@/lib/music/types";

const STORAGE_KEY = "sintonia-searches";

type SourceId = "youtube" | "audius" | "archive";
type Filter = "all" | SourceId;

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Tudo" },
  { id: "youtube", label: "YouTube" },
  { id: "audius", label: "Audius" },
  { id: "archive", label: "Archive" },
];

const SOURCE_META: Record<SourceId, { title: string; hint: string; empty: string }> = {
  youtube: {
    title: "YouTube",
    hint: "catálogo completo",
    empty: "Nenhum vídeo de música encontrado.",
  },
  audius: {
    title: "Audius",
    hint: "áudio direto · toca em segundo plano",
    empty: "Nada no Audius para essa busca.",
  },
  archive: {
    title: "Internet Archive",
    hint: "áudio direto · toca em segundo plano",
    empty: "Nada tocável no Archive para essa busca.",
  },
};

type SourceState = { tracks: Track[] | null; loading: boolean; error: string | null };

const IDLE: SourceState = { tracks: null, loading: false, error: null };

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
  const [filter, setFilter] = useState<Filter>("all");
  const [recents, setRecents] = useState<string[]>([]);
  const [sources, setSources] = useState<Record<SourceId, SourceState>>({
    youtube: IDLE,
    audius: IDLE,
    archive: IDLE,
  });

  useEffect(() => {
    setRecents(readRecents());
  }, []);

  useEffect(() => {
    if (preset) setDraft(preset);
  }, [preset]);

  useEffect(() => {
    const query = draft.trim();
    if (!query) {
      setSources({ youtube: IDLE, audius: IDLE, archive: IDLE });
      return;
    }
    let live = true;
    const patch = (id: SourceId, state: Partial<SourceState>) => {
      if (!live) return;
      setSources((prev) => ({ ...prev, [id]: { ...prev[id], ...state } }));
    };
    const timer = setTimeout(() => {
      const jobs: [SourceId, Promise<Track[]>][] = [
        ["youtube", searchTracks({ data: { query } })],
        ["audius", searchAudius({ data: { query } })],
        ["archive", searchArchive({ data: { query } })],
      ];
      for (const [id] of jobs) patch(id, { loading: true, error: null });
      let anyHit = false;
      for (const [id, job] of jobs) {
        job
          .then((rows) => {
            if (rows.length && !anyHit) {
              anyHit = true;
              setRecents(writeRecent(query));
            }
            patch(id, { tracks: rows, loading: false, error: null });
          })
          .catch((reason: unknown) => {
            patch(id, {
              tracks: [],
              loading: false,
              error: reason instanceof Error ? reason.message : "Essa fonte não respondeu.",
            });
          });
      }
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft]);

  const searching = draft.trim().length > 0;
  const visible: SourceId[] = filter === "all" ? ["youtube", "audius", "archive"] : [filter];

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <SectionTitle
        title="Buscar"
        subtitle="YouTube, Audius e Internet Archive — Audius e Archive tocam em segundo plano, sem janelinha"
      />
      <label className="flex items-center gap-3 rounded-full border border-border bg-surface px-4 py-3">
        <Search className="size-5 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Música, artista ou verso"
          className="w-full bg-transparent text-base text-fg outline-none placeholder:text-muted"
        />
      </label>

      <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm ${
              filter === item.id ? "bg-primary text-primary-fg" : "bg-surface-2 text-fg"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!searching ? (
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

      {searching
        ? visible.map((id) => {
            const state = sources[id];
            const meta = SOURCE_META[id];
            return (
              <section key={id} className="mt-7">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <p className="text-sm font-semibold text-fg">
                    {meta.title} <span className="font-normal text-muted">· {meta.hint}</span>
                  </p>
                  {state.tracks && state.tracks.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => playTrack(state.tracks![0], state.tracks!)}
                      className="shrink-0 rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
                    >
                      Tocar tudo
                    </button>
                  ) : null}
                </div>
                {state.loading ? (
                  <div>
                    {Array.from({ length: 3 }, (_, index) => (
                      <TrackSkeleton key={index} />
                    ))}
                  </div>
                ) : state.error ? (
                  <p className="text-sm text-danger">{state.error}</p>
                ) : state.tracks && state.tracks.length === 0 ? (
                  <p className="text-sm text-muted">{meta.empty}</p>
                ) : state.tracks ? (
                  state.tracks.map((track) => <TrackRow key={track.id} track={track} queue={state.tracks!} />)
                ) : null}
              </section>
            );
          })
        : null}
    </div>
  );
}
