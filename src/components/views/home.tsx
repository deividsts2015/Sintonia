import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { CardRow, SectionTitle, TrackSkeleton } from "@/components/track-row";
import { useLibrary } from "@/lib/music/library";
import { useNav } from "@/lib/music/nav";
import { loadHome } from "@/lib/music/youtube";
import { QUICK_QUERIES, type HomeShelf } from "@/lib/music/types";

let memory: HomeShelf[] | null = null;
let memoryVersion = 0;
const HOME_VERSION = 3;

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function HomeView() {
  const go = useNav((s) => s.go);
  const recentIds = useLibrary((s) => s.recentIds);
  const tracks = useLibrary((s) => s.tracks);
  const recents = recentIds.map((id) => tracks[id]).filter((track) => Boolean(track));
  const [shelves, setShelves] = useState<HomeShelf[] | null>(memory);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (memory && memoryVersion === HOME_VERSION) return;
    let live = true;
    loadHome()
      .then((next) => {
        memory = next;
        memoryVersion = HOME_VERSION;
        if (live) setShelves(next);
      })
      .catch((reason: unknown) => {
        if (!live) return;
        setError(reason instanceof Error ? reason.message : "Não carreguei as prateleiras.");
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl overflow-x-hidden px-4 pt-4 pb-36 md:px-8 md:pt-8">
      <p className="text-sm text-muted">{greeting()}</p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">Sua trilha</h1>
      <button
        type="button"
        onClick={() => go({ name: "search" })}
        className="mt-4 flex w-full items-center gap-3 rounded-full bg-surface px-4 py-3 text-left text-sm text-muted"
      >
        <Search className="size-4" />
        Buscar música ou artista
      </button>

      <div className="mt-5 flex w-full min-w-0 max-w-full gap-2 overflow-x-auto pb-1">
        {QUICK_QUERIES.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => go({ name: "search", query: item.query })}
            className="shrink-0 rounded-full border border-border px-4 py-2 text-sm text-fg"
          >
            {item.label}
          </button>
        ))}
      </div>

      {recents.length > 0 ? (
        <section className="mt-8">
          <SectionTitle title="Continuar ouvindo" subtitle="As últimas que passaram por aqui" />
          <CardRow tracks={recents} />
        </section>
      ) : null}

      {error ? (
        <div className="mt-8 rounded-lg border border-border bg-surface p-4">
          <p className="text-sm text-fg">{error}</p>
          <button
            type="button"
            className="mt-3 rounded-full bg-primary px-4 py-2 text-sm text-primary-fg"
            onClick={() => {
              memory = null;
              memoryVersion = 0;
              setError(null);
              setShelves(null);
              loadHome()
                .then((next) => {
                  memory = next;
                  memoryVersion = HOME_VERSION;
                  setShelves(next);
                })
                .catch((reason: unknown) => {
                  setError(reason instanceof Error ? reason.message : "Não carreguei as prateleiras.");
                });
            }}
          >
            Tentar de novo
          </button>
        </div>
      ) : null}

      {!shelves && !error
        ? Array.from({ length: 3 }, (_, index) => (
            <section key={index} className="mt-8">
              <div className="mb-3 h-8 w-40 rounded-full bg-surface-2" />
              <div className="flex gap-4">
                {Array.from({ length: 4 }, (__, card) => (
                  <div key={card} className="w-36 shrink-0 sm:w-40">
                    <div className="aspect-square rounded-lg bg-surface-2" />
                    <TrackSkeleton />
                  </div>
                ))}
              </div>
            </section>
          ))
        : null}

      {shelves?.map((shelf) => (
        <section key={shelf.id} className="mt-8">
          <SectionTitle title={shelf.title} subtitle={shelf.subtitle} />
          <CardRow tracks={shelf.tracks} />
        </section>
      ))}
    </div>
  );
}
