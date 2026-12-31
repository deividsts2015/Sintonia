import { useEffect, useState } from "react";
import { ArrowLeft, Download, Podcast, Search } from "lucide-react";
import { toast } from "sonner";
import { SectionTitle, TrackRow, TrackSkeleton } from "@/components/track-row";
import {
  loadPodcastEpisodes,
  searchPodcasts,
  type PodcastShow,
} from "@/lib/music/radio-podcasts";
import type { Track } from "@/lib/music/types";

const CATEGORIES = ["Brasil", "Comédia", "Notícias", "Esporte", "True crime", "Negócios", "Tecnologia", "História"];

async function downloadEpisode(track: Track) {
  if (!track.url) return;
  const fileName = `${track.title.replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 80) || "episodio"}.mp3`;
  toast.message("Baixando episódio… arquivos grandes podem demorar.");
  try {
    const response = await fetch(track.url);
    if (!response.ok) throw new Error("download falhou");
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
    toast.success("Download iniciado.");
  } catch {
    // CORS ou rede: abre o arquivo direto do feed, o navegador baixa/abre por lá.
    window.open(track.url, "_blank", "noopener,noreferrer");
    toast.message("Abri o arquivo do episódio em outra aba para baixar.");
  }
}

export function PodcastsView() {
  const [draft, setDraft] = useState("Brasil");
  const [shows, setShows] = useState<PodcastShow[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [selected, setSelected] = useState<PodcastShow | null>(null);
  const [episodes, setEpisodes] = useState<Track[] | null>(null);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const [episodesError, setEpisodesError] = useState<string | null>(null);

  useEffect(() => {
    const query = draft.trim();
    if (!query) {
      setShows(null);
      setLoading(false);
      setError(null);
      return;
    }
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      searchPodcasts({ data: { query } })
        .then((rows) => {
          if (!live) return;
          setShows(rows);
          setError(null);
        })
        .catch(() => {
          if (!live) return;
          setShows([]);
          setError("Não consegui buscar podcasts agora. Confira a internet e tente de novo.");
        })
        .finally(() => {
          if (live) setLoading(false);
        });
    }, 450);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [draft, reloadKey]);

  useEffect(() => {
    if (!selected) return;
    let live = true;
    setEpisodes(null);
    setEpisodesError(null);
    setEpisodesLoading(true);
    loadPodcastEpisodes({
      data: { feedUrl: selected.feedUrl, showTitle: selected.title, artwork: selected.artwork },
    })
      .then((rows) => {
        if (live) setEpisodes(rows);
      })
      .catch((reason: unknown) => {
        if (!live) return;
        setEpisodes([]);
        setEpisodesError(
          reason instanceof Error ? reason.message : "Não consegui abrir os episódios desse podcast.",
        );
      })
      .finally(() => {
        if (live) setEpisodesLoading(false);
      });
    return () => {
      live = false;
    };
  }, [selected]);

  if (selected) {
    return (
      <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className="mb-4 flex items-center gap-2 text-sm text-primary"
        >
          <ArrowLeft className="size-4" /> Voltar aos podcasts
        </button>
        <div className="flex items-start gap-4">
          {selected.artwork ? (
            <img src={selected.artwork} alt="" className="size-24 shrink-0 rounded-xl object-cover" />
          ) : (
            <span className="grid size-24 shrink-0 place-items-center rounded-xl bg-surface-2 text-primary">
              <Podcast className="size-8" />
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-xl font-semibold tracking-tight text-fg">{selected.title}</h2>
            <p className="mt-1 text-sm text-muted">{selected.artist}</p>
            {selected.genre ? <p className="mt-1 text-xs text-muted">{selected.genre}</p> : null}
          </div>
        </div>

        <p className="mt-6 mb-2 text-xs tracking-wide text-muted uppercase">Episódios</p>
        {episodesLoading ? (
          <div>
            {Array.from({ length: 6 }, (_, index) => (
              <TrackSkeleton key={index} />
            ))}
          </div>
        ) : null}
        {episodesError && !episodesLoading ? (
          <p className="mt-4 text-sm text-danger">{episodesError}</p>
        ) : null}
        {episodes && !episodesLoading ? (
          episodes.length ? (
            episodes.map((episode) => (
              <div key={episode.id} className="flex items-center">
                <div className="min-w-0 flex-1">
                  <TrackRow track={episode} queue={episodes} />
                </div>
                <button
                  type="button"
                  aria-label={`Baixar ${episode.title}`}
                  title="Baixar episódio"
                  onClick={() => void downloadEpisode(episode)}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-primary"
                >
                  <Download className="size-4" />
                </button>
              </div>
            ))
          ) : (
            <p className="mt-4 text-sm text-muted">Nenhum episódio tocável nesse podcast agora.</p>
          )
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <SectionTitle title="Podcasts" subtitle="Busque, ouça e baixe episódios" />
      <label className="flex items-center gap-3 rounded-full border border-border bg-surface px-4 py-3">
        <Search className="size-5 shrink-0 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Nome do podcast ou tema"
          className="w-full bg-transparent text-base text-fg outline-none placeholder:text-muted"
        />
      </label>

      <div className="mt-4 flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((category) => (
          <button
            key={category}
            type="button"
            onClick={() => setDraft(category)}
            className={`shrink-0 rounded-full border px-4 py-2 text-sm ${
              draft.trim().toLowerCase() === category.toLowerCase()
                ? "border-primary bg-primary font-medium text-primary-fg"
                : "border-border text-fg"
            }`}
          >
            {category}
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
          <p className="text-sm text-danger">{error}</p>
          <button
            type="button"
            onClick={() => setReloadKey((key) => key + 1)}
            className="mt-3 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
          >
            Tentar de novo
          </button>
        </div>
      ) : null}

      {shows && !loading && !error ? (
        <div className="mt-6">
          <p className="mb-3 text-sm text-muted">
            {shows.length ? `${shows.length} podcasts` : "Nenhum podcast encontrado. Tente outro nome ou tema."}
          </p>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {shows.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => setSelected(show)}
                className="min-w-0 text-left"
              >
                {show.artwork ? (
                  <img
                    src={show.artwork}
                    alt=""
                    loading="lazy"
                    className="aspect-square w-full rounded-xl object-cover"
                  />
                ) : (
                  <span className="grid aspect-square w-full place-items-center rounded-xl bg-surface-2 text-primary">
                    <Podcast className="size-8" />
                  </span>
                )}
                <span className="mt-2 line-clamp-2 block text-sm font-medium text-fg">{show.title}</span>
                <span className="mt-0.5 block truncate text-xs text-muted">{show.artist}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
