'use client';
/** Circuit Lab state + domain operations. Pure R1 hook: all UI lives in CircuitLabView. */
import { useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  Cable,
  ChevronDown,
  CircuitBoard,
  CircleDot,
  FilePlus2,
  FlaskConical,
  Hand,
  Layers,
  MousePointer2,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Search,
  Square,
  Tag,
  Trash2,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { type Tool } from "./Canvas";
import { probeValue } from "./Scope";
import { emptyDocument, validateDocument } from "@/lib/labs/circuits/model";
import { defaultExample, examples } from "@/lib/labs/circuits/examples";
import { buildNetlist } from "@/lib/labs/circuits/netlist";
import { solveDC } from "@/lib/labs/circuits/solver";
import { nextId, removeSelection } from "@/lib/labs/circuits/editor";
import type {
  CircuitDocument,
  ComponentType,
  Netlist,
  Solution,
  TransientResult,
} from "@/lib/labs/circuits/types";
import { FIELD_GUIDE_MD } from "@/lib/labs/circuits/fieldGuide";

export type ComponentCategory = "Basic" | "Measurement" | "Electronics";

const library: {
  type: ComponentType;
  name: string;
  detail: string;
  shortcut: string;
  category: ComponentCategory;
}[] = [
  // Basic
  {
    type: "battery",
    name: "Battery",
    detail: "DC voltage source (9V)",
    shortcut: "B",
    category: "Basic",
  },
  {
    type: "bulb",
    name: "Light bulb",
    detail: "Filament glow with power",
    shortcut: "5",
    category: "Basic",
  },
  {
    type: "switch",
    name: "Switch",
    detail: "Interactive circuit toggle",
    shortcut: "S",
    category: "Basic",
  },
  {
    type: "resistor",
    name: "Resistor",
    detail: "Current resistance (Ohm)",
    shortcut: "1",
    category: "Basic",
  },
  // Measurement
  {
    type: "ammeter",
    name: "Ammeter",
    detail: "Series current meter (A)",
    shortcut: "A",
    category: "Measurement",
  },
  {
    type: "voltmeter",
    name: "Voltmeter",
    detail: "Parallel voltage meter (V)",
    shortcut: "M",
    category: "Measurement",
  },
  // Electronics
  {
    type: "led",
    name: "LED",
    detail: "Light emitting diode (Green)",
    shortcut: "E",
    category: "Electronics",
  },
  {
    type: "diode",
    name: "Diode",
    detail: "One-way Shockley valve",
    shortcut: "D",
    category: "Electronics",
  },
  {
    type: "capacitor",
    name: "Capacitor",
    detail: "Electric charge storage",
    shortcut: "2",
    category: "Electronics",
  },
  {
    type: "inductor",
    name: "Inductor",
    detail: "Magnetic energy storage",
    shortcut: "3",
    category: "Electronics",
  },
  {
    type: "voltage",
    name: "Voltage source",
    detail: "DC / sine / pulse",
    shortcut: "4",
    category: "Electronics",
  },
  {
    type: "current",
    name: "Current source",
    detail: "Constant current source",
    shortcut: "",
    category: "Electronics",
  },
  {
    type: "ground",
    name: "Ground",
    detail: "0V reference potential",
    shortcut: "G",
    category: "Electronics",
  },
];
function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function initialDoc() {
  try {
    const saved = localStorage.getItem("r1-circuit-lab-v1");
    if (saved) return validateDocument(JSON.parse(saved));
  } catch {
    /* Invalid saved data never enters the editable document. */
  }
  return defaultExample();
}
type Capture = {
  revision: number;
  mode: "dc" | "transient";
  netlist: Netlist;
  solution: Solution;
  samples: Solution[] | null;
  elapsed: number;
};

export function useCircuitLab() {
  const [doc, setDoc] = useState<CircuitDocument>(initialDoc);
  const docRef = useRef(doc);
  const [revision, setRevision] = useState(0),
    revisionRef = useRef(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>("select");
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"dc" | "transient">("dc");
  const [capture, setCapture] = useState<Capture | null>(null);
  const [running, setRunning] = useState(false),
    [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState(
      "Your bench is ready. Build something interesting.",
    );
  const [tab, setTab] = useState<"inspect" | "analysis" | "readings">(
    "inspect",
  );
  const [modal, setModal] = useState<"netlist" | "help" | "examples" | null>(
    null,
  );
  const [fitKey, setFitKey] = useState(0),
    [historyCount, setHistoryCount] = useState({ undo: 0, redo: 0 });
  const [mobilePanel, setMobilePanel] = useState<
    "canvas" | "library" | "inspector"
  >("canvas");
  const history = useRef<{
    past: CircuitDocument[];
    future: CircuitDocument[];
  }>({ past: [], future: [] });
  const worker = useRef<Worker | null>(null),
    timeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  let netlist: Netlist | null = null;
  try {
    netlist = buildNetlist(doc, { autoGround: true });
  } catch {
    /* The netlist panel displays any topology error. */
  }
  const stale = !!capture && capture.revision !== revision;
  const [liveSolution, setLiveSolution] = useState<Solution | null>(null);
  useEffect(() => {
    try {
      if (doc.components.length > 0) {
        const nl = buildNetlist(doc, { autoGround: true });
        setLiveSolution(solveDC(nl));
      } else {
        setLiveSolution(null);
      }
    } catch {
      setLiveSolution(null);
    }
  }, [doc, revision]);

  const solution =
    (capture && !stale && !running && !error ? capture.solution : null) ?? liveSolution;

  function stop(message = "Analysis cancelled. No partial capture retained.") {
    worker.current?.terminate();
    worker.current = null;
    if (timeout.current) clearTimeout(timeout.current);
    timeout.current = null;
    setRunning(false);
    setProgress(0);
    if (message) setNotice(message);
  }
  function install(next: CircuitDocument) {
    stop("");
    docRef.current = next;
    setDoc(next);
    revisionRef.current++;
    setRevision(revisionRef.current);
    setHighlighted(null);
    setError(null);
    try {
      localStorage.setItem("r1-circuit-lab-v1", JSON.stringify(next));
      setNotice(
        "Project saved in this browser. Previous results require a rerun.",
      );
    } catch {
      setNotice(
        "Browser storage unavailable. Export JSON to keep your project.",
      );
    }
  }
  function commit(next: CircuitDocument): boolean {
    try {
      const valid = validateDocument(next);
      if (JSON.stringify(valid) === JSON.stringify(docRef.current)) return true;
      history.current.past.push(docRef.current);
      if (history.current.past.length > 60) history.current.past.shift();
      history.current.future = [];
      install(valid);
      setHistoryCount({ undo: history.current.past.length, redo: 0 });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  }
  function undo(redo = false) {
    const from = redo ? history.current.future : history.current.past,
      to = redo ? history.current.past : history.current.future;
    const next = from.pop();
    if (!next) return;
    to.push(docRef.current);
    install(next);
    setSelected(null);
    setHistoryCount({
      undo: history.current.past.length,
      redo: history.current.future.length,
    });
    setNotice(
      redo
        ? "Change redone. Rerun to refresh measurements."
        : "Change undone. Rerun to refresh measurements.",
    );
  }
  function select(id: string | null) {
    setSelected(id);
    if (id) setTab("inspect");
  }
  function remove() {
    if (selected && commit(removeSelection(docRef.current, selected)))
      setSelected(null);
  }
  function rotate() {
    const next = structuredClone(docRef.current),
      c = next.components.find((c) => c.id === selected);
    if (c) {
      c.rotation = (c.rotation + 90) % 360;
      commit(next);
    }
  }
  function duplicate() {
    const next = structuredClone(docRef.current),
      c = next.components.find((c) => c.id === selected);
    if (c) {
      const copy = structuredClone(c);
      copy.id = nextId(next, c.id.replace(/\d+$/, "") || "C");
      copy.x += 60;
      copy.y += 60;
      next.components.push(copy);
      if (commit(next)) select(copy.id);
    } else if (selected)
      setNotice(
        "Select a component to duplicate it. Copies begin electrically unconnected.",
      );
  }
  function run(which = mode) {
    stop("");
    setError(null);
    setCapture(null);
    setProgress(0);
    setRunning(true);
    setNotice(
      `Solving ${which === "dc" ? "DC operating point" : "transient response"} locally...`,
    );
    const currentRevision = revisionRef.current;
    const instance = new Worker(
      new URL("../../../lib/labs/circuits/worker/analysis.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.current = instance;
    timeout.current = setTimeout(() => {
      if (worker.current === instance) {
        stop("Analysis stopped at the 30-second compute budget.");
        setError(
          "Compute budget exceeded (30 seconds). Reduce duration, increase maximum timestep, or simplify the circuit. No partial trace is presented as complete.",
        );
      }
    }, 30000);
    instance.onmessage = ({ data }) => {
      if (worker.current !== instance || data.revision !== revisionRef.current)
        return;
      if (data.type === "progress") {
        setProgress(data.fraction);
        return;
      }
      stop("");
      if (data.type === "error") {
        setError(data.message);
        setCapture(null);
        setNotice("Analysis failed. The editable project is unchanged.");
        return;
      }
      const samples =
        data.mode === "transient"
          ? (data.result as TransientResult).samples
          : null;
      setCapture({
        revision: currentRevision,
        mode: data.mode,
        netlist: data.netlist,
        solution: samples ? samples[samples.length - 1] : data.result,
        samples,
        elapsed: data.elapsed,
      });
      setProgress(1);
      setNotice(
        `${data.mode === "dc" ? "DC operating point" : `Transient: ${samples!.length.toLocaleString()} samples`} computed in ${data.elapsed.toFixed(1)} ms. All readings use the same solution.`,
      );
      if (data.mode === "dc") setTab("readings");
    };
    instance.onerror = (event) => {
      if (worker.current !== instance) return;
      stop("Analysis worker failed.");
      setError(event.message || "Unable to start the local analysis worker.");
      setCapture(null);
    };
    instance.postMessage({
      doc: docRef.current,
      mode: which,
      revision: currentRevision,
    });
  }
  function reset() {
    stop("Reset. The next run starts from the chosen initial state at t = 0.");
    setCapture(null);
    setError(null);
  }
  function load(next: CircuitDocument) {
    if (commit(next)) {
      setSelected(null);
      setTool("select");
      setFitKey((k) => k + 1);
      setModal(null);
      setMobilePanel("canvas");
    }
  }
  async function importFile(file: File) {
    try {
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Project exceeds the 5 MB import limit.");
      const valid = validateDocument(JSON.parse(await file.text()));
      load(valid);
      setNotice("Project imported and validated. Ready to edit and solve.");
    } catch (e) {
      setError(
        `Import rejected; current project unchanged. ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  function exportJSON() {
    download(
      JSON.stringify(docRef.current, null, 2),
      `${docRef.current.title.replace(/[^a-z0-9_-]/gi, "-")}.circuit.json`,
      "application/json",
    );
    setNotice("Editable version-1 project exported.");
  }
  function exportCSV() {
    if (!capture?.samples || stale) return;
    const q = (s: string) => `"${s.replaceAll('"', '""')}"`;
    const channels = doc.probes;
    const lines = [
      q("time [s]") +
        channels
          .map(
            (p) => "," + q(`${p.name} [${p.kind === "voltage" ? "V" : "A"}]`),
          )
          .join(""),
    ];
    for (const s of capture.samples)
      lines.push(
        [
          s.time,
          ...channels.map((p) => probeValue(p, capture.netlist, s)),
        ].join(","),
      );
    download(lines.join("\n") + "\n", "r1-circuit-waveforms.csv", "text/csv");
    setNotice(
      `Exported all ${capture.samples.length} original samples with channel units.`,
    );
  }
  useEffect(
    () => () => {
      worker.current?.terminate();
      if (timeout.current) clearTimeout(timeout.current);
    },
    [],
  );
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (
        (e.target as HTMLElement).closest(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      if (e.key === "Escape") {
        setTool("select");
        setModal(null);
        select(null);
        return;
      }
      if (modal) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo(e.shiftKey);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        undo(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        exportJSON();
      } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "/") {
          e.preventDefault();
          document
            .querySelector<HTMLInputElement>('[aria-label="Search components"]')
            ?.focus();
        }
        if (e.key === "?") setModal("help");
        const keys: Record<string, Tool> = {
          v: "select",
          w: "wire",
          j: "junction",
          p: "voltageProbe",
          i: "currentProbe",
          l: "label",
          h: "pan",
          "1": "place:resistor",
          "2": "place:capacitor",
          "3": "place:inductor",
          "4": "place:voltage",
          "5": "place:bulb",
          b: "place:battery",
          s: "place:switch",
          a: "place:ammeter",
          m: "place:voltmeter",
          e: "place:led",
          d: "place:diode",
          g: "place:ground",
        };
        if (keys[e.key.toLowerCase()]) {
          e.preventDefault();
          setTool(keys[e.key.toLowerCase()]);
        }
        if (e.key.toLowerCase() === "r") rotate();
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          remove();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });
  const tools: {
    id: Tool;
    label: string;
    key: string;
    icon: React.ReactNode;
  }[] = [
    { id: "select", label: "Select", key: "V", icon: <MousePointer2 size={15} /> },
    { id: "pan", label: "Pan", key: "H", icon: <Hand size={15} /> },
    { id: "wire", label: "Wire", key: "W", icon: <Cable size={15} /> },
    { id: "junction", label: "Junction", key: "J", icon: <CircleDot size={15} /> },
    {
      id: "voltageProbe",
      label: "Voltage probe",
      key: "P",
      icon: <Activity size={15} />,
    },
    { id: "currentProbe", label: "Current probe", key: "I", icon: <Zap size={15} /> },
    { id: "label", label: "Net label", key: "L", icon: <Tag size={15} /> },
  ];
  const status = error
    ? { label: "Needs attention", tone: "destructive" as const }
    : running
      ? { label: "Solving locally", tone: "warning" as const }
      : stale
        ? { label: "Stale — rerun", tone: "warning" as const }
        : { label: "Local · ready", tone: "success" as const };
  const filtered = library.filter((c) =>
    `${c.name} ${c.detail}`.toLowerCase().includes(search.toLowerCase()),
  );
  return {
    doc, revision, selected, tool, highlighted, search, mode, capture,
    running, progress, error, notice, tab, modal, fitKey, historyCount,
    netlist, stale, solution, library, tools, status, filtered,
    setSelected, setTool, setHighlighted, setSearch, setMode, setError,
    setTab, setModal, setFitKey, select, stop, install, commit, undo,
    remove, rotate, duplicate, run, reset, load, importFile, exportJSON,
    exportCSV, fileInput,
  };
}
