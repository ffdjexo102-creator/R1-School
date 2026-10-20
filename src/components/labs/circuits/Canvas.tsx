import { useEffect, useRef, useState } from "react";
import { Crosshair, Minus, Plus, Scan, MousePointer2 } from "lucide-react";
import {
  componentPins,
  createComponent,
  endpointPosition,
  formatEngineering,
} from "@/lib/labs/circuits/model";
import { addJunction, crossings, nextId, wirePoints } from "@/lib/labs/circuits/editor";
import { Symbol } from "./Symbol";
import { endpointKey, junction, pin } from "@/lib/labs/circuits/types";
import {
  ZOOM_MAX,
  ZOOM_MIN,
  fitCamera,
  viewportDims,
} from "@/lib/labs/circuits/viewport";
import {
  isCoarsePointerNow,
  pinchFrame,
  pinchRatio,
  TOUCH_HIT_RADIUS_PX,
} from "@/lib/labs/shared/gestures";
import type {
  CircuitDocument,
  ComponentType,
  Endpoint,
  Netlist,
  Point,
  Solution,
} from "@/lib/labs/circuits/types";

export type Tool =
  | "select"
  | "wire"
  | "junction"
  | "voltageProbe"
  | "currentProbe"
  | "label"
  | "pan"
  | `place:${ComponentType}`;
export const units: Record<ComponentType, string> = {
  resistor: "ohm",
  capacitor: "F",
  inductor: "H",
  diode: "",
  voltage: "V",
  current: "A",
  switch: "ohm",
  ground: "",
  battery: "V",
  bulb: "ohm",
  led: "V",
  ammeter: "A",
  voltmeter: "V",
};
const prefixes: Record<ComponentType, string> = {
  resistor: "R",
  capacitor: "C",
  inductor: "L",
  diode: "D",
  voltage: "V",
  current: "I",
  switch: "S",
  ground: "G",
  battery: "BAT",
  bulb: "LAMP",
  led: "LED",
  ammeter: "A",
  voltmeter: "VM",
};
const colors = [
  "#e28058",
  "#75a4ae",
  "#b3a275",
  "#99ad79",
  "#b497c5",
  "#d57e91",
];
type Props = {
  doc: CircuitDocument;
  onChange: (d: CircuitDocument) => boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
  tool: Tool;
  onTool: (t: Tool) => void;
  netlist: Netlist | null;
  highlighted: string | null;
  onHighlight: (id: string | null) => void;
  solution: Solution | null;
  fitKey: number;
};
const snap = (p: Point): Point => ({
  x: Math.round(p.x / 20) * 20,
  y: Math.round(p.y / 20) * 20,
});

/* Hit half-extents in WORLD units.
   The schematic's viewBox is in world units, so a screen-space touch floor has
   to be divided by the current zoom to stay a constant size on screen.

   With a mouse these are bit-for-bit the values that were always there: a pin
   circle of r=10, a junction circle of r=11, and the visible 10x10 bend box
   (half-extent 5, i.e. `x = p.x - 5; width = "10"`). Each seed is the SAME
   number as its desktop value, which is what makes the mouse path identical.

   `hitRadius()` from the shared gesture module is deliberately NOT used here:
   it is zoom-unaware, and these targets must keep a constant SCREEN size as the
   schematic zooms. Only the touch floor itself is shared. */
export function schematicHitRadii(scale: number, coarse: boolean) {
  const px = (screenPx: number) =>
    Math.max(screenPx / scale, coarse ? TOUCH_HIT_RADIUS_PX / scale : 0);
  return {
    pin: Math.max(10, px(10)),
    junction: Math.max(11, px(11)),
    bend: Math.max(5, px(5)),
  };
}

