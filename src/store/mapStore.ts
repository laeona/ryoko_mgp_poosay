import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface MapToken {
  id: string;
  label: string;
  /** Set for player-character tokens; the portrait comes from the character. */
  characterId?: string;
  /** Picture from the icon library (see MapIcon). */
  iconId?: string;
  color: string;
  /** Top-left corner, in map-image pixels. */
  x: number;
  y: number;
  /** Width and height in grid squares. */
  size: number;
}

/** A reusable token picture the user uploaded. `src` is a small data URL. */
export interface MapIcon {
  id: string;
  name: string;
  src: string;
}

export interface BattleMap {
  id: string;
  name: string;
  width: number;
  height: number;
  /** Pixels per grid square, in map-image pixels. */
  gridSize: number;
  gridOffsetX: number;
  gridOffsetY: number;
  showGrid: boolean;
  snap: boolean;
  tokens: MapToken[];
}

interface MapStore {
  maps: BattleMap[];
  icons: MapIcon[];
  activeMapId: string | null;
  addMap: (m: BattleMap) => void;
  addIcon: (i: MapIcon) => void;
  updateIcon: (id: string, updates: Partial<MapIcon>) => void;
  removeIcon: (id: string) => void;
  updateMap: (id: string, updates: Partial<BattleMap>) => void;
  deleteMap: (id: string) => void;
  setActiveMap: (id: string | null) => void;
  addToken: (mapId: string, t: MapToken) => void;
  updateToken: (mapId: string, tokenId: string, updates: Partial<MapToken>) => void;
  removeToken: (mapId: string, tokenId: string) => void;
}

export const useMapStore = create<MapStore>()(
  persist(
    (set) => ({
      maps: [],
      icons: [],
      activeMapId: null,
      addMap: (m) => set((s) => ({ maps: [...s.maps, m], activeMapId: m.id })),
      updateMap: (id, updates) =>
        set((s) => ({ maps: s.maps.map((m) => (m.id === id ? { ...m, ...updates } : m)) })),
      addIcon: (i) => set((s) => ({ icons: [...(s.icons ?? []), i] })),
      updateIcon: (id, updates) =>
        set((s) => ({ icons: (s.icons ?? []).map((i) => (i.id === id ? { ...i, ...updates } : i)) })),
      removeIcon: (id) =>
        set((s) => ({
          icons: (s.icons ?? []).filter((i) => i.id !== id),
          maps: s.maps.map((m) => ({
            ...m,
            tokens: m.tokens.map((t) => (t.iconId === id ? { ...t, iconId: undefined } : t)),
          })),
        })),
      deleteMap: (id) =>
        set((s) => {
          const maps = s.maps.filter((m) => m.id !== id);
          return {
            maps,
            activeMapId: s.activeMapId === id ? (maps[0]?.id ?? null) : s.activeMapId,
          };
        }),
      setActiveMap: (id) => set({ activeMapId: id }),
      addToken: (mapId, t) =>
        set((s) => ({
          maps: s.maps.map((m) => (m.id === mapId ? { ...m, tokens: [...m.tokens, t] } : m)),
        })),
      updateToken: (mapId, tokenId, updates) =>
        set((s) => ({
          maps: s.maps.map((m) =>
            m.id === mapId
              ? { ...m, tokens: m.tokens.map((t) => (t.id === tokenId ? { ...t, ...updates } : t)) }
              : m
          ),
        })),
      removeToken: (mapId, tokenId) =>
        set((s) => ({
          maps: s.maps.map((m) =>
            m.id === mapId ? { ...m, tokens: m.tokens.filter((t) => t.id !== tokenId) } : m
          ),
        })),
    }),
    { name: 'yokai-maps' }
  )
);
