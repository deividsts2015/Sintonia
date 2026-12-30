import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Track } from "@/lib/music/types";

export type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
  createdAt: number;
};

type LibraryState = {
  likedIds: string[];
  recentIds: string[];
  localIds: string[];
  tracks: Record<string, Track>;
  playlists: Playlist[];
  remember: (track: Track) => void;
  toggleLike: (track: Track) => void;
  isLiked: (id: string) => boolean;
  touchRecent: (track: Track) => void;
  addLocal: (track: Track) => void;
  removeLocal: (id: string) => void;
  createPlaylist: (name: string) => string;
  renamePlaylist: (id: string, name: string) => void;
  deletePlaylist: (id: string) => void;
  addToPlaylist: (playlistId: string, track: Track) => void;
  removeFromPlaylist: (playlistId: string, trackId: string) => void;
  tracksFor: (ids: string[]) => Track[];
};

function pruneTracks(state: {
  likedIds: string[];
  recentIds: string[];
  localIds: string[];
  playlists: Playlist[];
  tracks: Record<string, Track>;
}): Record<string, Track> {
  const keep = new Set<string>([
    ...state.likedIds,
    ...state.recentIds,
    ...state.localIds,
    ...state.playlists.flatMap((p) => p.trackIds),
  ]);
  const next: Record<string, Track> = {};
  for (const id of keep) {
    const track = state.tracks[id];
    if (track) next[id] = track;
  }
  return next;
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      likedIds: [],
      recentIds: [],
      localIds: [],
      tracks: {},
      playlists: [],
      remember: (track) =>
        set((s) => ({
          tracks: { ...s.tracks, [track.id]: track },
        })),
      toggleLike: (track) =>
        set((s) => {
          const liked = s.likedIds.includes(track.id);
          const likedIds = liked ? s.likedIds.filter((id) => id !== track.id) : [track.id, ...s.likedIds];
          const tracks = { ...s.tracks, [track.id]: track };
          return { likedIds, tracks: pruneTracks({ ...s, likedIds, tracks }) };
        }),
      isLiked: (id) => get().likedIds.includes(id),
      touchRecent: (track) =>
        set((s) => {
          const recentIds = [track.id, ...s.recentIds.filter((id) => id !== track.id)].slice(0, 24);
          const tracks = { ...s.tracks, [track.id]: track };
          return { recentIds, tracks };
        }),
      addLocal: (track) =>
        set((s) => ({
          localIds: [track.id, ...s.localIds.filter((id) => id !== track.id)],
          tracks: { ...s.tracks, [track.id]: track },
        })),
      removeLocal: (id) =>
        set((s) => {
          const likedIds = s.likedIds.filter((x) => x !== id);
          const recentIds = s.recentIds.filter((x) => x !== id);
          const localIds = s.localIds.filter((x) => x !== id);
          const playlists = s.playlists.map((p) => ({
            ...p,
            trackIds: p.trackIds.filter((x) => x !== id),
          }));
          const tracks = { ...s.tracks };
          delete tracks[id];
          return { likedIds, recentIds, localIds, playlists, tracks };
        }),
      createPlaylist: (name) => {
        const id = crypto.randomUUID();
        const playlist: Playlist = {
          id,
          name: name.trim() || "Nova playlist",
          trackIds: [],
          createdAt: Date.now(),
        };
        set((s) => ({ playlists: [playlist, ...s.playlists] }));
        return id;
      },
      renamePlaylist: (id, name) =>
        set((s) => ({
          playlists: s.playlists.map((p) => (p.id === id ? { ...p, name: name.trim() || p.name } : p)),
        })),
      deletePlaylist: (id) =>
        set((s) => {
          const playlists = s.playlists.filter((p) => p.id !== id);
          return { playlists, tracks: pruneTracks({ ...s, playlists }) };
        }),
      addToPlaylist: (playlistId, track) =>
        set((s) => ({
          tracks: { ...s.tracks, [track.id]: track },
          playlists: s.playlists.map((p) =>
            p.id === playlistId && !p.trackIds.includes(track.id)
              ? { ...p, trackIds: [...p.trackIds, track.id] }
              : p,
          ),
        })),
      removeFromPlaylist: (playlistId, trackId) =>
        set((s) => {
          const playlists = s.playlists.map((p) =>
            p.id === playlistId ? { ...p, trackIds: p.trackIds.filter((id) => id !== trackId) } : p,
          );
          return { playlists, tracks: pruneTracks({ ...s, playlists }) };
        }),
      tracksFor: (ids) => {
        const { tracks } = get();
        return ids.map((id) => tracks[id]).filter((t): t is Track => Boolean(t));
      },
    }),
    { name: "sintonia-library", version: 1, skipHydration: true },
  ),
);
