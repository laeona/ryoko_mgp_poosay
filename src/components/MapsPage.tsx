import { useEffect, useRef, useState } from 'react';
import { useCharacterStore } from '../store/characterStore';
import { useMapStore } from '../store/mapStore';
import type { BattleMap, MapIcon, MapToken } from '../store/mapStore';
import { deleteMapImage, loadMapImage, prepareMapImage, saveMapImage } from '../utils/mapImages';
import PortraitCropper from './sheet/PortraitCropper';
import MapCanvas from './maps/MapCanvas';
import type { MapTool } from './maps/MapCanvas';

const TOKEN_COLOURS = ['#c8102e', '#2a8fa8', '#3f7d5a', '#d1a53c', '#7a3fa0', '#e0832a', '#4a5a78', '#16090b'];

export default function MapsPage() {
  const maps = useMapStore((s) => s.maps);
  const icons = useMapStore((s) => s.icons) ?? [];
  const activeMapId = useMapStore((s) => s.activeMapId);
  const { addMap, addIcon, updateIcon, removeIcon, updateMap, deleteMap, setActiveMap, addToken, updateToken, removeToken } = useMapStore.getState();
  const characters = useCharacterStore((s) => s.characters);

  const activeMap = maps.find((m) => m.id === activeMapId) ?? maps[0] ?? null;
  const fileRef = useRef<HTMLInputElement>(null);
  const iconFileRef = useRef<HTMLInputElement>(null);
  const [npcIconId, setNpcIconId] = useState('');
  const [npcCount, setNpcCount] = useState(1);
  const [full, setFull] = useState(false);
  // Icon pictures waiting to be cropped, or an existing icon being re-cropped
  const [iconQueue, setIconQueue] = useState<File[]>([]);
  const [editIcon, setEditIcon] = useState<{ id: string; file: File } | null>(null);
  const stageRef = useRef<HTMLElement>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<MapTool>('move');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [npcName, setNpcName] = useState('');
  const [npcColour, setNpcColour] = useState(TOKEN_COLOURS[0]);

  const mapId = activeMap?.id;

  // Load the picture for the active map
  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    setImageUrl(null);
    setSelectedId(null);
    if (!mapId) return;
    loadMapImage(mapId)
      .then((blob) => {
        if (cancelled) return;
        if (!blob) {
          setError('The picture for this map is missing from this browser. Upload it again by deleting and re-adding the map.');
          return;
        }
        url = URL.createObjectURL(blob);
        setImageUrl(url);
      })
      .catch(() => !cancelled && setError('Could not load the map picture.'));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [mapId]);

  // Full screen: use the browser's fullscreen mode, with a page-filling fallback.
  const toggleFull = () => {
    if (!full) {
      setFull(true);
      stageRef.current?.requestFullscreen?.().catch(() => undefined);
    } else {
      setFull(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    }
  };
  useEffect(() => {
    const onFs = () => {
      if (!document.fullscreenElement) setFull(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false);
    };
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      window.removeEventListener('keydown', onEsc);
    };
  }, []);

  // Delete key removes the selected token
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && mapId) {
        removeToken(mapId, selectedId);
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, mapId]);

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []) as File[];
    e.target.value = '';
    if (files.length === 0) return;
    setError('');
    setBusy(true);
    const failed: string[] = [];
    for (const file of files) {
      try {
        const { blob, width, height } = await prepareMapImage(file);
        const id = crypto.randomUUID();
        await saveMapImage(id, blob);
        addMap({
          id,
          name: file.name.replace(/\.[^.]+$/, '') || 'New map',
          width,
          height,
          gridSize: 70,
          gridOffsetX: 0,
          gridOffsetY: 0,
          showGrid: true,
          snap: true,
          tokens: [],
        });
      } catch {
        failed.push(file.name);
      }
    }
    if (failed.length) setError(`Could not add: ${failed.join(', ')}`);
    setBusy(false);
  };

  const onUploadIcons = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = (Array.from(e.target.files ?? []) as File[]).filter((f) => f.type.startsWith('image/'));
    e.target.value = '';
    if (files.length === 0) return;
    setError('');
    setIconQueue((q) => [...q, ...files]);
  };

  const onEditIcon = async (i: MapIcon) => {
    try {
      const blob = await (await fetch(i.src)).blob();
      setEditIcon({ id: i.id, file: new File([blob], `${i.name}.jpg`, { type: blob.type || 'image/jpeg' }) });
    } catch {
      setError('Could not open that icon for editing.');
    }
  };

  const onDeleteMap = async (m: BattleMap) => {
    if (!confirm(`Delete the map "${m.name}" and its tokens?`)) return;
    deleteMap(m.id);
    try {
      await deleteMapImage(m.id);
    } catch {
      // the picture just stays in browser storage
    }
  };

  const placeToken = (
    partial: Pick<MapToken, 'label' | 'color'> & { characterId?: string; iconId?: string },
    count = 1
  ) => {
    if (!activeMap) return;
    const g = activeMap.gridSize;
    let last = '';
    for (let i = 0; i < count; i++) {
      const n = activeMap.tokens.length + i;
      const cx = Math.round(activeMap.width / 2 / g) * g + (n % 6) * g;
      const cy = Math.round(activeMap.height / 2 / g) * g + Math.floor(n / 6) * g;
      const token: MapToken = {
        id: crypto.randomUUID(),
        ...partial,
        label: count > 1 ? `${partial.label} ${i + 1}` : partial.label,
        x: Math.min(cx, Math.max(0, activeMap.width - g)),
        y: Math.min(cy, Math.max(0, activeMap.height - g)),
        size: 1,
      };
      addToken(activeMap.id, token);
      last = token.id;
    }
    setSelectedId(last);
  };

  const selected = activeMap?.tokens.find((t) => t.id === selectedId) ?? null;
  const portraits: Record<string, string | undefined> = {};
  for (const c of characters) portraits[c.id] = c.portrait;
  const iconSrc: Record<string, string | undefined> = {};
  for (const i of icons) iconSrc[i.id] = i.src;

  const num = (v: string, fallback: number) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg shadow p-4 flex flex-wrap items-center gap-3">
        <h2 className="font-display text-2xl font-bold mr-auto">Battle Maps</h2>
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={onUpload} className="hidden" />
        <input ref={iconFileRef} type="file" accept="image/*" multiple onChange={onUploadIcons} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="px-4 py-2 bg-jade text-white rounded hover:bg-green-800 transition disabled:opacity-60"
        >
          {busy ? 'Adding…' : '+ Upload Maps'}
        </button>
      </div>

      {iconQueue.length > 0 && (
        <PortraitCropper
          key={`${iconQueue[0].name}-${iconQueue.length}`}
          file={iconQueue[0]}
          onCancel={() => setIconQueue((q) => q.slice(1))}
          onSave={(src) => {
            const f = iconQueue[0];
            addIcon({ id: crypto.randomUUID(), name: f.name.replace(/\.[^.]+$/, '') || 'Icon', src });
            setIconQueue((q) => q.slice(1));
          }}
        />
      )}
      {editIcon && (
        <PortraitCropper
          file={editIcon.file}
          onCancel={() => setEditIcon(null)}
          onSave={(src) => {
            updateIcon(editIcon.id, { src });
            setEditIcon(null);
          }}
        />
      )}

      {maps.length > 0 && (
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Maps">
          {maps.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={m.id === activeMap?.id}
              onClick={() => setActiveMap(m.id)}
              className={`px-4 py-2 rounded-t-lg text-sm font-semibold whitespace-nowrap border-b-2 transition ${
                m.id === activeMap?.id
                  ? 'bg-white border-ember text-ember shadow'
                  : 'bg-white/60 border-transparent hover:bg-white'
              }`}
            >
              {m.name || 'Untitled'}
            </button>
          ))}
        </div>
      )}

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded p-2">{error}</p>}

      {!activeMap ? (
        <div className="bg-white rounded-lg shadow p-12 text-center text-gray-500">
          <p className="text-lg mb-2">No maps yet.</p>
          <p className="text-sm max-w-md mx-auto">
            Upload a picture of a battle map, then add character and monster tokens and drag them around the grid.
            Maps stay in this browser only, so share your screen with the table when you play.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 items-start">
          <aside className="space-y-4">
            <section className="bg-white rounded-lg shadow p-4 space-y-2">
              <h3 className="font-bold text-sm uppercase text-gray-500">Map</h3>
              <input
                value={activeMap.name}
                onChange={(e) => updateMap(activeMap.id, { name: e.target.value })}
                className="w-full border border-gray-300 rounded px-2 py-1"
                aria-label="Map name"
              />
              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="col-span-3">
                  <span className="font-semibold">Grid square size (px)</span>
                  <input
                    type="number"
                    min={10}
                    max={400}
                    value={activeMap.gridSize}
                    onChange={(e) =>
                      updateMap(activeMap.id, { gridSize: Math.min(400, Math.max(10, num(e.target.value, 70))) })
                    }
                    className="w-full border border-gray-300 rounded px-2 py-1 mt-0.5"
                  />
                </label>
                <label>
                  <span className="font-semibold">Offset X</span>
                  <input
                    type="number"
                    value={activeMap.gridOffsetX}
                    onChange={(e) => updateMap(activeMap.id, { gridOffsetX: num(e.target.value, 0) })}
                    className="w-full border border-gray-300 rounded px-2 py-1 mt-0.5"
                  />
                </label>
                <label>
                  <span className="font-semibold">Offset Y</span>
                  <input
                    type="number"
                    value={activeMap.gridOffsetY}
                    onChange={(e) => updateMap(activeMap.id, { gridOffsetY: num(e.target.value, 0) })}
                    className="w-full border border-gray-300 rounded px-2 py-1 mt-0.5"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activeMap.showGrid}
                  onChange={(e) => updateMap(activeMap.id, { showGrid: e.target.checked })}
                />
                Show grid
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={activeMap.snap}
                  onChange={(e) => updateMap(activeMap.id, { snap: e.target.checked })}
                />
                Snap tokens to grid
              </label>
              <p className="text-xs text-gray-500">
                Match the grid to your picture by adjusting the square size and offsets. One square is 5 ft.
              </p>
              <button
                type="button"
                onClick={() => onDeleteMap(activeMap)}
                className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
              >
                Delete this map
              </button>
            </section>

            <section className="bg-white rounded-lg shadow p-4 space-y-2">
              <h3 className="font-bold text-sm uppercase text-gray-500">Characters</h3>
              {characters.length === 0 ? (
                <p className="text-xs text-gray-500">Create a character to add its token.</p>
              ) : (
                <ul className="space-y-1">
                  {characters.map((c) => {
                    const placed = activeMap.tokens.some((t) => t.characterId === c.id);
                    return (
                      <li key={c.id} className="flex items-center gap-2">
                        <span
                          className="w-7 h-7 rounded-full bg-gray-200 bg-cover bg-center shrink-0 flex items-center justify-center text-xs font-bold text-gray-500"
                          style={c.portrait ? { backgroundImage: `url("${c.portrait}")` } : undefined}
                        >
                          {!c.portrait && (c.name.trim()[0] ?? '?').toUpperCase()}
                        </span>
                        <span className="flex-1 truncate text-sm">{c.name}</span>
                        {placed ? (
                          <button
                            type="button"
                            onClick={() => {
                              const t = activeMap.tokens.find((x) => x.characterId === c.id);
                              if (t) {
                                removeToken(activeMap.id, t.id);
                                if (selectedId === t.id) setSelectedId(null);
                              }
                            }}
                            className="text-xs px-2 py-1 rounded bg-red-100 text-red-700 hover:bg-red-200"
                          >
                            Remove
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => placeToken({ label: c.name, color: '#d1a53c', characterId: c.id })}
                            className="text-xs px-2 py-1 rounded bg-jade text-white hover:bg-green-800"
                          >
                            Add
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="bg-white rounded-lg shadow p-4 space-y-2">
              <div className="flex items-center">
                <h3 className="font-bold text-sm uppercase text-gray-500 mr-auto">Icon library</h3>
                <button
                  type="button"
                  onClick={() => iconFileRef.current?.click()}
                  className="text-xs px-2 py-1 rounded bg-jade text-white hover:bg-green-800"
                >
                  + Upload icons
                </button>
              </div>
              {icons.length === 0 ? (
                <p className="text-xs text-gray-500">
                  Upload pictures (several at once is fine) to use as token icons for monsters, NPCs and items.
                </p>
              ) : (
                <ul className="grid grid-cols-4 gap-2">
                  {icons.map((i: MapIcon) => (
                    <li key={i.id} className="relative group text-center">
                      <button
                        type="button"
                        title={`Place "${i.name}" on the map`}
                        onClick={() => placeToken({ label: i.name, color: '#16090b', iconId: i.id })}
                        className="w-12 h-12 rounded-full bg-gray-200 bg-cover bg-center border-2 border-ink hover:border-gold"
                        style={{ backgroundImage: `url("${i.src}")` }}
                      />
                      <div className="text-[10px] truncate">{i.name}</div>
                      <button
                        type="button"
                        aria-label={`Delete icon ${i.name}`}
                        onClick={() => {
                          if (confirm(`Delete the icon "${i.name}"? Tokens using it fall back to a letter.`)) removeIcon(i.id);
                        }}
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] leading-4 hidden group-hover:block group-focus-within:block"
                      >
                        ×
                      </button>
                      <button
                        type="button"
                        aria-label={`Adjust icon ${i.name}`}
                        title="Zoom / adjust"
                        onClick={() => onEditIcon(i)}
                        className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-ink text-white text-[10px] leading-4 hidden group-hover:block group-focus-within:block"
                      >
                        ✎
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {icons.length > 0 && <p className="text-xs text-gray-500">Click an icon to place a copy. Click again for more.</p>}
            </section>

            <section className="bg-white rounded-lg shadow p-4 space-y-2">
              <h3 className="font-bold text-sm uppercase text-gray-500">Monster / NPC token</h3>
              <input
                value={npcName}
                onChange={(e) => setNpcName(e.target.value)}
                placeholder="Name (e.g. Goblin 1)"
                className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
              />
              <div className="flex items-center gap-2 text-sm">
                <label className="flex items-center gap-1">
                  Icon
                  <select
                    value={npcIconId}
                    onChange={(e) => setNpcIconId(e.target.value)}
                    className="border border-gray-300 rounded px-1 py-1 max-w-[120px]"
                  >
                    <option value="">Letter</option>
                    {icons.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  ×
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={npcCount}
                    onChange={(e) => setNpcCount(Math.min(20, Math.max(1, Math.floor(num(e.target.value, 1)))))}
                    className="w-14 border border-gray-300 rounded px-1 py-1"
                    aria-label="How many tokens"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1">
                {TOKEN_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNpcColour(c)}
                    aria-label={`Colour ${c}`}
                    className="w-6 h-6 rounded-full border-2"
                    style={{ background: c, borderColor: npcColour === c ? '#d1a53c' : 'transparent', outline: npcColour === c ? '2px solid #16090b' : 'none' }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  placeToken(
                    {
                      label: npcName.trim() || icons.find((i) => i.id === npcIconId)?.name || 'Monster',
                      color: npcColour,
                      iconId: npcIconId || undefined,
                    },
                    npcCount
                  );
                  setNpcName('');
                }}
                className="px-3 py-1.5 text-sm bg-ember text-white rounded hover:bg-red-700"
              >
                Add token
              </button>
            </section>

            {selected && (
              <section className="bg-white rounded-lg shadow p-4 space-y-2">
                <h3 className="font-bold text-sm uppercase text-gray-500">Selected token</h3>
                <input
                  value={selected.label}
                  onChange={(e) => updateToken(activeMap.id, selected.id, { label: e.target.value })}
                  className="w-full border border-gray-300 rounded px-2 py-1 text-sm"
                  aria-label="Token name"
                />
                {!selected.characterId && (
                  <label className="flex items-center gap-2 text-sm">
                    Icon
                    <select
                      value={selected.iconId ?? ''}
                      onChange={(e) => updateToken(activeMap.id, selected.id, { iconId: e.target.value || undefined })}
                      className="border border-gray-300 rounded px-2 py-1"
                    >
                      <option value="">Letter</option>
                      {icons.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="flex items-center gap-2 text-sm">
                  Size
                  <select
                    value={selected.size}
                    onChange={(e) => updateToken(activeMap.id, selected.id, { size: parseFloat(e.target.value) })}
                    className="border border-gray-300 rounded px-2 py-1"
                  >
                    <option value={0.5}>Tiny (½)</option>
                    <option value={1}>Medium (1×1)</option>
                    <option value={2}>Large (2×2)</option>
                    <option value={3}>Huge (3×3)</option>
                    <option value={4}>Gargantuan (4×4)</option>
                  </select>
                </label>
                <div className="flex flex-wrap gap-1">
                  {TOKEN_COLOURS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateToken(activeMap.id, selected.id, { color: c })}
                      aria-label={`Ring colour ${c}`}
                      className="w-6 h-6 rounded-full border-2"
                      style={{ background: c, borderColor: selected.color === c ? '#d1a53c' : 'transparent' }}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    removeToken(activeMap.id, selected.id);
                    setSelectedId(null);
                  }}
                  className="text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                >
                  Remove token
                </button>
              </section>
            )}
          </aside>

          <section
            ref={stageRef}
            className={`bg-white rounded-lg shadow p-3 space-y-2 ${full ? 'fixed inset-0 z-50 rounded-none flex flex-col' : ''}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded overflow-hidden border border-gray-300 text-sm">
                {(
                  [
                    ['move', 'Move'],
                    ['ruler', 'Ruler'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTool(id)}
                    className={`px-3 py-1 font-semibold ${tool === id ? 'bg-ember text-white' : 'bg-white hover:bg-gray-100'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-xs text-gray-500">
                {tool === 'move'
                  ? 'Drag tokens or the background. Scroll to zoom. Delete removes the selected token.'
                  : 'Drag across the map to measure distance.'}
              </span>
              {activeMap.tokens.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (confirm('Remove every token from this map?')) {
                      updateMap(activeMap.id, { tokens: [] });
                      setSelectedId(null);
                    }
                  }}
                  className="ml-auto text-xs px-2 py-1 bg-red-100 text-red-700 rounded hover:bg-red-200"
                >
                  Clear tokens
                </button>
              )}
              <button
                type="button"
                onClick={toggleFull}
                className={`${activeMap.tokens.length > 0 ? '' : 'ml-auto '}text-xs px-2 py-1 rounded bg-ink text-white hover:bg-gray-700`}
              >
                {full ? 'Exit full screen' : '⛶ Full screen'}
              </button>
            </div>
            <div className={`${full ? 'flex-1 min-h-0' : 'h-[70vh] min-h-[320px]'} rounded overflow-hidden border border-gray-300`}>
              <MapCanvas
                map={activeMap}
                imageUrl={imageUrl}
                portraits={portraits}
                icons={iconSrc}
                selectedId={selectedId}
                tool={tool}
                onSelect={setSelectedId}
                onRemoveToken={(id) => {
                  removeToken(activeMap.id, id);
                  if (selectedId === id) setSelectedId(null);
                }}
                onMoveToken={(id, x, y) => updateToken(activeMap.id, id, { x, y })}
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
