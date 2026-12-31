import { create } from "zustand";

export type AppView =
  | { name: "home" }
  | { name: "search"; query?: string }
  | { name: "radio" }
  | { name: "podcasts" }
  | { name: "library"; tab?: "likes" | "playlists" | "device" | "recent" }
  | { name: "playlist"; id: string };

type NavState = {
  view: AppView;
  go: (view: AppView) => void;
};

export const useNav = create<NavState>((set) => ({
  view: { name: "home" },
  go: (view) => set({ view }),
}));
