import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Maximize, Minus, Plus } from "lucide-react";
import { drawingUrl } from "@/api/deckMapApi";
import { TypeIcon, statusOf } from "./deckMapIcons";

const CABLE_COLORS = { Network: "#0891b2", AV: "#3b82f6", CCTV: "#8b5cf6", Power: "#d97706", Other: "#64748b" };
const DRAG_THRESHOLD = 5;
const MAX_ZOOM = 24; // times the size that fits the window

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

function fitView(size, drawing) {
  const pad = 24;
  const k = Math.max(0.001, Math.min((size.w - pad * 2) / drawing.width, (size.h - pad * 2) / drawing.height));
  return { k, x: (size.w - drawing.width * k) / 2, y: (size.h - drawing.height * k) / 2 };
}

/**
 * The drawing with its devices on top. Positions are stored as a percentage of
 * the drawing itself, so they hold at any zoom, window size or screen.
 */
export default function DeckMapCanvas({
  drawing, devices, cables, colorOf, showDrawing, showLabels, placing, selectedId, cableStart, focus,
  onPlace, onDeviceClick, onCableClick,
}) {
  const boxRef = useRef(null);
  const [size, setSize] = useState(null);
  const [view, setView] = useState(null); // null = fit the drawing to the window
  const [missing, setMissing] = useState(false);
  const pointers = useRef(new Map());
  const gesture = useRef({ start: null, moved: false });

  useLayoutEffect(() => {
    const box = boxRef.current;
    const measure = () => setSize({ w: box.clientWidth, h: box.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  useEffect(() => { setMissing(false); }, [drawing.file]);

  const fit = size ? fitView(size, drawing) : null;
  const current = view || fit;
  const latest = useRef(null);
  latest.current = { fit, current };

  const zoomAt = useCallback((px, py, factor) => {
    const { fit: f, current: v } = latest.current;
    if (!v) return;
    const k = clamp(v.k * factor, f.k * 0.5, f.k * MAX_ZOOM);
    setView({ k, x: px - ((px - v.x) / v.k) * k, y: py - ((py - v.y) / v.k) * k });
  }, []);

  // React's onWheel is passive, so the page would scroll as well.
  useEffect(() => {
    const box = boxRef.current;
    const onWheel = (e) => {
      e.preventDefault();
      const r = box.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-clamp(e.deltaY, -120, 120) * 0.0025));
    };
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => box.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Bring a device picked in the list to the middle of the window.
  useEffect(() => {
    if (!focus || !size) return;
    const { fit: f, current: v } = latest.current;
    const k = Math.max(v.k, f.k * 2.5);
    setView({ k, x: size.w / 2 - (focus.x / 100) * drawing.width * k, y: size.h / 2 - (focus.y / 100) * drawing.height * k });
    // Only when a new device is picked, not on every resize.
  }, [focus]);

  const local = (e) => {
    const r = boxRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onPointerDown = (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.current.set(e.pointerId, local(e));
    if (pointers.current.size === 1) gesture.current = { start: local(e), moved: false };
  };

  const onPointerMove = (e) => {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const now = local(e);
    const g = gesture.current;
    if (!g.moved && pointers.current.size === 1 && Math.hypot(now.x - g.start.x, now.y - g.start.y) < DRAG_THRESHOLD) return;
    if (!g.moved) {
      g.moved = true;
      boxRef.current.setPointerCapture(e.pointerId);
    }
    const others = [...pointers.current].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    pointers.current.set(e.pointerId, now);
    if (others.length) {
      const o = others[0];
      const before = Math.hypot(last.x - o.x, last.y - o.y) || 1;
      zoomAt((now.x + o.x) / 2, (now.y + o.y) / 2, Math.hypot(now.x - o.x, now.y - o.y) / before);
      return;
    }
    const v = latest.current.current;
    const next = { ...v, x: v.x + now.x - last.x, y: v.y + now.y - last.y };
    latest.current.current = next;
    setView(next);
  };

  const onPointerEnd = (e) => pointers.current.delete(e.pointerId);

  /** A click that ends a drag must not place or open anything. */
  const onClickCapture = (e) => {
    if (gesture.current.moved) {
      e.stopPropagation();
      gesture.current.moved = false;
    }
  };

  const onClick = (e) => {
    if (!placing || !current) return;
    const p = local(e);
    const x = ((p.x - current.x) / (drawing.width * current.k)) * 100;
    const y = ((p.y - current.y) / (drawing.height * current.k)) * 100;
    if (x >= 0 && x <= 100 && y >= 0 && y <= 100) onPlace(x, y);
  };

  const toScreen = (pin) => ({
    x: current.x + (pin.x / 100) * drawing.width * current.k,
    y: current.y + (pin.y / 100) * drawing.height * current.k,
  });
  const byId = new Map(devices.map((d) => [d.pin.deviceId, d]));

  return (
    <>
    <div
      ref={boxRef}
      data-testid="deck-canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onPointerLeave={(e) => !boxRef.current.hasPointerCapture(e.pointerId) && onPointerEnd(e)}
      onClickCapture={onClickCapture}
      onClick={onClick}
      className={`absolute inset-0 overflow-hidden select-none touch-none ${placing ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
    >
      {current && (
        <>
          <div
            className="absolute bg-white"
            style={{
              left: current.x, top: current.y, width: drawing.width * current.k, height: drawing.height * current.k,
              opacity: showDrawing ? 1 : 0.04,
            }}
          >
            {!missing && (
              <img
                key={drawing.file} src={drawingUrl(drawing)} alt={`${drawing.name} drawing`} draggable={false}
                onError={() => setMissing(true)} className="w-full h-full max-w-none pointer-events-none"
              />
            )}
          </div>
          {missing && (
            <p className="absolute left-1/2 top-16 -translate-x-1/2 text-sm text-red-300 bg-red-950 border border-red-500/40 rounded-lg px-3 py-2">
              The drawing file could not be loaded.
            </p>
          )}

          <svg className="absolute inset-0 w-full h-full pointer-events-none">
            {cables.map((cable) => {
              const [from, to] = [byId.get(cable.fromDeviceId), byId.get(cable.toDeviceId)];
              if (!from || !to) return null;
              const [a, b] = [toScreen(from.pin), toScreen(to.pin)];
              const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - Math.min(40, Math.hypot(b.x - a.x, b.y - a.y) * 0.15) };
              const d = `M ${a.x} ${a.y} Q ${mid.x} ${mid.y} ${b.x} ${b.y}`;
              const color = CABLE_COLORS[cable.category] || CABLE_COLORS.Other;
              return (
                <g key={cable.id} className="pointer-events-auto cursor-pointer" onClick={(e) => { if (!placing) { e.stopPropagation(); onCableClick(cable); } }}>
                  <path d={d} fill="none" stroke="transparent" strokeWidth="16" />
                  <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeDasharray={cable.status === "planned" ? "7 4" : undefined} />
                  <text
                    x={(a.x + 2 * mid.x + b.x) / 4} y={(a.y + 2 * mid.y + b.y) / 4 - 6} textAnchor="middle" fontSize="11" fontWeight="600"
                    fill={color} stroke="#fff" strokeWidth="3" paintOrder="stroke"
                  >
                    {cable.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {devices.map((device) => {
            const p = toScreen(device.pin);
            if (p.x < -80 || p.y < -80 || p.x > size.w + 80 || p.y > size.h + 80) return null;
            const id = device.pin.deviceId;
            const color = colorOf(device);
            const status = statusOf(device);
            const active = id === selectedId || id === cableStart;
            return (
              <button
                key={id}
                type="button"
                data-device={id}
                onClick={(e) => { if (!placing) { e.stopPropagation(); onDeviceClick(device); } }}
                title={[device.name, device.type.label, device.ip, device.missing ? "No longer in Equipment" : status.label].filter(Boolean).join("\n")}
                className={`absolute flex flex-col items-center -translate-x-1/2 -translate-y-[14px] focus:outline-none group ${active ? "z-20" : "z-10 hover:z-20"}`}
                style={{ left: p.x, top: p.y }}
              >
                <span
                  className="relative w-7 h-7 rounded-md flex items-center justify-center bg-slate-900 group-focus-visible:ring-2 group-focus-visible:ring-cyan-400"
                  style={{ border: `2px solid ${color}`, color, boxShadow: active ? `0 0 0 4px ${color}66` : "0 1px 3px rgba(0,0,0,.45)" }}
                >
                  <TypeIcon icon={device.type.icon} size={15} />
                  {!device.missing && (
                    <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full border-2 border-slate-900" style={{ background: status.dot }} />
                  )}
                </span>
                {(showLabels || active) && (
                  <span className="mt-0.5 px-1 rounded bg-slate-900 text-white text-[11px] leading-4 font-medium whitespace-nowrap max-w-[140px] truncate">
                    {device.tag}
                  </span>
                )}
              </button>
            );
          })}
        </>
      )}
    </div>
      <div className="absolute right-3 bottom-3 z-30 flex flex-col rounded-lg border border-border bg-card shadow-lg overflow-hidden">
        {[
          { label: "Zoom in", icon: Plus, run: () => zoomAt(size.w / 2, size.h / 2, 1.5) },
          { label: "Zoom out", icon: Minus, run: () => zoomAt(size.w / 2, size.h / 2, 1 / 1.5) },
          { label: "Fit drawing", icon: Maximize, run: () => setView(null) },
        ].map(({ label, icon: Icon, run }) => (
          <button key={label} type="button" onClick={run} title={label} aria-label={label} className="w-9 h-9 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary">
            <Icon size={15} />
          </button>
        ))}
      </div>
    </>
  );
}
