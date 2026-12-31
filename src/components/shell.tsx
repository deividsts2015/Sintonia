import { Disc3, House, Library, Podcast, Radio, Search } from "lucide-react";
import { Toaster } from "sonner";
import { InstallApp } from "@/components/install-app";
import { PlayerChrome } from "@/components/player-chrome";
import { HomeView } from "@/components/views/home";
import { LibraryView, PlaylistView } from "@/components/views/library";
import { SearchView } from "@/components/views/search";
import { RadioView } from "@/components/views/radio";
import { PodcastsView } from "@/components/views/podcasts";
import { useLibrary } from "@/lib/music/library";
import { useNav, type AppView } from "@/lib/music/nav";
import { usePlayer } from "@/lib/music/player";
import { useEffect } from "react";

const NAV: { view: AppView; label: string; icon: typeof House }[] = [
  { view: { name: "home" }, label: "Início", icon: House },
  { view: { name: "search" }, label: "Buscar", icon: Search },
  { view: { name: "radio" }, label: "Rádio", icon: Radio },
  { view: { name: "podcasts" }, label: "Podcasts", icon: Podcast },
  { view: { name: "library" }, label: "Biblioteca", icon: Library },
];

function sameView(a: AppView, b: AppView) {
  if (a.name !== b.name) return false;
  if (a.name === "playlist" && b.name === "playlist") return a.id === b.id;
  return a.name !== "playlist";
}

export function AppShell() {
  const view = useNav((s) => s.view);
  const go = useNav((s) => s.go);
  const playlists = useLibrary((s) => s.playlists);
  const expanded = usePlayer((s) => s.expanded);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      if (typing) return;
      if (event.code === "Space") {
        event.preventDefault();
        toggle();
      } else if (event.code === "ArrowRight" && event.shiftKey) next();
      else if (event.code === "ArrowLeft" && event.shiftKey) prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle, next, prev]);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <aside className="fixed top-0 bottom-16 left-0 z-20 hidden w-60 flex-col bg-surface px-3 py-5 md:flex">
        <div className="mb-6 flex items-center gap-2 px-3">
          <Disc3 className="size-5 text-primary" />
          <span className="font-mono text-lg font-bold tracking-widest text-primary uppercase [text-shadow:0_0_14px_rgb(0_255_136/0.65)]">Sintonia</span>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = sameView(view, item.view) || (item.view.name === "library" && view.name === "playlist");
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => go(item.view)}
                className={`flex items-center gap-3 rounded-full px-3 py-2.5 text-left text-sm ${
                  active ? "bg-bg text-fg" : "text-muted"
                }`}
              >
                <Icon className="size-4" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto">
          <p className="px-3 pb-2 text-xs tracking-wide text-muted uppercase">Playlists</p>
          {playlists.length === 0 ? <p className="px-3 text-sm text-muted">Crie uma na biblioteca.</p> : null}
          {playlists.map((playlist) => (
            <button
              key={playlist.id}
              type="button"
              onClick={() => go({ name: "playlist", id: playlist.id })}
              className={`block w-full truncate rounded-lg px-3 py-2 text-left text-sm ${
                view.name === "playlist" && view.id === playlist.id ? "bg-surface-2 text-fg" : "text-muted"
              }`}
            >
              {playlist.name}
            </button>
          ))}
        </div>
        <InstallApp />
        <p className="px-3 pt-4 text-xs leading-relaxed text-muted">
          A busca traz vídeos do YouTube. Arquivos que você envia ficam só neste aparelho.
        </p>
      </aside>

      <header className="safe-t sticky top-0 z-20 flex items-center gap-2 border-b border-border/70 bg-bg/90 px-4 pb-3 backdrop-blur md:hidden">
        <Disc3 className="size-5 text-primary" />
        <span className="font-mono text-lg font-bold tracking-widest text-primary uppercase [text-shadow:0_0_14px_rgb(0_255_136/0.65)]">Sintonia</span>
        <InstallApp compact />
      </header>

      <main className="min-w-0 overflow-x-hidden md:pl-60">
        {view.name === "home" ? <HomeView /> : null}
        {view.name === "search" ? <SearchView /> : null}
        {view.name === "radio" ? <RadioView /> : null}
        {view.name === "podcasts" ? <PodcastsView /> : null}
        {view.name === "library" ? <LibraryView /> : null}
        {view.name === "playlist" ? <PlaylistView id={view.id} /> : null}
      </main>

      <PlayerChrome />

      <nav className={`safe-b fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface md:hidden ${expanded ? "hidden" : ""}`}>
        <div className="grid grid-cols-5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = sameView(view, item.view) || (item.view.name === "library" && view.name === "playlist");
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => go(item.view)}
                className={`flex flex-col items-center gap-1 py-2 text-[11px] ${active ? "text-primary" : "text-muted"}`}
              >
                <Icon className="size-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>
      <Toaster theme="dark" position="top-center" />
    </div>
  );
}
