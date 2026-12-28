import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Cable, FileUp, Loader2, MapPin, MoreHorizontal, PanelLeft, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { deckMapApi } from "@/api/deckMapApi";
import { createEquipment, listEquipment, updateEquipment } from "@/api/equipmentApi";
import { useAuth } from "@/lib/AuthContext";
import { EQUIPMENT_CHANGED_EVENT, notifyEquipmentChanged } from "@/lib/discoveryRegistration";
import { isDemoModeActive } from "@/lib/platformMode";
import { addServerEventListener } from "@/lib/serverEvents";
import {
  CATEGORY_BY_SYSTEM, SYSTEMS, describeDevice, findPinDevice, isMappable, resolveTypes,
} from "@/lib/topology/deckMapModel";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import CablePathDrawer from "./CablePathDrawer";
import DeckMapCanvas from "./DeckMapCanvas";
import DeckMapDeviceDialog from "./DeckMapDeviceDialog";
import DeckMapDevicePanel from "./DeckMapDevicePanel";
import DeckMapLayers, { TypeDialog } from "./DeckMapLayers";
import { DrawingDropzone, DrawingImportDialog } from "./DeckMapUploader";
import { DeviceEditModal } from "./DeviceEditModal";
import DevicePinDrawer from "./DevicePinDrawer";

const PREFS_KEY = "waveguard-deck-map-view";
const DEFAULT_PREFS = { drawingId: "", groupBy: "type", hiddenTypes: [], hiddenSystems: [], showDrawing: true, showCables: true, showLabels: true };

/** Which layers are on is a viewing choice, so it is kept per browser like the last open tab. */
function usePrefs() {
  const [prefs, setPrefs] = useState(() => {
    try {
      return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(PREFS_KEY) || "{}") };
    } catch {
      return DEFAULT_PREFS;
    }
  });
  const update = useCallback((patch) => setPrefs((prev) => ({ ...prev, ...(typeof patch === "function" ? patch(prev) : patch) })), []);
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch { /* private browsing */ }
  }, [prefs]);
  return [prefs, update];
}

/** The saved deck map, kept current when someone else changes it. */
function useDeckMap() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const accept = useCallback((next) => setData((prev) => (prev && prev.rev > next.rev ? prev : next)), []);
  const load = useCallback(async () => {
    try {
      accept((await deckMapApi.load()).deckMap);
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }, [accept]);
  useEffect(() => {
    load();
    return addServerEventListener("data-changed", ({ path = "" }) => {
      if (/\/(deck-map|backups|platform)|resetPlatform/.test(path)) load();
    });
  }, [load]);
  return { data, error, load, accept };
}

function useEquipment(topologyData) {
  const [rows, setRows] = useState([]);
  const load = useCallback(() => listEquipment().then(setRows).catch((err) => toast.error(err.message)), []);
  useEffect(() => {
    load();
    window.addEventListener(EQUIPMENT_CHANGED_EVENT, load);
    return () => window.removeEventListener(EQUIPMENT_CHANGED_EVENT, load);
  }, [load]);
  return useMemo(() => {
    const live = new Map((topologyData?.devices || []).map((d) => [d.id, d.status]));
    // Without an IP nothing checks the device, so any stored status means nothing.
    return rows.map((e) => ({ ...e, status: e.ip ? live.get(e.id) || e.status : "unknown" }));
  }, [rows, topologyData]);
}

