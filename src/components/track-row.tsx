import { useState } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Heart, ListPlus, Pause, Play, Plus, Trash2 } from "lucide-react";
import { Cover } from "@/components/cover";
import { useLibrary } from "@/lib/music/library";
import { usePlayer } from "@/lib/music/player";
import { formatDuration, type Track } from "@/lib/music/types";

export function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold tracking-tight text-fg">{title}</h2>
      {subtitle ? <p className="mt-1 text-sm text-muted">{subtitle}</p> : null}
    </div>
  );
}

export function TrackSkeleton() {
  return (
    <div className="flex items-center gap-3 px-2 py-2">
      <span className="size-12 shrink-0 rounded-md bg-surface-2" />
      <span className="flex-1 space-y-2">
        <span className="block h-3 w-2/3 rounded-full bg-surface-2" />
        <span className="block h-3 w-1/3 rounded-full bg-surface-2" />
      </span>
    </div>
  );
}

export function MediaCard({ track, queue }: { track: Track; queue: Track[] }) {
  const playTrack = usePlayer((s) => s.playTrack);
  const currentId = usePlayer((s) => s.queue[s.index]?.id);
  const playing = usePlayer((s) => s.playing);
  const active = currentId === track.id;
  return (
    <button
      type="button"
      onClick={() => playTrack(track, queue)}
      className="group w-40 shrink-0 snap-start text-left sm:w-44"
    >
      <span className={`relative block aspect-square overflow-hidden rounded-xl bg-surface-2 ${active ? "ring-2 ring-primary" : ""}`}>
        <Cover track={track} className="h-full w-full text-3xl" />
        <span
          className={`absolute right-2 bottom-2 grid size-10 place-items-center rounded-full bg-primary text-primary-fg ${
            active && playing ? "opacity-100" : "opacity-0 transition group-hover:opacity-100"
          }`}
        >
          {active && playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </span>
        {active && playing ? (
          <span className="absolute top-2 left-2">
            <span className="eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </span>
        ) : null}
      </span>
      <span className="mt-2 line-clamp-2 block text-sm font-medium text-fg">{track.title}</span>
      <span className="mt-0.5 block truncate text-xs text-muted">{track.artist}</span>
    </button>
  );
}

export function CardRow({ tracks }: { tracks: Track[] }) {
  if (!tracks.length) return <p className="text-sm text-muted">Nada nesta prateleira agora.</p>;
  return (
    <div className="flex w-full min-w-0 max-w-full gap-4 overflow-x-auto pb-2 snap-x">
      {tracks.map((track) => (
        <MediaCard key={track.id} track={track} queue={tracks} />
      ))}
    </div>
  );
}

function LikeButton({ track }: { track: Track }) {
  const liked = useLibrary((s) => s.likedIds.includes(track.id));
  const toggleLike = useLibrary((s) => s.toggleLike);
  return (
    <button
      type="button"
      aria-label={liked ? "Remover das curtidas" : "Curtir"}
      onClick={() => toggleLike(track)}
      className="grid size-11 shrink-0 place-items-center rounded-full text-fg"
    >
      <Heart className={`size-4 ${liked ? "fill-primary text-primary" : "text-muted"}`} />
    </button>
  );
}

function AddMenu({ track }: { track: Track }) {
  const playlists = useLibrary((s) => s.playlists);
  const addToPlaylist = useLibrary((s) => s.addToPlaylist);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const enqueue = usePlayer((s) => s.enqueue);
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button type="button" aria-label="Mais opções" className="grid size-11 shrink-0 place-items-center rounded-full text-muted">
          <ListPlus className="size-4" />
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          align="end"
          sideOffset={8}
          className="z-50 w-64 rounded-lg border border-border bg-surface p-2 text-sm text-fg"
        >
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-surface-2"
            onClick={() => {
              enqueue(track);
              setOpen(false);
            }}
          >
            <Plus className="size-4" />
            Adicionar à fila
          </button>
          <p className="px-2 pt-2 pb-1 text-xs text-muted">Playlists</p>
          <div className="max-h-40 overflow-y-auto">
            {playlists.length === 0 ? <p className="px-2 py-1 text-xs text-muted">Nenhuma ainda.</p> : null}
            {playlists.map((playlist) => (
              <button
                key={playlist.id}
                type="button"
                className="block w-full truncate rounded-md px-2 py-2 text-left hover:bg-surface-2"
                onClick={() => {
                  addToPlaylist(playlist.id, track);
                  setOpen(false);
                }}
              >
                {playlist.name}
              </button>
            ))}
          </div>
          <form
            className="mt-1 flex gap-1 border-t border-border pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              const id = createPlaylist(name);
              addToPlaylist(id, track);
              setName("");
              setOpen(false);
            }}
          >
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Nova playlist"
              className="min-w-0 flex-1 rounded-md border border-border bg-bg px-2 py-2 text-sm text-fg outline-none"
            />
            <button type="submit" className="rounded-md bg-primary px-3 text-primary-fg">
              Ok
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function TrackRow({
  track,
  queue,
  onRemove,
}: {
  track: Track;
  queue?: Track[];
  onRemove?: () => void;
}) {
  const playTrack = usePlayer((s) => s.playTrack);
  const currentId = usePlayer((s) => s.queue[s.index]?.id);
  const playing = usePlayer((s) => s.playing);
  const active = currentId === track.id;

  return (
    <div className={`flex items-center gap-1 rounded-lg px-1 py-1 ${active ? "bg-surface-2" : "hover:bg-surface"}`}>
      <button
        type="button"
        onClick={() => playTrack(track, queue)}
        className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left"
      >
        <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-surface-2">
          <Cover track={track} className="h-full w-full text-lg" />
          {active && playing ? (
            <span className="absolute inset-0 grid place-items-center bg-scrim/70">
              <span className="eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </span>
          ) : null}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium text-fg">{track.title}</span>
          <span className="block truncate text-xs text-muted">
            {track.artist}
            {track.source === "local" || track.source === "device" ? " · neste aparelho" : track.live ? " · ao vivo" : track.source === "podcast" ? " · podcast" : ""}
          </span>
        </span>
      </button>
      <span className="hidden w-12 shrink-0 text-right text-xs text-muted tabular-nums sm:block">
        {track.live ? "AO VIVO" : formatDuration(track.durationSec)}
      </span>
      <LikeButton track={track} />
      <AddMenu track={track} />
      {onRemove ? (
        <button type="button" aria-label="Remover" onClick={onRemove} className="grid size-11 place-items-center text-muted">
          <Trash2 className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
