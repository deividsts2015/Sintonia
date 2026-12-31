import { create } from "zustand";
import { clampDb, eqGainCompensation } from "@/lib/music/player-utils";
import type { Track } from "@/lib/music/types";

/**
 * Equalizador (grave/agudo) via WebAudio.
 *
 * ARMADILHA QUE ESTE MÓDULO EVITA: `createMediaElementSource` reroteia o
 * elemento pra sempre pelo grafo, e mídia cross-origin SEM CORS sai
 * SILENCIADA do grafo (taint). Por isso o player tem DOIS elementos:
 * um dedicado ao EQ, que só recebe fontes seguras (blob local/baixada e
 * arquivo do aparelho servido same-origin pelo APK), e um direto, sem
 * grafo, pra rádio/podcast/Audius/Archive online. YouTube é embed em
 * iframe: nunca passa pelo WebAudio, EQ não se aplica.
 */

type EqState = {
  bassDb: number;
  trebleDb: number;
  presetId: string;
  setBass: (db: number) => void;
  setTreble: (db: number) => void;
  applyPreset: (presetId: string, bassDb: number, trebleDb: number) => void;
};

const STORAGE_KEY = "sintonia-equalizer";

function loadSaved(): { bassDb: number; trebleDb: number; presetId: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EqState>;
      return {
        bassDb: clampDb(parsed.bassDb ?? 0),
        trebleDb: clampDb(parsed.trebleDb ?? 0),
        presetId: typeof parsed.presetId === "string" ? parsed.presetId : "custom",
      };
    }
  } catch {
    /* localStorage indisponível */
  }
  return { bassDb: 0, trebleDb: 0, presetId: "normal" };
}

function save(state: { bassDb: number; trebleDb: number; presetId: string }) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* sem persistência, vale só na sessão */
  }
}

export const useEqualizer = create<EqState>((set, get) => ({
  ...loadSaved(),
  setBass: (db) => {
    const next = { bassDb: clampDb(db), trebleDb: get().trebleDb, presetId: "custom" };
    set(next);
    save(next);
    applyEqToGraph();
  },
  setTreble: (db) => {
    const next = { bassDb: get().bassDb, trebleDb: clampDb(db), presetId: "custom" };
    set(next);
    save(next);
    applyEqToGraph();
  },
  applyPreset: (presetId, bassDb, trebleDb) => {
    const next = { bassDb: clampDb(bassDb), trebleDb: clampDb(trebleDb), presetId };
    set(next);
    save(next);
    applyEqToGraph();
  },
}));

/** Fonte segura pro grafo WebAudio: blob (local/baixada) ou same-origin. */
export function isEqSafeTrack(track: Track | null | undefined, downloadedIds: string[]): boolean {
  if (!track) return false;
  if (track.source === "local" || track.source === "device") return true;
  return downloadedIds.includes(track.id);
}

type EqGraph = {
  ctx: AudioContext;
  bass: BiquadFilterNode;
  treble: BiquadFilterNode;
  gain: GainNode;
};

let graph: EqGraph | null = null;
let graphElement: HTMLAudioElement | null = null;

function applyEqToGraph() {
  if (!graph) return;
  const { bassDb, trebleDb } = useEqualizer.getState();
  const now = graph.ctx.currentTime;
  graph.bass.gain.setTargetAtTime(bassDb, now, 0.03);
  graph.treble.gain.setTargetAtTime(trebleDb, now, 0.03);
  graph.gain.gain.setTargetAtTime(eqGainCompensation(bassDb, trebleDb), now, 0.03);
}

/**
 * Cria (uma vez) o grafo no elemento dedicado ao EQ e retoma o contexto.
 * Só chamar com fonte segura — ver isEqSafeTrack. Se WebAudio falhar,
 * retorna false e o elemento segue tocando direto (sem EQ, sem silêncio):
 * nesse caso NÃO criamos o source, então nada é reroteado.
 */
export function ensureEqGraph(element: HTMLAudioElement): boolean {
  try {
    if (graph && graphElement === element) {
      void graph.ctx.resume().catch(() => undefined);
      return true;
    }
    // Elemento trocou (remount): fecha o grafo velho e cria um novo —
    // nunca reutilizar grafo preso num elemento fora da tela.
    if (graph) void graph.ctx.close().catch(() => undefined);
    graph = null;
    graphElement = null;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return false;
    const ctx = new Ctor();
    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 200;
    const treble = ctx.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 4000;
    const gain = ctx.createGain();
    // Source por último: se algo falhar antes, o elemento não foi
    // reroteado e segue tocando direto, sem silêncio.
    const source = ctx.createMediaElementSource(element);
    source.connect(bass);
    bass.connect(treble);
    treble.connect(gain);
    gain.connect(ctx.destination);
    graph = { ctx, bass, treble, gain };
    graphElement = element;
    applyEqToGraph();
    void ctx.resume().catch(() => undefined);
    return true;
  } catch {
    graph = null;
    graphElement = null;
    return false;
  }
}