export default function Canvas({
  doc,
  onChange,
  selected,
  onSelect,
  tool,
  onTool,
  netlist,
  highlighted,
  onHighlight,
  solution,
  fitKey,
}: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 800, height: 450 });
  const [camera, setCamera] = useState({ x: 30, y: 80, scale: 1 });
  const [preview, setPreview] = useState<CircuitDocument | null>(null);
  const [wiring, setWiring] = useState<{ a: Endpoint; bends: Point[] } | null>(
    null,
  );
  const [pointer, setPointer] = useState<Point>({ x: 0, y: 0 });
  const drag = useRef<{
    kind: "component" | "junction" | "bend" | "pan";
    id: string;
    index?: number;
    start: Point;
    doc: CircuitDocument;
    camera: typeof camera;
    moved: boolean;
  } | null>(null);
  /* Touch navigation. There is no wheel and no middle button on a phone, so
     two fingers are the only way to reach an already-built schematic. A
     second finger cancels any one-finger edit in progress — a half-applied
     drag is never left behind by a pinch. */
  const pointers = useRef(new Map<number, { clientX: number; clientY: number }>());
  const pinch = useRef<{ frame: ReturnType<typeof pinchFrame>; scale: number } | null>(null);
  const [coarse, setCoarse] = useState(false);
  const shown = preview ?? doc;
  function fit() {
    // Bounding-box → camera math lives in lib/labs/circuits/viewport so the
    // scale stays finite and strictly positive even for a hidden (0×0) or
    // narrower-than-chrome container. fitCamera([]) is the empty-circuit
    // default viewport.
    setCamera(
      fitCamera(
        [
          ...doc.components,
          ...doc.junctions,
          ...doc.wires.flatMap((w) => w.bends),
        ],
        size,
      ),
    );
  }
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    if (svg.current) observer.observe(svg.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    fit();
    setWiring(null);
    setPreview(null);
  }, [fitKey, size.width, size.height]);
  useEffect(() => {
    if (tool !== "wire") setWiring(null);
  }, [tool]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        drag.current = null;
        setPreview(null);
        setWiring(null);
      }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const bounds = el.getBoundingClientRect(),
        px = event.clientX - bounds.left,
        py = event.clientY - bounds.top;
      setCamera((c) => {
        if (event.shiftKey)
          return { ...c, x: c.x + (event.deltaY + event.deltaX) / c.scale };
        const scale = Math.max(
          ZOOM_MIN,
          Math.min(ZOOM_MAX, c.scale * Math.exp(-event.deltaY * 0.0015)),
        );
        return {
          x: c.x + px / c.scale - px / scale,
          y: c.y + py / c.scale - py / scale,
          scale,
        };
      });
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  function world(event: { clientX: number; clientY: number }) {
    const bounds = svg.current!.getBoundingClientRect();
    return {
      x: camera.x + (event.clientX - bounds.left) / camera.scale,
      y: camera.y + (event.clientY - bounds.top) / camera.scale,
    };
  }
  function currentPinch() {
    const pts = Array.from(pointers.current.values()) as [
      { clientX: number; clientY: number },
      { clientX: number; clientY: number },
    ];
    return pinchFrame(pts[0], pts[1]);
  }
  function abortEdit() {
    drag.current = null;
    setPreview(null);
  }
  function startDrag(
    event: React.PointerEvent,
    kind: "component" | "junction" | "bend",
    id: string,
    index?: number,
  ) {
    if (event.button !== 0) return;
    event.stopPropagation();
    if (event.pointerType !== "mouse") {
      if (!coarse) setCoarse(isCoarsePointerNow());
      pointers.current.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
      });
    }
    drag.current = {
      kind,
      id,
      index,
      start: world(event),
      doc,
      camera,
      moved: false,
    };
    svg.current!.setPointerCapture(event.pointerId);
    onSelect(id);
  }
  function probe(anchor?: Endpoint, componentId?: string) {
    const next = structuredClone(doc),
      id = nextId(next, "P"),
      color = colors[next.probes.length % colors.length];
    if (anchor)
      next.probes.push({
        id,
        name: `V(${endpointKey(anchor)})`,
        kind: "voltage",
        anchor,
        color,
      });
    else if (componentId)
      next.probes.push({
        id,
        name: `I(${componentId})`,
        kind: "current",
        componentId,
        color,
      });
    if (onChange(next)) onSelect(id);
  }
  function endpointClick(event: React.PointerEvent, anchor: Endpoint) {
    if (event.button !== 0 || tool === "pan") return;
    event.stopPropagation();
    if (tool === "wire") {
      if (!wiring) setWiring({ a: anchor, bends: [] });
      else if (endpointKey(wiring.a) !== endpointKey(anchor)) {
        const next = structuredClone(doc);
        next.wires.push({
          id: nextId(next, "W"),
          a: wiring.a,
          b: anchor,
          bends: wiring.bends,
        });
        if (onChange(next)) setWiring(null);
      } else setWiring(null);
    } else if (tool === "voltageProbe") probe(anchor);
    else if (tool === "label") {
      const next = structuredClone(doc),
        id = nextId(next, "NET");
      next.labels.push({ id, name: id, anchor });
      if (onChange(next)) {
        onSelect(id);
        onTool("select");
      }
    } else {
      onHighlight(netlist?.endpointNets[endpointKey(anchor)] ?? null);
      if (anchor.kind === "junction")
        startDrag(event, "junction", anchor.junctionId);
      else onSelect(anchor.componentId);
    }
  }
  function background(event: React.PointerEvent) {
    if (event.pointerType !== "mouse") {
      if (!coarse) setCoarse(isCoarsePointerNow());
      pointers.current.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
      });
      if (pointers.current.size >= 2) {
        /* Second finger: navigation takes over and the one-finger edit that
           was in flight is abandoned rather than half-committed. */
        abortEdit();
        pinch.current = { frame: currentPinch(), scale: camera.scale };
        return;
      }
    }
    if (event.button === 1 || (event.button === 0 && tool === "pan")) {
      event.preventDefault();
      drag.current = {
        kind: "pan",
        id: "",
        start: { x: event.clientX, y: event.clientY },
        doc,
        camera,
        moved: false,
      };
      svg.current!.setPointerCapture(event.pointerId);
      return;
    }
    if (event.button !== 0) return;
    const p = snap(world(event));
    if (tool.startsWith("place:")) {
      const type = tool.slice(6) as ComponentType,
        next = structuredClone(doc),
        id = nextId(next, prefixes[type]);
      next.components.push(createComponent(type, id, p.x, p.y));
      if (onChange(next)) {
        onSelect(id);
        onTool("select");
      }
    } else if (tool === "junction") {
      const result = addJunction(doc, p);
      if (onChange(result.doc))
        onSelect(
          result.anchor.kind === "junction" ? result.anchor.junctionId : null,
        );
    } else if (tool === "wire" && wiring)
      setWiring({ ...wiring, bends: [...wiring.bends, p] });
    else {
      onSelect(null);
      onHighlight(null);
    }
  }
  function move(event: React.PointerEvent) {
    if (pointers.current.has(event.pointerId)) {
      pointers.current.set(event.pointerId, {
        clientX: event.clientX,
        clientY: event.clientY,
      });
    }
    if (pointers.current.size >= 2) {
      const prev = pinch.current;
      const next = currentPinch();
      if (!prev || !next || !prev.frame || !svg.current) return;
      const bounds = svg.current.getBoundingClientRect();
      const startScale = prev.scale;
      const scale = Math.max(
        ZOOM_MIN,
        Math.min(ZOOM_MAX, startScale * pinchRatio(prev.frame, next)),
      );
      /* Keep the world point under the gesture midpoint pinned under it as it
         travels — the same rule the wheel handler uses, expressed in one
         equation so pinch and wheel zoom behave identically. */
      const worldX = startScale * camera.x + (prev.frame.cx - bounds.left);
      const worldY = startScale * camera.y + (prev.frame.cy - bounds.top);
      setCamera({
        scale,
        x: (worldX - (next.cx - bounds.left)) / scale,
        y: (worldY - (next.cy - bounds.top)) / scale,
      });
      /* `scale` (not `prev.scale`) is carried forward: a pinch arrives as dozens of
         incremental move events, and re-applying each increment to the
         gesture's STARTING scale would make every step overwrite the last
         instead of compounding — the zoom would barely move. */
      pinch.current = { frame: next, scale };
      return;
    }
    const p = world(event);
    setPointer(snap(p));
    const d = drag.current;
    if (!d) return;
    if (d.kind === "pan") {
      setCamera({
        ...d.camera,
        x: d.camera.x - (event.clientX - d.start.x) / d.camera.scale,
        y: d.camera.y - (event.clientY - d.start.y) / d.camera.scale,
      });
      return;
    }
    const delta = snap({ x: p.x - d.start.x, y: p.y - d.start.y });
    d.moved = delta.x !== 0 || delta.y !== 0;
    const next = structuredClone(d.doc);
    const target =
      d.kind === "component"
        ? next.components.find((c) => c.id === d.id)
        : d.kind === "junction"
          ? next.junctions.find((j) => j.id === d.id)
          : next.wires.find((w) => w.id === d.id)?.bends[d.index!];
    if (target) {
      target.x += delta.x;
      target.y += delta.y;
    }
    setPreview(next);
  }
  function finish(event: React.PointerEvent) {
    const wasPinching = pointers.current.size >= 2;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (wasPinching) {
      /* Navigation owned the sequence: no edit to commit, and the remaining
         finger must not resume the drag the pinch interrupted. */
      abortEdit();
      if (svg.current?.hasPointerCapture(event.pointerId))
        svg.current.releasePointerCapture(event.pointerId);
      return;
    }
    if (drag.current?.moved && preview) onChange(preview);
    drag.current = null;
    setPreview(null);
    if (svg.current?.hasPointerCapture(event.pointerId))
      svg.current.releasePointerCapture(event.pointerId);
  }
  const crossingPoints = crossings(shown);
  const { pin: pinHit, junction: junctionHit, bend: bendHit } =
    schematicHitRadii(camera.scale, coarse);
  const hint = tool.startsWith("place:")
    ? `Click the grid to place a ${tool.slice(6)}`
    : (
        {
          select: "Select a part to inspect. Drag to move.",
          wire: wiring
            ? "Click to bend. Finish on a pin or junction. Esc cancels."
            : "Click a pin or junction to start a wire.",
          junction:
            "Click a wire or crossing to join all segments under the dot.",
          voltageProbe: "Click a pin or junction to measure voltage.",
          currentProbe: "Click a component to measure signed current.",
          label: "Click a pin or junction, then name the net in the inspector.",
          pan: "Drag to pan. Scroll to zoom at the cursor.",
        } as Record<string, string>
      )[tool];
  // Render boundary: viewportDims() guarantees finite, strictly positive
  // SVG dimensions whatever the container/camera state (hidden panel,
  // pre-layout flash, restored zoom). Negative viewBox/<rect> dimensions
  // are a browser error; negative X/Y origins remain legitimate.
  const view = viewportDims(size, camera.scale);
  return (
    <div className={`canvas-wrap tool-${tool.replace(":", "-")}`}>
      <div className="canvas-heading">
        <span className="eyebrow">SCHEMATIC / 01</span>
        <span className="canvas-chip">
          <span className="status-dot" /> Editable topology
        </span>
      </div>
      <svg
        ref={svg}
        className="schematic"
        aria-label="Circuit schematic editor"
        data-testid="schematic"
        viewBox={`${camera.x} ${camera.y} ${view.width} ${view.height}`}
        onPointerDown={background}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={() => {
          pointers.current.clear();
          pinch.current = null;
          abortEdit();
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <defs>
          <pattern
            id="grid"
            width="20"
            height="20"
            patternUnits="userSpaceOnUse"
          >
            <circle cx="0" cy="0" r="0.85" fill="#c8cec7" />
          </pattern>
        </defs>
        <rect
          x={camera.x}
          y={camera.y}
          width={view.width}
          height={view.height}
          fill="url(#grid)"
        />
        {shown.wires.map((w) => {
          const active =
            highlighted &&
            netlist?.endpointNets[endpointKey(w.a)] === highlighted;
          const points = wirePoints(shown, w)
            .map((p) => `${p.x},${p.y}`)
            .join(" ");
          const netA = netlist?.endpointNets[endpointKey(w.a)];
          const hasCurrent =
            !!solution &&
            !!netA &&
            (netlist?.branches.some(
              (b) =>
                (b.nodeA === netA || b.nodeB === netA) &&
                Math.abs(solution.currents[b.component.id] ?? 0) > 1e-4,
            ) ?? false);
          return (
            <g
              key={w.id}
              data-testid={`wire-${w.id}`}
              className={`wire ${selected === w.id ? "selected" : ""} ${active ? "highlighted" : ""}`}
            >
              <polyline
                points={points}
                className="wire-hit"
                onPointerDown={(e) => {
                  if (tool === "select" && e.button === 0) {
                    e.stopPropagation();
                    onSelect(w.id);
                    onHighlight(
                      netlist?.endpointNets[endpointKey(w.a)] ?? null,
                    );
                  }
                }}
                onDoubleClick={(e) => {
                  if (tool !== "select") return;
                  e.stopPropagation();
                  const next = structuredClone(doc),
                    p = snap(world(e)),
                    list = wirePoints(doc, w);
                  let best = 0,
                    distance = Infinity;
                  for (let i = 0; i < list.length - 1; i++) {
                    const a = list[i],
                      b = list[i + 1],
                      dx = b.x - a.x,
                      dy = b.y - a.y,
                      t = Math.max(
                        0,
                        Math.min(
                          1,
                          ((p.x - a.x) * dx + (p.y - a.y) * dy) /
                            (dx * dx + dy * dy || 1),
                        ),
                      );
                    const dist = Math.hypot(
                      p.x - a.x - t * dx,
                      p.y - a.y - t * dy,
                    );
                    if (dist < distance) {
                      best = i;
                      distance = dist;
                    }
                  }
                  next.wires
                    .find((q) => q.id === w.id)!
                    .bends.splice(best, 0, p);
                  onChange(next);
                }}
              />
              <polyline points={points} className="wire-line" />
              {hasCurrent && (
                <polyline points={points} className="wire-electrons" />
              )}
              {selected === w.id &&
                w.bends.map((p, index) => (
                  <rect
                    key={index}
                    x={p.x - bendHit}
                    y={p.y - bendHit}
                    width={bendHit * 2}
                    height={bendHit * 2}
                    className="bend-handle"
                    onPointerDown={(e) => startDrag(e, "bend", w.id, index)}
                  />
                ))}
            </g>
          );
        })}
        {crossingPoints.map((p, i) => (
          <g
            key={i}
            transform={`translate(${p.x} ${p.y})`}
            pointerEvents="none"
          >
            <circle r="6" className="crossing-halo" />
            <path
              d="M-7 0 Q0 -11 7 0"
              className="crossing-hop"
            />
          </g>
        ))}
        {shown.components.map((c) => {
          const source = c.type === "voltage" || c.type === "current";
          const compCurrent = solution?.currents[c.id] ?? 0;
          const compPower =
            c.type === "bulb"
              ? Math.abs(compCurrent * compCurrent * c.value)
              : 0;
          const isLedActive = c.type === "led" && compCurrent > 1e-4;
          let value = "";
          if (c.type === "ground") {
            value = "";
          } else if (c.type === "diode") {
            value = `Is ${formatEngineering(c.diode.is, "A")}`;
          } else if (c.type === "led") {
            value = isLedActive
              ? `ON (${formatEngineering(compCurrent, "A")})`
              : "OFF";
          } else if (c.type === "bulb") {
            value =
              formatEngineering(c.value, "ohm") +
              (compPower > 0.001
                ? ` · ${formatEngineering(compPower, "W")}`
                : "");
          } else if (c.type === "ammeter") {
            value = formatEngineering(Math.abs(compCurrent), "A");
          } else if (c.type === "voltmeter") {
            const pin0Key = endpointKey({
              kind: "pin",
              componentId: c.id,
              pin: 0,
            });
            const pin1Key = endpointKey({
              kind: "pin",
              componentId: c.id,
              pin: 1,
            });
            const net0 = netlist?.endpointNets[pin0Key];
            const net1 = netlist?.endpointNets[pin1Key];
            const v0 = net0 ? (solution?.voltages[net0] ?? 0) : 0;
            const v1 = net1 ? (solution?.voltages[net1] ?? 0) : 0;
            value = formatEngineering(Math.abs(v0 - v1), "V");
          } else if (c.type === "switch") {
            value = c.switch.closed ? "CLOSED" : "OPEN";
          } else if (source && c.waveform.type !== "dc") {
            value = `${c.waveform.type.toUpperCase()} ${formatEngineering(
              c.waveform.type === "pulse"
                ? c.waveform.period
                : c.waveform.frequency,
              c.waveform.type === "pulse" ? "s" : "Hz",
            )}`;
          } else {
            value = formatEngineering(c.value, units[c.type]);
          }
          const vertical =
            Math.abs(Math.sin((c.rotation * Math.PI) / 180)) > 0.5;
          return (
            <g key={c.id} data-testid={`component-${c.id}`}>
              <g
                transform={`translate(${c.x} ${c.y}) rotate(${c.rotation})`}
                className={`component ${selected === c.id ? "selected" : ""}`}
                style={c.type === "switch" ? { cursor: "pointer" } : undefined}
                onPointerDown={(e) => {
                  if (tool === "currentProbe" && c.type !== "ground") {
                    e.stopPropagation();
                    probe(undefined, c.id);
                  } else if (tool === "select") startDrag(e, "component", c.id);
                }}
                onClick={(e) => {
                  if (c.type === "switch" && !drag.current?.moved) {
                    e.stopPropagation();
                    const next = structuredClone(doc);
                    const target = next.components.find((comp) => comp.id === c.id);
                    if (target && target.type === "switch") {
                      target.switch.closed = !target.switch.closed;
                      onChange(next);
                    }
                  }
                }}
              >
                <rect
                  x="-31"
                  y="-29"
                  width="62"
                  height="58"
                  rx="7"
                  className="component-hit"
                  style={
                    c.type === "ground" ? { fill: "transparent" } : undefined
                  }
                />
                <Symbol
                  type={c.type}
                  closed={c.switch.closed}
                  rotation={c.rotation}
                  active={isLedActive}
                  power={compPower}
                />
                {c.type !== "ground" && (
                  <g className="reference-arrow">
                    <path d="M-12 34H12 M7 30L12 34 7 38" />
                    <text x="-3" y="46">
                      i
                    </text>
                  </g>
                )}
              </g>
              <g
                className="component-label"
                transform={`translate(${c.x + (c.type === "ground" ? 27 : vertical ? 42 : 0)} ${c.y + (c.type === "ground" ? 21 : vertical ? -4 : -43)})`}
                textAnchor={
                  vertical || c.type === "ground" ? "start" : "middle"
                }
                pointerEvents="none"
              >
                <text className="component-id">{c.id}</text>
                <text y="17" className="component-value">
                  {value}
                </text>
              </g>
              {componentPins(c).map((p, index) => {
                const anchor = pin(c.id, index as 0 | 1),
                  key = endpointKey(anchor),
                  connected = doc.wires.some(
                    (w) => endpointKey(w.a) === key || endpointKey(w.b) === key,
                  );
                return (
                  <g
                    key={index}
                    data-testid={`pin-${c.id}-${index}`}
                    className={`pin ${connected ? "connected" : "unconnected"} ${wiring && endpointKey(wiring.a) === key ? "wiring" : ""}`}
                    onPointerDown={(e) => endpointClick(e, anchor)}
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={pinHit}
                      fill="transparent"
                      stroke="none"
                    />
                    <circle cx={p.x} cy={p.y} r="3.6" className="pin-dot" />
                    <title>
                      {c.id} pin {index}
                      {source ? (index === 0 ? " (+)" : " (-)") : ""},{" "}
                      {connected ? "wired" : "unconnected"}
                    </title>
                  </g>
                );
              })}
            </g>
          );
        })}
        {shown.junctions.map((j) => (
          <g
            key={j.id}
            data-testid={`junction-${j.id}`}
            className={`junction ${selected === j.id ? "selected" : ""}`}
            onPointerDown={(e) => endpointClick(e, junction(j.id))}
          >
            <circle cx={j.x} cy={j.y} r={junctionHit} fill="transparent" />
            <circle cx={j.x} cy={j.y} r="5" className="junction-dot" />
            <title>{j.id}: explicit electrical junction</title>
          </g>
        ))}
        {shown.labels.map((l) => {
          const p = endpointPosition(shown, l.anchor);
          return (
            <g
              key={l.id}
              transform={`translate(${p.x + 10} ${p.y - 18})`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelect(l.id);
                onHighlight(
                  netlist?.endpointNets[endpointKey(l.anchor)] ?? null,
                );
              }}
              className="net-label"
            >
              <rect
                x="-4"
                y="-13"
                width={l.name.length * 7 + 10}
                height="18"
                rx="3"
              />
              <text>{l.name}</text>
            </g>
          );
        })}
        {shown.probes.map((p, index) => {
          const position =
            p.kind === "voltage"
              ? endpointPosition(shown, p.anchor)
              : shown.components.find((c) => c.id === p.componentId)!;
          const v = solution
            ? p.kind === "voltage"
              ? solution.voltages[netlist!.endpointNets[endpointKey(p.anchor)]]
              : solution.currents[p.componentId]
            : null;
          return (
            <g
              key={p.id}
              className="probe-overlay"
              style={{ color: p.color }}
              transform={`translate(${position.x + (p.kind === "voltage" ? -20 : -32)} ${position.y + (p.kind === "voltage" ? -20 : 58)})`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelect(p.id);
              }}
            >
              <circle r="9" />
              <text textAnchor="middle" y="3">
                {index + 1}
              </text>
              <text
                className="probe-reading"
                x={p.kind === "voltage" ? -15 : 15}
                textAnchor={p.kind === "voltage" ? "end" : "start"}
                y="4"
              >
                {v != null && Number.isFinite(v)
                  ? formatEngineering(v, p.kind === "voltage" ? "V" : "A")
                  : p.kind === "voltage"
                    ? "V"
                    : "A"}
              </text>
            </g>
          );
        })}
        {wiring && (
          <polyline
            points={[
              endpointPosition(shown, wiring.a),
              ...wiring.bends,
              pointer,
            ]
              .map((p) => `${p.x},${p.y}`)
              .join(" ")}
            className="wire-preview"
          />
        )}
        {tool.startsWith("place:") && (
          <g
            pointerEvents="none"
            opacity="0.4"
            transform={`translate(${pointer.x} ${pointer.y})`}
          >
            <Symbol type={tool.slice(6) as ComponentType} />
          </g>
        )}
      </svg>
      {!doc.components.length && (
        <div className="empty-canvas">
          <MousePointer2 size={26} />
          <h2>Make your first connection.</h2>
          <p>
            Choose a component from the library,
            <br />
            then click anywhere on the grid.
          </p>
        </div>
      )}
      <div className="canvas-bottom">
        <span className="canvas-hint">
          <Crosshair size={13} />
          {hint}
        </span>
        <div className="canvas-zoom">
          <button
            title="Zoom out"
            onClick={() =>
              setCamera((c) => ({ ...c, scale: Math.max(ZOOM_MIN, c.scale / 1.2) }))
            }
          >
            <Minus size={14} />
          </button>
          <span>{Math.round(camera.scale * 100)}%</span>
          <button
            title="Zoom in"
            onClick={() =>
              setCamera((c) => ({ ...c, scale: Math.min(ZOOM_MAX, c.scale * 1.2) }))
            }
          >
            <Plus size={14} />
          </button>
          <button title="Fit circuit" onClick={fit}>
            <Scan size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
