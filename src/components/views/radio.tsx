import { useCallback, useEffect, useState } from "react";
import { Radio, Search } from "lucide-react";
import { SectionTitle, TrackRow, TrackSkeleton } from "@/components/track-row";
import { searchRadio } from "@/lib/music/radio-podcasts";
import type { Track } from "@/lib/music/types";

const GENRES: { label: string; tag: string }[] = [
  { label: "Todas", tag: "" },
  { label: "Sertanejo", tag: "sertanejo" },
  { label: "Funk", tag: "funk" },
  { label: "Pagode", tag: "pagode" },
  { label: "MPB", tag: "mpb" },
  { label: "Rock", tag: "rock" },
  { label: "Pop", tag: "pop" },
  { label: "Notícias", tag: "news" },
  { label: "Esporte", tag: "sports" },
  { label: "Jazz", tag: "jazz" },
  { label: "Gospel", tag: "gospel" },
  { label: "Anos 80", tag: "80s" },
];

export function RadioView() {
  const [draft, setDraft] = useState("");
  const [tag, setTag] = useState("");
  const [stations, setStations] = useState<Track[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    let live = true;
    setLoading(true);
    const timer = setTimeout(
      () => {
        searchRadio({ data: { query: draft.trim(), tag } })
          .then((rows) => {
            if (!live) return;
            setStations(rows);
            setError(null);
          })
          .catch(() => {
            if (!live) return;
            setStations([]);
            setError("Não consegui carregar as rádios agora. Confira a internet e tente de novo.");
          })
          .finally(() => {
            if (live) setLoading(false);
          });
      },
      draft.trim() ? 450 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft, tag, reloadKey]);

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <SectionTitle title="Rádio" subtitle="Estações brasileiras ao vivo, direto no player" />
      <label className="flex items-center gap-3 rounded-full border border-border bg-surface px-4 py-3">
        <Search className="size-5 shrink-0 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Nome da rádio ou da cidade"
          className="w-full bg-transparent text-base text-fg outline-none placeholder:text-muted"
        />
      </label>

      <div className="mt-4 flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
        {GENRES.map((genre) => (
          <button
            key={genre.label}
            type="button"
            onClick={() => setTag(genre.tag)}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm ${
              tag === genre.tag
                ? "border-primary bg-primary font-medium text-primary-fg"
                : "border-border text-fg"
            }`}
          >
            {genre.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="mt-6">
          {Array.from({ length: 6 }, (_, index) => (
            <TrackSkeleton key={index} />
          ))}
        </div>
      ) : null}

      {error && !loading ? (
        <div className="mt-8 rounded-xl border border-border bg-surface p-4">
          <p className="flex items-center gap-2 text-sm text-danger">
            <Radio className="size-4" /> {error}
          </p>
          <button
            type="button"
            onClick={load}
            className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
          >
            Tentar de novo
          </button>
        </div>
      ) : null}

      {stations && !loading && !error ? (
        <div className="mt-6">
          <p className="mb-3 text-sm text-muted">
            {stations.length
              ? `${stations.length} estações · toque para ouvir ao vivo`
              : "Nenhuma estação encontrada com esse nome/gênero. Tente outro termo."}
          </p>
          {stations.map((station) => (
            <TrackRow key={station.id} track={station} queue={stations} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
