'use client';

/**
 * R1 Circuit Lab — native R1 University laboratory page.
 * State and domain operations come from useCircuitLab (solver, worker,
 * netlist, persistence semantics preserved); every pixel of chrome is R1.
 */
import { useState } from 'react';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  CircleDot,
  FilePlus2,
  FlaskConical,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Redo2,
  Search,
  Square,
  Trash2,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { useCircuitLab } from './useCircuitLab';
import Canvas from './Canvas';
import Scope from './Scope';
import Inspector from './Inspector';
import { Symbol } from './Symbol';
import { R1Index } from '@/components/r1/R1';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select } from '@/components/ui/select';
import { LabDialog, LabNotice } from '../shared/feedback';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { emptyDocument } from '@/lib/labs/circuits/model';
import { examples } from '@/lib/labs/circuits/examples';
import { FIELD_GUIDE_MD } from '@/lib/labs/circuits/fieldGuide';
import './circuit-lab.css';
import '../shared/workspace.css';
import '../shared/mobile-workspace.css';

type MobileTab = 'schematic' | 'parts' | 'inspector' | 'analysis';

export default function CircuitLabView() {
  const lab = useCircuitLab();
  const {
    doc, revision, selected, tool, highlighted, search, mode, capture,
    running, progress, error, notice, tab, modal, fitKey, historyCount,
    netlist, stale, solution, tools, filtered,
    setSelected, setTool, setHighlighted, setSearch, setMode, setError,
    setTab, setModal, setFitKey, select, stop, commit, undo,
    remove, rotate, duplicate, run, reset, load, importFile, exportJSON, exportCSV, fileInput,
  } = lab;
  const [mobileTab, setMobileTab] = useState<MobileTab>('schematic');

  /* Phone/tablet project row. `.rlab-ws-bar` is `display:none` below 1024px,
     which took New / Import / Examples / Export, the project title and the
     field-guide button with it — on a stacked layout those were simply
     unreachable. Identical handlers and dialogs: the workspace bar re-flowed,
     not a reduced feature set. The title rides inside the action strip rather
     than on a row of its own — on a 667px screen that row is 6% of the
     viewport taken straight out of the schematic. */
  const projectRow = (
    <div className="rlab-mobile-actions" role="toolbar" aria-label="Project file and history">
      <Input
        aria-label="Project title"
        key={`mobile-${doc.title}`}
        defaultValue={doc.title}
        className="rlab-mobile-title"
        onBlur={(e) => {
          if (e.target.value !== doc.title) commit({ ...doc, title: e.target.value });
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      <Button size="sm" variant="ghost" aria-label="Undo" disabled={!historyCount.undo} onClick={() => undo()}>
        <Undo2 size={15} />
      </Button>
      <Button size="sm" variant="ghost" aria-label="Redo" disabled={!historyCount.redo} onClick={() => undo(true)}>
        <Redo2 size={15} />
      </Button>
      <Button size="sm" variant="ghost" aria-label="Open field guide" onClick={() => setModal('help')}>
        <BookOpen size={15} />
      </Button>
      <span className="rlab-ws-sep" aria-hidden />
      <Button size="sm" variant="ghost" onClick={() => load(emptyDocument())} title="New empty project">
        <FilePlus2 size={15} /> New
      </Button>
      <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
        <ArrowUpFromLine size={15} /> Import
      </Button>
      <Button size="sm" variant="secondary" onClick={() => setModal('examples')}>
        <FlaskConical size={15} /> Examples
      </Button>
      <Button size="sm" onClick={exportJSON} title="Export editable project" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
        <ArrowDownToLine size={15} /> Export
      </Button>
    </div>
  );

  const palette = (
    <div className="rlab-palette">
      <div className="rlab-search">
        <Search size={14} aria-hidden />
        <Input
          aria-label="Search components"
          placeholder="Find a component…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-8"
        />
        <kbd>/</kbd>
      </div>
      {search ? (
        <>
          <p className="rlab-caption">Search results</p>
          <div className="rlab-parts" role="listbox" aria-label="Components">
            {filtered.map((c) => (
              <button
                key={c.type}
                role="option"
                aria-selected={tool === `place:${c.type}`}
                data-testid={`palette-${c.type}`}
                className={tool === `place:${c.type}` ? 'rlab-part rlab-part-active' : 'rlab-part'}
                onClick={() => setTool(`place:${c.type}`)}
              >
                <span className="rlab-part-symbol" aria-hidden>
                  <svg viewBox="-48 -32 96 64">
                    <Symbol type={c.type} />
                  </svg>
                </span>
                <span className="rlab-part-text">
                  <span className="rlab-part-name">{c.name}</span>
                  <span className="rlab-part-detail">{c.detail}</span>
                </span>
                {c.shortcut && <kbd>{c.shortcut}</kbd>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {(['Basic', 'Measurement', 'Electronics'] as const).map((cat) => {
            const items = filtered.filter((c) => c.category === cat);
            if (!items.length) return null;
            return (
              <div key={cat}>
                <p className="rlab-caption">
                  {cat === 'Basic'
                    ? 'Basic Electricity'
                    : cat === 'Measurement'
                      ? 'Meters & Measurement'
                      : 'Electronics & Sources'}
                </p>
                <div className="rlab-parts" role="listbox" aria-label={`${cat} components`}>
                  {items.map((c) => (
                    <button
                      key={c.type}
                      role="option"
                      aria-selected={tool === `place:${c.type}`}
                      data-testid={`palette-${c.type}`}
                      className={tool === `place:${c.type}` ? 'rlab-part rlab-part-active' : 'rlab-part'}
                      onClick={() => setTool(`place:${c.type}`)}
                    >
                      <span className="rlab-part-symbol" aria-hidden>
                        <svg viewBox="-48 -32 96 64">
                          <Symbol type={c.type} />
                        </svg>
                      </span>
                      <span className="rlab-part-text">
                        <span className="rlab-part-name">{c.name}</span>
                        <span className="rlab-part-detail">{c.detail}</span>
                      </span>
                      {c.shortcut && <kbd>{c.shortcut}</kbd>}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </>
      )}
      <p className="rlab-caption">Measure &amp; connect</p>
      <div className="rlab-probes">
        {(
          [
            { id: 'voltageProbe', label: 'Voltage probe', key: 'P', icon: <Activity size={15} /> },
            { id: 'currentProbe', label: 'Current probe', key: 'I', icon: <Zap size={15} /> },
            { id: 'junction', label: 'Junction', key: 'J', icon: <CircleDot size={15} /> },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            className={tool === p.id ? 'rlab-part rlab-part-active' : 'rlab-part'}
            aria-pressed={tool === p.id}
            onClick={() => setTool(p.id)}
          >
            {p.icon}
            <span className="rlab-part-text">
              <span className="rlab-part-name">{p.label}</span>
            </span>
            <kbd>{p.key}</kbd>
          </button>
        ))}
      </div>
      <p className="rlab-note">A dot means connected; a bridge means crossing. Place parts on the 20-unit grid, then wire pin to pin.</p>
    </div>
  );

  const schematic = (
    <div className="rlab-schematic">
      <div className="rlab-canvasbar" role="toolbar" aria-label="Editing and analysis">
        <div className="rlab-tools" role="toolbar" aria-label="Editing tools">
          {tools
            .filter((t) => ['select', 'pan', 'wire'].includes(t.id))
            .map((t) => (
              <Button
                key={t.id}
                size="icon"
                variant={tool === t.id ? 'secondary' : 'ghost'}
                title={`${t.label} (${t.key})`}
                aria-label={`${t.label} (${t.key})`}
                aria-pressed={tool === t.id}
                onClick={() => setTool(t.id)}
              >
                {t.icon}
              </Button>
            ))}
          <span className="rlab-vrule" aria-hidden />
          <Button size="icon" variant="ghost" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!historyCount.undo} onClick={() => undo()}>
            <Undo2 size={15} />
          </Button>
          <Button size="icon" variant="ghost" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!historyCount.redo} onClick={() => undo(true)}>
            <Redo2 size={15} />
          </Button>
          <Button size="icon" variant="ghost" title="Rotate selected (R)" aria-label="Rotate selected" disabled={!doc.components.some((c) => c.id === selected)} onClick={rotate}>
            <RotateCw size={15} />
          </Button>
          <Button size="icon" variant="ghost" title="Delete selected" aria-label="Delete selected" disabled={!selected} onClick={remove}>
            <Trash2 size={15} />
          </Button>
        </div>
        <div className="rlab-runbar">
          <Select aria-label="Analysis type" value={mode} onChange={(e) => setMode(e.target.value as 'dc' | 'transient')} size="sm">
            <option value="dc">DC operating point</option>
            <option value="transient">Transient</option>
          </Select>
          <Button size="sm" variant={running ? 'destructive' : 'default'} onClick={() => (running ? stop() : run())} className={running ? undefined : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200'}>
            {running ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
            <span>{running ? 'Stop' : 'Run'}</span>
          </Button>
          <Button size="icon" variant="ghost" title="Reset to chosen initial state" aria-label="Reset simulation" onClick={reset}>
            <RotateCcw size={15} />
          </Button>
        </div>
      </div>
      {error && (
        <LabNotice tone="error">
          <span className="rlab-notice-row">
            <span><strong>Needs attention.</strong> {error}</span>
            <Button size="sm" variant="ghost" aria-label="Dismiss error" onClick={() => setError(null)}>
              <X size={14} />
            </Button>
          </span>
        </LabNotice>
      )}
      {running && (
        <div className="rlab-progress">
          <span className="rlab-progress-label">Solving locally</span>
          <progress value={progress} max="1" aria-label="Analysis progress" />
          <strong>{Math.round(progress * 100)}%</strong>
        </div>
      )}
      <div className="rlab-canvas-frame">
        <Canvas
          doc={doc}
          selected={selected}
          onSelect={select}
          onChange={commit}
          tool={tool}
          onTool={setTool}
          netlist={netlist}
          highlighted={highlighted}
          onHighlight={setHighlighted}
          solution={solution}
          fitKey={fitKey}
        />
      </div>
    </div>
  );

  const inspector = (
    <Inspector
      doc={doc}
      selected={selected}
      revision={revision}
      onChange={commit}
      onError={setError}
      onDelete={remove}
      onRotate={rotate}
      onDuplicate={duplicate}
      tab={tab}
      setTab={setTab}
      solution={solution}
      netlist={netlist}
      onHighlight={setHighlighted}
      onNetlist={() => setModal('netlist')}
    />
  );

  const analysis = (
    <Scope
      doc={doc}
      netlist={capture?.netlist ?? netlist}
      samples={capture?.samples ?? null}
      stale={stale || !!error || running}
      onExport={exportCSV}
    />
  );

  const editTools = (
    <>
      {tools
        .filter((t) => ['select', 'pan', 'wire'].includes(t.id))
        .map((t) => (
          <Button
            key={t.id}
            size="icon"
            variant={tool === t.id ? 'secondary' : 'ghost'}
            title={`${t.label} (${t.key})`}
            aria-label={`${t.label} (${t.key})`}
            aria-pressed={tool === t.id}
            onClick={() => setTool(t.id)}
          >
            {t.icon}
          </Button>
        ))}
      <span className="rlab-ws-sep" aria-hidden />
      <Button size="icon" variant="ghost" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!historyCount.undo} onClick={() => undo()}>
        <Undo2 size={15} />
      </Button>
      <Button size="icon" variant="ghost" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!historyCount.redo} onClick={() => undo(true)}>
        <Redo2 size={15} />
      </Button>
      <Button size="icon" variant="ghost" title="Rotate selected (R)" aria-label="Rotate selected" disabled={!doc.components.some((c) => c.id === selected)} onClick={rotate}>
        <RotateCw size={15} />
      </Button>
      <Button size="icon" variant="ghost" title="Delete selected" aria-label="Delete selected" disabled={!selected} onClick={remove}>
        <Trash2 size={15} />
      </Button>
    </>
  );

  const runControls = (
    <>
      <Select aria-label="Analysis type" value={mode} onChange={(e) => setMode(e.target.value as 'dc' | 'transient')} size="sm">
        <option value="dc">DC operating point</option>
        <option value="transient">Transient</option>
      </Select>
      <Button size="sm" variant={running ? 'destructive' : 'default'} onClick={() => (running ? stop() : run())} className={running ? undefined : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200'}>
        {running ? <Square size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" />}
        <span>{running ? 'Stop' : 'Run'}</span>
      </Button>
      <Button size="icon" variant="ghost" title="Reset to chosen initial state" aria-label="Reset simulation" onClick={reset}>
        <RotateCcw size={15} />
      </Button>
      <Button size="icon" variant="ghost" title="Field guide (?)" aria-label="Open field guide" onClick={() => setModal('help')}>
        <BookOpen size={15} />
      </Button>
    </>
  );

  const stageCanvas = (
    <Canvas
      doc={doc}
      selected={selected}
      onSelect={select}
      onChange={commit}
      tool={tool}
      onTool={setTool}
      netlist={netlist}
      highlighted={highlighted}
      onHighlight={setHighlighted}
      solution={solution}
      fitKey={fitKey}
    />
  );

  const notices = (
    <>
      {error && (
        <LabNotice tone="error">
          <span className="rlab-notice-row">
            <span><strong>Needs attention.</strong> {error}</span>
            <Button size="sm" variant="ghost" aria-label="Dismiss error" onClick={() => setError(null)}>
              <X size={14} />
            </Button>
          </span>
        </LabNotice>
      )}
      {running && (
        <LabNotice tone="info">
          <span className="rlab-notice-row">
            <span>Solving locally</span>
            <progress value={progress} max="1" aria-label="Analysis progress" />
            <strong>{Math.round(progress * 100)}%</strong>
          </span>
        </LabNotice>
      )}
    </>
  );

  return (
    <div className="rlab-ws rlab-circuit">
      <div className="rlab-ws-bar" role="toolbar" aria-label="Editing and analysis">
        <div className="rlab-ws-tools" role="toolbar" aria-label="Editing tools">{editTools}</div>
        <Input
          aria-label="Project title"
          key={doc.title}
          defaultValue={doc.title}
          className="rlab-ws-title"
          onBlur={(e) => {
            if (e.target.value !== doc.title) commit({ ...doc, title: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
        />
        <div className="rlab-ws-bar-end">{runControls}</div>
        <span className="rlab-ws-sep" aria-hidden />
        <div className="rlab-ws-tools" role="toolbar" aria-label="Project file">
          <Button size="sm" variant="ghost" onClick={() => load(emptyDocument())} title="New empty project">
            <FilePlus2 size={15} /> New
          </Button>
          <Button size="sm" variant="ghost" onClick={() => fileInput.current?.click()}>
            <ArrowUpFromLine size={15} /> Import
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setModal('examples')}>
            <FlaskConical size={15} /> Examples
          </Button>
          <Button size="sm" onClick={exportJSON} title="Export editable project (Ctrl+S)" className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200">
            <ArrowDownToLine size={15} /> Export
          </Button>
        </div>
      </div>

      <input
        ref={fileInput}
        data-testid="project-import"
        type="file"
        accept=".json,.circuit.json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void importFile(file);
          e.currentTarget.value = '';
        }}
      />

      <div className="rlab-ws-main">
        <aside className="rlab-ws-side rlab-ws-left" aria-label="Components">
          <p className="rlab-ws-label">Components</p>
          {palette}
        </aside>
        <div className="rlab-ws-stage">
          <div className="rlab-ws-canvas">{stageCanvas}</div>
          {(error || running) && <div className="rlab-ws-float">{notices}</div>}
        </div>
        <aside className="rlab-ws-side rlab-ws-right" aria-label="Inspector">
          <p className="rlab-ws-label">Inspector</p>
          {inspector}
        </aside>
      </div>

      <div className="rlab-ws-dock" style={{ ['--rlab-dock-h' as string]: '236px' }}>
        <div className="rlab-ws-dock-head">
          <span className="rlab-ws-dock-title">Oscilloscope</span>
          {stale && <Badge variant="warning">stale — rerun</Badge>}
          <span className="rlab-ws-dock-meta">{capture ? `${capture.samples?.length.toLocaleString() ?? 1} samples` : 'no capture'}</span>
        </div>
        <div className="rlab-ws-dock-body">{analysis}</div>
      </div>

      {/* Mobile layout. `rlab-mws` is the marker the shared phone layer keys
          off (labs/shared/mobile-workspace.css): one definite-height column
          whose canvas takes the space the tab strip and project row leave. */}
      <div className="rlab-mobile rlab-mws">
        <Tabs value={mobileTab} onValueChange={(v) => setMobileTab(v as MobileTab)}>
          <TabsList aria-label="Lab panels">
            <TabsTrigger value="schematic">Schematic</TabsTrigger>
            <TabsTrigger value="parts">Parts</TabsTrigger>
            <TabsTrigger value="inspector">Inspector</TabsTrigger>
            <TabsTrigger value="analysis">Scope</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="rlab-mobile-panel">
          {mobileTab === 'schematic' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {schematic}
            </div>
          )}
          {mobileTab === 'parts' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {palette}
            </div>
          )}
          {mobileTab === 'inspector' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {inspector}
            </div>
          )}
          {mobileTab === 'analysis' && (
            <div className="rlab-mobile-stack">
              {projectRow}
              {analysis}
            </div>
          )}
        </div>
      </div>

      {modal === 'examples' && (
        <LabDialog title="Example circuits" description="Verified starting points — every one solves." onClose={() => setModal(null)} wide>
          <ul className="rlab-examples">
            {examples.map((e, i) => (
              <li key={e.id}>
                <button className="rlab-example" data-testid={`example-${e.id}`} onClick={() => load(e.create())}>
                  <R1Index n={i + 1} />
                  <span className="rlab-example-symbol" aria-hidden>
                    <svg viewBox="-48 -32 96 64">
                      <Symbol type={exampleSymbol(i)} />
                    </svg>
                  </span>
                  <span className="rlab-example-text">
                    <span className="rlab-example-title">{e.title}</span>
                    <span className="rlab-example-desc">{e.description}</span>
                  </span>
                  <span className="rlab-example-open">Open <Plus size={14} /></span>
                </button>
              </li>
            ))}
          </ul>
        </LabDialog>
      )}

      {modal === 'netlist' && (
        <LabDialog title="Shared netlist" description="The exact topology both analyses solve." onClose={() => setModal(null)} wide>
          <pre className="rlab-netlist" data-testid="netlist-code">{netlistText()}</pre>
          <div className="rlab-dialog-actions">
            <Button size="sm" variant="secondary" onClick={copyNetlist}>Copy</Button>
            <Button size="sm" variant="ghost" onClick={() => setModal(null)}>Close</Button>
          </div>
        </LabDialog>
      )}

      {modal === 'help' && (
        <LabDialog title="Field guide" description="The instrument manual. Adapted from the original lab notes." onClose={() => setModal(null)} wide>
          <div className="rlab-guide">
            <MarkdownRenderer content={guideText()} />
          </div>
        </LabDialog>
      )}
    </div>
  );

  function exampleSymbol(i: number) {
    const symbols = [
      'voltage',
      'bulb',
      'ammeter',
      'led',
      'capacitor',
      'inductor',
      'diode',
      'switch',
    ] as const;
    return symbols[i] ?? 'resistor';
  }
  function netlistText() {
    try {
      return JSON.stringify(netlist, null, 2) || 'No netlist.';
    } catch {
      return 'No netlist.';
    }
  }
  function copyNetlist() {
    void navigator.clipboard?.writeText(netlistText());
  }
  function guideText() {
    return FIELD_GUIDE_MD;
  }
}