function DrawingTab({ drawing, index, count, active, canEdit, onOpen, onRename, onMove, onReplace, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(drawing.name);
  const ref = useRef(null);
  useEffect(() => { if (active) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [active]);

  const start = () => { setName(drawing.name); setEditing(true); };
  const finish = () => {
    setEditing(false);
    if (name.trim() && name.trim() !== drawing.name) onRename(name.trim());
  };

  return (
    <div ref={ref} className={`flex items-center flex-shrink-0 border-b-2 ${active ? "border-primary" : "border-transparent"}`}>
      {editing ? (
        <input
          autoFocus value={name} maxLength={120} aria-label="Drawing name" onFocus={(e) => e.target.select()}
          onChange={(e) => setName(e.target.value)} onBlur={finish}
          onKeyDown={(e) => { if (e.key === "Enter") finish(); if (e.key === "Escape") setEditing(false); }}
          className="h-8 mx-2 px-2 w-44 rounded-md bg-secondary border border-primary/50 text-sm text-foreground focus:outline-none"
        />
      ) : (
        <button
          type="button" role="tab" aria-selected={active} onClick={onOpen} onDoubleClick={canEdit ? start : undefined}
          title={canEdit ? "Double-click to rename" : undefined}
          className={`h-10 pl-3 text-sm whitespace-nowrap max-w-[220px] truncate ${canEdit && active ? "pr-1" : "pr-3"} ${active ? "text-foreground font-semibold" : "text-muted-foreground hover:text-foreground"}`}
        >
          {drawing.name}
        </button>
      )}
      {canEdit && active && !editing && (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`Options for ${drawing.name}`} className="p-1.5 mr-1 rounded text-muted-foreground hover:text-foreground hover:bg-secondary">
            <MoreHorizontal size={14} />
          </DropdownMenuTrigger>
          {/* Focus must not jump back to the trigger, or it closes the rename box. */}
          <DropdownMenuContent align="start" onCloseAutoFocus={(e) => e.preventDefault()}>
            <DropdownMenuItem onSelect={() => setTimeout(start)}><Pencil /> Rename</DropdownMenuItem>
            <DropdownMenuItem onSelect={onReplace}><FileUp /> Replace file, keep devices</DropdownMenuItem>
            <DropdownMenuItem disabled={index === 0} onSelect={() => onMove(index - 1)}><ArrowLeft /> Move left</DropdownMenuItem>
            <DropdownMenuItem disabled={index === count - 1} onSelect={() => onMove(index + 1)}><ArrowRight /> Move right</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-red-400 focus:text-red-400"><Trash2 /> Delete drawing</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export default function DeckMapTab({ topologyData }) {
  const { user } = useAuth();
  const canEdit = Boolean(user) && user.role !== "viewer" && !isDemoModeActive();
  const { data, error, load, accept } = useDeckMap();
  const equipment = useEquipment(topologyData);
  const [prefs, setPrefs] = usePrefs();

  const [panelOpen, setPanelOpen] = useState(() => window.innerWidth >= 768);
  const [panel, setPanel] = useState("devices");
  const [placing, setPlacing] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [focus, setFocus] = useState(null);
  const [cableMode, setCableMode] = useState(false);
  const [cableStart, setCableStart] = useState(null);
  const [newCable, setNewCable] = useState(null);
  const [openCable, setOpenCable] = useState(null);
  const [incoming, setIncoming] = useState(null); // { file, replacing }
  const [deleting, setDeleting] = useState(null);
  const [adding, setAdding] = useState(null); // name typed in the search box
  const [editingType, setEditingType] = useState(null);
  const [editingDetails, setEditingDetails] = useState(null);
  const fileRef = useRef(null);
  const replaceRef = useRef(null);

  const drawings = useMemo(() => data?.drawings || [], [data]);
  const drawing = drawings.find((d) => d.id === prefs.drawingId) || drawings[0] || null;
  const types = useMemo(() => resolveTypes(data?.types), [data?.types]);
  const byType = prefs.groupBy === "type";
  const layers = byType ? types : SYSTEMS;
  const groupOf = useCallback((d) => (byType ? d.typeId : d.systemId), [byType]);
  const colorOf = useCallback((d) => (byType ? d.type : SYSTEMS.find((s) => s.id === d.systemId)).color, [byType]);

  const describe = useCallback((row, meta) => {
    const d = describeDevice(row, meta, types);
    return { ...d, type: types.find((t) => t.id === d.typeId) };
  }, [types]);
  /** After a full re-import, rows found again by name keep the id their pin and tag were saved under. */
  const savedIds = useMemo(() => {
    const map = new Map();
    for (const pin of drawings.flatMap((d) => d.pins)) {
      const row = findPinDevice(pin, equipment);
      if (row && row.id !== pin.deviceId) map.set(row.id, pin.deviceId);
    }
    return map;
  }, [drawings, equipment]);
  const devices = useMemo(
    () => equipment.filter(isMappable)
      .map((e) => ({ ...e, savedId: savedIds.get(e.id) || e.id }))
      .map((e) => describe(e, data?.devices?.[e.savedId]))
      .sort((a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true })),
    [equipment, savedIds, data?.devices, describe]
  );

  /** Devices on the open drawing. */
  const placed = useMemo(() => (drawing?.pins || []).map((pin) => {
    const row = findPinDevice(pin, equipment);
    return { ...describe(row || { id: pin.deviceId, name: pin.name || "Unknown device" }, data.devices[pin.deviceId]), pin, missing: !row };
  }), [drawing, equipment, data?.devices, describe]);

  const placedOn = useMemo(() => {
    const map = new Map();
    for (const d of drawings) for (const p of d.pins) map.set(p.deviceId, [...(map.get(p.deviceId) || []), d]);
    return map;
  }, [drawings]);

  const hiddenTypes = useMemo(() => new Set(prefs.hiddenTypes), [prefs.hiddenTypes]);
  const hiddenSystems = useMemo(() => new Set(prefs.hiddenSystems), [prefs.hiddenSystems]);
  const visible = placed.filter((d) => !hiddenTypes.has(d.typeId) && !hiddenSystems.has(d.systemId));
  const counts = {};
  for (const d of placed) counts[groupOf(d)] = (counts[groupOf(d)] || 0) + 1;
  const hiddenKey = byType ? "hiddenTypes" : "hiddenSystems";
  const hidden = byType ? hiddenTypes : hiddenSystems;
  const selected = placed.find((d) => d.pin.deviceId === selectedId) || null;

  /** Save on the server, then show what it stored. Returns the answer, or null when it failed. */
  const save = async (request, done) => {
    try {
      const answer = await request;
      accept(answer.deckMap);
      if (done) toast.success(done);
      return answer;
    } catch (err) {
      toast.error(err.message);
      return null;
    }
  };

  const stopTools = () => {
    setPlacing(null);
    setCableMode(false);
    setCableStart(null);
    setNewCable(null);
    setOpenCable(null);
  };
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") stopTools(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const openDrawing = (id) => {
    stopTools();
    setSelectedId(null);
    setFocus(null);
    setPrefs({ drawingId: id });
  };

  /** A device being placed or looked up must be on layers that are switched on. */
  const reveal = (device) => setPrefs((p) => ({
    hiddenTypes: p.hiddenTypes.filter((t) => t !== device.typeId),
    hiddenSystems: p.hiddenSystems.filter((s) => s !== device.systemId),
  }));
  const closePanelOnPhone = () => { if (window.innerWidth < 768) setPanelOpen(false); };

  const startPlacing = (device, pinId = device.savedId || device.id) => {
    const same = placing?.pinId === pinId;
    stopTools();
    setSelectedId(null);
    if (same) return;
    reveal(device);
    setPlacing({ pinId, device });
    closePanelOnPhone();
  };

  const placeAt = async (x, y) => {
    const { pinId, device } = placing;
    setPlacing(null);
    if (await save(deckMapApi.placeDevice(drawing.id, { id: pinId, name: device.name }, x, y))) setSelectedId(pinId);
  };

  const locate = (device) => {
    const pin = drawing.pins.find((p) => p.deviceId === device.savedId);
    stopTools();
    reveal(device);
    setSelectedId(device.savedId);
    setFocus({ ...pin });
    closePanelOnPhone();
  };

  const clickDevice = (device) => {
    const id = device.pin.deviceId;
    if (!cableMode) {
      setOpenCable(null);
      setNewCable(null);
      setSelectedId(id);
    } else if (!cableStart) setCableStart(id);
    else if (cableStart === id) setCableStart(null);
    else {
      setNewCable({ from: cableStart, to: id });
      setCableMode(false);
      setCableStart(null);
    }
  };

  const startCable = (from = null) => {
    stopTools();
    setSelectedId(null);
    setCableMode(true);
    setCableStart(from);
    setPrefs({ showCables: true });
  };

  const addDrawing = async (picture) => {
    const answer = await deckMapApi.addDrawing(picture);
    accept(answer.deckMap);
    setSelectedId(null);
    setPrefs({ drawingId: answer.drawingId });
    toast.success(`${picture.name} saved`);
  };
  const replaceFile = async (picture) => {
    accept((await deckMapApi.replaceFile(incoming.replacing.id, picture)).deckMap);
    toast.success("Drawing file replaced");
  };

  const addDevice = async ({ name, tag, typeId, system, model, location, ip }) => {
    const all = await listEquipment();
    // The server merges a new device into any with the same name or IP, which would overwrite that one.
    const clash = all.find((e) => (e.name || "").trim().toLowerCase() === name.toLowerCase()) || (ip && all.find((e) => e.ip === ip));
    if (clash) throw new Error(`"${clash.name}"${clash.ip ? ` (${clash.ip})` : ""} is already in Equipment. Search for it, or use another name${ip ? " or IP" : ""}.`);
    const created = await createEquipment({
      name, model, location, ip, category: CATEGORY_BY_SYSTEM[system], status: "unknown", inventoryOnly: true, waveguardClassification: "inventory",
    });
    notifyEquipmentChanged();
    const meta = { tag: tag === name ? "" : tag, type: typeId, system };
    await save(deckMapApi.updateDevice(created.id, meta), `${tag || name} added to Equipment`);
    if (drawing) startPlacing(describe(created, meta));
  };

  const saveDetails = async (form) => {
    try {
      await updateEquipment(editingDetails.id, form);
      notifyEquipmentChanged();
      setEditingDetails(null);
      toast.success("Device saved");
    } catch (err) {
      toast.error(err.message);
    }
  };

  const setHidden = (ids) => setPrefs({ [hiddenKey]: ids });

  if (!data) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
        {error ? (
          <>
            <p role="alert" className="text-red-400">{error}</p>
            <button type="button" onClick={load} className="text-primary hover:underline">Try again</button>
          </>
        ) : <p className="flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading drawings…</p>}
      </div>
    );
  }

  const cableEnds = newCable && [newCable.from, newCable.to].map((id) => placed.find((d) => d.pin.deviceId === id));
  const hint = placing
    ? <><MapPin size={13} /> Click the drawing to place <b>{placing.device.tag}</b></>
    : cableMode && <><Cable size={13} /> Click the {cableStart ? "device at the other end" : "first device"}</>;

  return (
    <div className="h-full flex flex-col bg-background">
      {/* Drawings */}
      <div className="flex items-center border-b border-border bg-card flex-shrink-0">
        <button
          type="button" onClick={() => setPanelOpen((o) => !o)} aria-expanded={panelOpen} title="Devices and layers" aria-label="Devices and layers"
          className={`h-10 px-3 border-r border-border hover:bg-secondary ${panelOpen ? "text-primary" : "text-muted-foreground"}`}
        >
          <PanelLeft size={15} />
        </button>
        <div role="tablist" aria-label="Drawings" className="flex items-center overflow-x-auto min-w-0">
          {drawings.map((d, i) => (
            <DrawingTab
              key={d.id} drawing={d} index={i} count={drawings.length} active={d.id === drawing?.id} canEdit={canEdit}
              onOpen={() => d.id !== drawing?.id && openDrawing(d.id)}
              onRename={(name) => save(deckMapApi.updateDrawing(d.id, { name }))}
              onMove={(index) => save(deckMapApi.updateDrawing(d.id, { index }))}
              onReplace={() => replaceRef.current?.click()}
              onDelete={() => setDeleting(d)}
            />
          ))}
        </div>
        {canEdit && (
          <button type="button" onClick={() => fileRef.current?.click()} className="h-10 px-3 text-sm text-primary flex items-center gap-1.5 whitespace-nowrap flex-shrink-0 hover:bg-secondary">
            <Plus size={14} /> Add drawing
          </button>
        )}
        {drawing && (
          <div className="ml-auto flex items-center flex-shrink-0 border-l border-border">
            <button type="button" aria-pressed={prefs.showLabels} onClick={() => setPrefs((p) => ({ showLabels: !p.showLabels }))} title="Show or hide tags"
              className={`h-10 px-3 text-xs flex items-center gap-1.5 hover:bg-secondary ${prefs.showLabels ? "text-primary" : "text-muted-foreground"}`}>
              <Tag size={13} /> <span className="hidden lg:inline">Tags</span>
            </button>
            {canEdit && (
              <button type="button" aria-pressed={cableMode} onClick={() => (cableMode ? stopTools() : startCable())} title="Draw a cable path"
                className={`h-10 px-3 text-xs flex items-center gap-1.5 whitespace-nowrap hover:bg-secondary ${cableMode ? "text-primary" : "text-muted-foreground"}`}>
                <Cable size={13} /> <span className="hidden lg:inline">Draw cable</span>
              </button>
            )}
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*,.pdf" className="hidden" data-testid="add-drawing-file"
          onChange={(e) => { if (e.target.files[0]) setIncoming({ file: e.target.files[0] }); e.target.value = ""; }} />
        <input ref={replaceRef} type="file" accept="image/*,.pdf" className="hidden" data-testid="replace-drawing-file"
          onChange={(e) => { if (e.target.files[0]) setIncoming({ file: e.target.files[0], replacing: drawing }); e.target.value = ""; }} />
      </div>

      <div className="flex-1 min-h-0 flex relative">
        {/* Devices and layers */}
        {panelOpen && (
          <div className="absolute inset-y-0 left-0 z-40 w-72 md:static flex-shrink-0 border-r border-border bg-card flex flex-col">
            <div role="tablist" aria-label="Panel" className="flex border-b border-border">
              {[["devices", "Devices"], ["layers", "Layers"]].map(([key, label]) => (
                <button key={key} type="button" role="tab" aria-selected={panel === key} onClick={() => setPanel(key)}
                  className={`flex-1 h-10 text-sm border-b-2 -mb-px ${panel === key ? "border-primary text-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 px-3 pt-3">
              <span className="text-xs text-muted-foreground">Group by</span>
              <div className="flex rounded-lg border border-border overflow-hidden">
                {[["type", "Type"], ["system", "System"]].map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={prefs.groupBy === key} onClick={() => setPrefs({ groupBy: key })}
                    className={`px-3 h-7 text-xs ${prefs.groupBy === key ? "bg-primary/15 text-primary font-medium" : "text-muted-foreground hover:text-foreground"}`}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {panel === "devices" ? (
              <DeckMapDevicePanel
                devices={devices} layers={layers} groupOf={groupOf} colorOf={colorOf} drawing={drawing} placedOn={placedOn}
                placingId={placing?.pinId} selectedId={selectedId} canEdit={canEdit}
                onPlace={(d) => startPlacing(d)} onLocate={locate} onAdd={setAdding}
              />
            ) : (
              <DeckMapLayers
                layers={layers} counts={counts} hidden={hidden} byType={byType} canEdit={canEdit}
                showDrawing={prefs.showDrawing} showCables={prefs.showCables} cableCount={drawing?.cables.length || 0}
                onToggle={(id) => setHidden(hidden.has(id) ? [...hidden].filter((h) => h !== id) : [...hidden, id])}
                onOnly={(id) => setHidden(layers.map((l) => l.id).filter((l) => l !== id))}
                onSetAll={(on) => setPrefs(on ? { hiddenTypes: [], hiddenSystems: [] } : { [hiddenKey]: layers.map((l) => l.id) })}
                onToggleDrawing={() => setPrefs((p) => ({ showDrawing: !p.showDrawing }))}
                onToggleCables={() => setPrefs((p) => ({ showCables: !p.showCables }))}
                onEditType={setEditingType} onAddType={() => setEditingType("new")}
              />
            )}
          </div>
        )}

        {/* Drawing */}
        <div className="flex-1 min-w-0 relative flex">
          {drawing ? (
            <DeckMapCanvas
              key={drawing.id} drawing={drawing} devices={visible} cables={prefs.showCables ? drawing.cables : []} colorOf={colorOf}
              showDrawing={prefs.showDrawing} showLabels={prefs.showLabels} placing={Boolean(placing)} selectedId={selectedId}
              cableStart={cableStart} focus={focus} onPlace={placeAt} onDeviceClick={clickDevice}
              onCableClick={(c) => { setSelectedId(null); setNewCable(null); setOpenCable(c); }}
            />
          ) : (
            <DrawingDropzone canEdit={canEdit} onFile={(file) => setIncoming({ file })} />
          )}
          {hint && (
            <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-lg bg-card border border-primary/40 text-sm text-foreground shadow-lg max-w-[92%]">
              {hint}
              <button type="button" onClick={stopTools} aria-label="Cancel" className="p-1 rounded text-muted-foreground hover:text-foreground"><X size={14} /></button>
            </div>
          )}
          {drawing && placed.length > visible.length && !hint && (
            <button type="button" onClick={() => setPrefs({ hiddenTypes: [], hiddenSystems: [] })}
              className="absolute top-3 left-3 z-20 px-2.5 py-1.5 rounded-lg bg-card border border-border text-xs text-muted-foreground hover:text-foreground shadow">
              {placed.length - visible.length} hidden by layers. Show all
            </button>
          )}
          {openCable && (
            <div className="absolute left-3 bottom-3 z-30 w-64 rounded-lg bg-card border border-border shadow-lg p-3 text-xs">
              <div className="flex items-start gap-2">
                <p className="text-sm font-semibold text-foreground flex-1 break-words">{openCable.label}</p>
                <button type="button" onClick={() => setOpenCable(null)} aria-label="Close cable" className="text-muted-foreground hover:text-foreground"><X size={14} /></button>
              </div>
              <p className="text-muted-foreground mt-1">{[openCable.category, openCable.type, openCable.status].filter(Boolean).join(", ")}</p>
              {openCable.notes && <p className="text-muted-foreground mt-1 whitespace-pre-wrap">{openCable.notes}</p>}
              {canEdit && (
                <button type="button" className="mt-2 text-red-400 hover:underline"
                  onClick={async () => { if (await save(deckMapApi.removeCable(drawing.id, openCable.id), "Cable path deleted")) setOpenCable(null); }}>
                  Delete cable path
                </button>
              )}
            </div>
          )}
        </div>

        {selected && (
          <DevicePinDrawer
            device={selected} types={types} color={colorOf(selected)} canEdit={canEdit}
            onSave={(changes) => { save(deckMapApi.updateDevice(selected.pin.deviceId, changes), "Saved"); }}
            onMove={() => startPlacing(selected, selected.pin.deviceId)}
            onCable={() => startCable(selected.pin.deviceId)}
            onEditDetails={() => setEditingDetails(selected)}
            onRemove={async () => { if (await save(deckMapApi.removeDevice(drawing.id, selected.pin.deviceId), `${selected.tag} taken off this drawing`)) setSelectedId(null); }}
            onClose={() => setSelectedId(null)}
          />
        )}
        {cableEnds?.every(Boolean) && (
          <CablePathDrawer
            fromDevice={{ id: newCable.from, name: cableEnds[0].tag }} toDevice={{ id: newCable.to, name: cableEnds[1].tag }}
            onSave={async (cable) => { if (await save(deckMapApi.addCable(drawing.id, cable), "Cable path saved")) setNewCable(null); }}
            onClose={() => setNewCable(null)}
          />
        )}
      </div>

      {incoming && (
        <DrawingImportDialog
          file={incoming.file} replacing={incoming.replacing} onSave={incoming.replacing ? replaceFile : addDrawing} onClose={() => setIncoming(null)}
        />
      )}
      {adding !== null && (
        <DeckMapDeviceDialog initialName={adding} types={types} tags={devices.map((d) => d.tag)} onSave={addDevice} onClose={() => setAdding(null)} />
      )}
      {editingType && (
        <TypeDialog
          type={editingType === "new" ? null : editingType}
          onSave={(type) => save(deckMapApi.saveType(editingType === "new" ? `type-${Date.now().toString(36)}` : editingType.id, type), "Type saved")}
          onRemove={() => save(deckMapApi.removeType(editingType.id), editingType.custom ? "Type deleted" : "Type reset")}
          onClose={() => setEditingType(null)}
        />
      )}
      {editingDetails && <DeviceEditModal device={editingDetails} onSubmit={saveDetails} onClose={() => setEditingDetails(null)} />}
      <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the drawing, the {deleting?.pins.length || 0} device positions on it and its cable paths. The devices stay in Equipment.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={() => { setSelectedId(null); save(deckMapApi.removeDrawing(deleting.id), "Drawing deleted"); }}>Delete drawing</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
