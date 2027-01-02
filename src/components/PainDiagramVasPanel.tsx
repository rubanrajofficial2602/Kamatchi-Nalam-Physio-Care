import { useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eraser,
  MapPin,
  Pencil,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  DiagramStroke,
  PainDiagramData,
  PainDiagramSymbol,
} from '../types/clinicDesk';
import { FreehandSvgLayer, PencilControlsBar } from './AnnotatableDiagram';

export const PAIN_DIAGRAM_IMAGE =
  '/assets/aistudio/WhatsApp_Image_2026-12-28_at_10.41.32_AM_059dc8a5.jpeg';

// Vertical crop isolates the crisp anatomical body figures (4 full bodies + hands + head/neck + feet)
// Original sheet: 474 x 602 px; anatomical drawings sit cleanly inside y: 29.2% → 81.2%.
const CROP_TOP_PCT = 29.2;
const CROP_HEIGHT_PCT = 52; // 81.2 - 29.2
const DIAGRAM_ASPECT_RATIO = '474 / 313';

export const PAIN_SYMBOL_META: {
  id: PainDiagramSymbol;
  label: string;
  glyph: string;
  color: string;
  bg: string;
  border: string;
}[] = [
  {
    id: 'aching',
    label: 'Aching',
    glyph: 'XXXX',
    color: '#6D28D9',
    bg: '#F3EEFC',
    border: '#C4B5FD',
  },
  {
    id: 'numbness',
    label: 'Numbness',
    glyph: '====',
    color: '#0369A1',
    bg: '#E0F2FE',
    border: '#7DD3FC',
  },
  {
    id: 'pins_needles',
    label: 'Pins & Needles',
    glyph: 'OOOO',
    color: '#0F766E',
    bg: '#CCFBF1',
    border: '#5EEAD4',
  },
  {
    id: 'burning',
    label: 'Burning',
    glyph: '>>>>',
    color: '#C2410C',
    bg: '#FFEDD5',
    border: '#FDBA74',
  },
  {
    id: 'stabbing',
    label: 'Stabbing',
    glyph: '////',
    color: '#B91C1C',
    bg: '#FEE2E2',
    border: '#FCA5A5',
  },
  {
    id: 'throbbing',
    label: 'Throbbing',
    glyph: '++++',
    color: '#BE185D',
    bg: '#FCE7F3',
    border: '#F9A8D4',
  },
];

const SYMBOL_MAP = Object.fromEntries(PAIN_SYMBOL_META.map((s) => [s.id, s])) as Record<
  PainDiagramSymbol,
  (typeof PAIN_SYMBOL_META)[number]
>;

export function emptyPainDiagram(): PainDiagramData {
  return {
    marks: [],
    arrows: [],
    pins: [],
    freehand: [],
    vasLines: [
      { num: 1, label: '', value: null },
      { num: 2, label: '', value: null },
      { num: 3, label: '', value: null },
    ],
  };
}

export function normalizePainDiagram(data?: PainDiagramData | null): PainDiagramData {
  const base = emptyPainDiagram();
  if (!data) return base;
  const vasMap = new Map((data.vasLines || []).map((v) => [v.num, v]));
  return {
    marks: Array.isArray(data.marks) ? data.marks : [],
    arrows: Array.isArray(data.arrows) ? data.arrows : [],
    pins: Array.isArray(data.pins) ? data.pins : [],
    freehand: Array.isArray(data.freehand) ? data.freehand : [],
    vasLines: ([1, 2, 3] as const).map((num) => ({
      num,
      label: vasMap.get(num)?.label || '',
      value:
        typeof vasMap.get(num)?.value === 'number'
          ? Math.min(100, Math.max(0, Math.round(vasMap.get(num)!.value!)))
          : null,
    })),
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

type ToolMode =
  | { kind: 'symbol'; symbol: PainDiagramSymbol }
  | { kind: 'arrow' }
  | { kind: 'pin'; num: 1 | 2 | 3 }
  | { kind: 'pencil' }
  | { kind: 'eraser' };

interface PainDiagramVasPanelProps {
  value?: PainDiagramData;
  onChange?: (next: PainDiagramData) => void;
  onSyncPrimaryNrs?: (nrs0to10: number) => void;
  readOnly?: boolean;
  defaultExpanded?: boolean;
}

export function PainDiagramVasPanel({
  value,
  onChange,
  onSyncPrimaryNrs,
  readOnly = false,
  defaultExpanded = true,
}: PainDiagramVasPanelProps) {
  const diagram = normalizePainDiagram(value);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [tool, setTool] = useState<ToolMode>({ kind: 'symbol', symbol: 'aching' });
  const [pencilColor, setPencilColor] = useState('#DC2626');
  const [pencilWidth, setPencilWidth] = useState(0.85);
  const [activeStroke, setActiveStroke] = useState<DiagramStroke | null>(null);
  const [dragArrow, setDragArrow] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [history, setHistory] = useState<('mark' | 'arrow' | 'pin' | 'stroke')[]>([]);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const strokes = diagram.freehand || [];
  const totalItems =
    diagram.marks.length + diagram.arrows.length + diagram.pins.length + strokes.length;
  const filledVasCount = diagram.vasLines.filter((v) => v.value !== null).length;

  const getCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const emit = (next: PainDiagramData) => {
    onChange?.(next);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly) return;
    if ((e.target as Element)?.closest('[data-erase-target="true"]') && tool.kind === 'eraser') {
      return;
    }
    const { x, y } = getCoords(e);

    if (tool.kind === 'arrow') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragArrow({ x1: x, y1: y, x2: x, y2: y });
      return;
    }

    if (tool.kind === 'symbol') {
      const next: PainDiagramData = {
        ...diagram,
        marks: [...diagram.marks, { id: makeId('m'), symbol: tool.symbol, x, y }],
      };
      setHistory((h) => [...h, 'mark']);
      emit(next);
      return;
    }

    if (tool.kind === 'pencil') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setActiveStroke({
        id: makeId('s'),
        color: pencilColor,
        width: pencilWidth,
        points: `${x},${y} ${x + 0.1},${y + 0.1}`,
      });
      return;
    }

    if (tool.kind === 'pin') {
      const filtered = diagram.pins.filter((p) => p.num !== tool.num);
      const next: PainDiagramData = {
        ...diagram,
        pins: [...filtered, { id: makeId('p'), num: tool.num, x, y }],
      };
      setHistory((h) => [...h, 'pin']);
      emit(next);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly) return;
    if (activeStroke) {
      const { x, y } = getCoords(e);
      setActiveStroke((prev) =>
        prev ? { ...prev, points: `${prev.points} ${x},${y}` } : null
      );
      return;
    }
    if (!dragArrow) return;
    const { x, y } = getCoords(e);
    setDragArrow((prev) => (prev ? { ...prev, x2: x, y2: y } : null));
  };

  const handlePointerUp = () => {
    if (readOnly) return;
    if (activeStroke) {
      emit({ ...diagram, freehand: [...strokes, activeStroke] });
      setHistory((h) => [...h, 'stroke']);
      setActiveStroke(null);
      return;
    }
    if (!dragArrow) return;
    const dist = Math.hypot(dragArrow.x2 - dragArrow.x1, dragArrow.y2 - dragArrow.y1);
    if (dist >= 2.2) {
      const next: PainDiagramData = {
        ...diagram,
        arrows: [...diagram.arrows, { id: makeId('a'), ...dragArrow }],
      };
      setHistory((h) => [...h, 'arrow']);
      emit(next);
    }
    setDragArrow(null);
  };

  const handleErase = (kind: 'mark' | 'arrow' | 'pin' | 'stroke', id: string) => {
    if (readOnly || tool.kind !== 'eraser') return;
    if (kind === 'mark') {
      emit({ ...diagram, marks: diagram.marks.filter((m) => m.id !== id) });
    } else if (kind === 'arrow') {
      emit({ ...diagram, arrows: diagram.arrows.filter((a) => a.id !== id) });
    } else if (kind === 'stroke') {
      emit({ ...diagram, freehand: strokes.filter((s) => s.id !== id) });
    } else {
      emit({ ...diagram, pins: diagram.pins.filter((p) => p.id !== id) });
    }
  };

  const handleUndo = () => {
    if (readOnly) return;
    const last = history[history.length - 1];
    if (last === 'stroke' && strokes.length > 0) {
      emit({ ...diagram, freehand: strokes.slice(0, -1) });
      setHistory((h) => h.slice(0, -1));
      return;
    }
    if (last === 'arrow' && diagram.arrows.length > 0) {
      emit({ ...diagram, arrows: diagram.arrows.slice(0, -1) });
      setHistory((h) => h.slice(0, -1));
      return;
    }
    if (last === 'pin' && diagram.pins.length > 0) {
      emit({ ...diagram, pins: diagram.pins.slice(0, -1) });
      setHistory((h) => h.slice(0, -1));
      return;
    }
    if (strokes.length > 0) {
      emit({ ...diagram, freehand: strokes.slice(0, -1) });
      setHistory((h) => h.slice(0, -1));
    } else if (diagram.marks.length > 0) {
      emit({ ...diagram, marks: diagram.marks.slice(0, -1) });
      setHistory((h) => h.slice(0, -1));
    } else if (diagram.arrows.length > 0) {
      emit({ ...diagram, arrows: diagram.arrows.slice(0, -1) });
    } else if (diagram.pins.length > 0) {
      emit({ ...diagram, pins: diagram.pins.slice(0, -1) });
    }
  };

  const handleClearDiagram = () => {
    if (readOnly) return;
    emit({ ...diagram, marks: [], arrows: [], pins: [], freehand: [] });
    setHistory([]);
  };

  const updateVasLine = (
    num: 1 | 2 | 3,
    patch: { label?: string; value?: number | null }
  ) => {
    if (readOnly) return;
    const nextLines = diagram.vasLines.map((v) =>
      v.num === num ? { ...v, ...patch } : v
    );
    emit({ ...diagram, vasLines: nextLines });
  };

  const symbolCounts = PAIN_SYMBOL_META.map((s) => ({
    ...s,
    count: diagram.marks.filter((m) => m.symbol === s.id).length,
  })).filter((s) => s.count > 0);

  return (
    <div className="rounded-2xl border border-[#D9CCF2] bg-white overflow-hidden">
      {/* Header Bar */}
      <div className="px-4 py-3 bg-[#FAF8FF] border-b border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-sm font-bold text-[#23084E]">
            Pain Diagram &amp; Visual Analog Scale (VAS)
          </h4>
          <p className="text-[11px] text-[#4D3F68]">
            Mark affected body areas using pain symbols, draw radiation arrows (→), pin complaints (#1–#3), and rate pain lines right now.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-md bg-white border border-[#E5DDF5] text-[10px] font-semibold text-[#5B21B6] font-mono">
            {totalItems} mark{totalItems === 1 ? '' : 's'} · {filledVasCount}/3 VAS
          </span>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E5DDF5] bg-white hover:border-[#5B21B6] text-[11px] font-semibold text-[#23084E]"
            >
              {expanded ? (
                <>
                  <span>Hide</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>Open</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {(expanded || readOnly) && (
        <div className="p-4 space-y-4">
          {/* Interactive Symbol & Drawing Toolbar (Editor Only) */}
          {!readOnly && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {PAIN_SYMBOL_META.map((sym) => {
                  const active = tool.kind === 'symbol' && tool.symbol === sym.id;
                  return (
                    <button
                      key={sym.id}
                      type="button"
                      onClick={() => setTool({ kind: 'symbol', symbol: sym.id })}
                      style={{
                        backgroundColor: active ? sym.color : sym.bg,
                        borderColor: active ? sym.color : sym.border,
                        color: active ? '#FFFFFF' : sym.color,
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-transform active:scale-95"
                    >
                      <span className="font-mono tracking-tight">{sym.glyph}</span>
                      <span>{sym.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setTool({ kind: 'arrow' })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                      tool.kind === 'arrow'
                        ? 'bg-[#23084E] text-white border-[#23084E]'
                        : 'bg-[#FAF8FF] text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                    }`}
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                    Radiation Arrow (Drag →)
                  </button>

                  {([1, 2, 3] as const).map((num) => {
                    const active = tool.kind === 'pin' && tool.num === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setTool({ kind: 'pin', num })}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                          active
                            ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                            : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        Pin #{num}
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setTool({ kind: 'pencil' })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                      tool.kind === 'pencil'
                        ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                        : 'bg-white text-[#23084E] border-[#E5DDF5] hover:border-[#5B21B6]'
                    }`}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Pencil Draw
                  </button>

                  <button
                    type="button"
                    onClick={() => setTool({ kind: 'eraser' })}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                      tool.kind === 'eraser'
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-white text-red-700 border-red-200 hover:bg-red-50'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Eraser
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleUndo}
                    disabled={totalItems === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5DDF5] bg-white text-[11px] font-semibold text-[#23084E] disabled:opacity-40 hover:border-[#5B21B6]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={handleClearDiagram}
                    disabled={totalItems === 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-[11px] font-semibold text-red-700 disabled:opacity-40 hover:bg-red-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear
                  </button>
                </div>
              </div>

              {tool.kind === 'pencil' && (
                <div className="flex flex-wrap items-center gap-2">
                  <PencilControlsBar
                    color={pencilColor}
                    onColorChange={setPencilColor}
                    width={pencilWidth}
                    onWidthChange={setPencilWidth}
                  />
                  <span className="text-[10px] text-[#4D3F68]">
                    Draw freehand marks, circles, or shaded pain zones directly on the body chart.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Read-only compact legend when printing */}
          {readOnly && (
            <div className="flex flex-wrap gap-2 text-[10px]">
              {PAIN_SYMBOL_META.map((s) => (
                <span
                  key={s.id}
                  style={{ color: s.color, backgroundColor: s.bg, borderColor: s.border }}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-bold"
                >
                  <span className="font-mono">{s.glyph}</span>
                  <span>{s.label}</span>
                </span>
              ))}
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#E5DDF5] bg-[#FAF8FF] text-[#23084E] font-bold">
                → Radiation
              </span>
            </div>
          )}

          {/* Anatomical Diagram Canvas (Cropped from the User's Official Pain Diagram Sheet) */}
          <div
            className={`mx-auto rounded-xl border border-[#E5DDF5] bg-white overflow-hidden relative select-none print-avoid-break ${
              readOnly ? 'max-w-lg print:max-w-[460px]' : 'max-w-2xl'
            }`}
          >
            <div
              className="relative w-full overflow-hidden bg-white"
              style={{ aspectRatio: DIAGRAM_ASPECT_RATIO }}
            >
              <img
                src={PAIN_DIAGRAM_IMAGE}
                alt="Anatomical Pain Diagram — Front, Back, Sides, Hands, Headaches, and Feet"
                draggable={false}
                className="absolute left-0 w-full pointer-events-none select-none"
                style={{
                  top: `-${(CROP_TOP_PCT / CROP_HEIGHT_PCT) * 100}%`,
                  height: `${(100 / CROP_HEIGHT_PCT) * 100}%`,
                  objectFit: 'fill',
                }}
              />

              {/* Interactive SVG Marking Overlay */}
              <svg
                ref={svgRef}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => {
                  setDragArrow(null);
                  setActiveStroke(null);
                }}
                className={`absolute inset-0 w-full h-full touch-none ${
                  readOnly
                    ? 'pointer-events-none'
                    : tool.kind === 'eraser'
                      ? 'cursor-not-allowed'
                      : 'cursor-crosshair'
                }`}
              >
                <defs>
                  <marker
                    id="kn-pain-arrowhead"
                    markerWidth="4.2"
                    markerHeight="4.2"
                    refX="3.1"
                    refY="2.1"
                    orient="auto"
                    markerUnits="userSpaceOnUse"
                  >
                    <polygon points="0,0 4.2,2.1 0,4.2" fill="#B91C1C" />
                  </marker>
                </defs>

                {/* Saved Radiation Arrows */}
                {diagram.arrows.map((a) => (
                  <g
                    key={a.id}
                    data-erase-target="true"
                    onClick={() => handleErase('arrow', a.id)}
                    className={tool.kind === 'eraser' && !readOnly ? 'cursor-pointer' : ''}
                  >
                    <line
                      x1={a.x1}
                      y1={a.y1}
                      x2={a.x2}
                      y2={a.y2}
                      stroke="transparent"
                      strokeWidth="3.5"
                    />
                    <line
                      x1={a.x1}
                      y1={a.y1}
                      x2={a.x2}
                      y2={a.y2}
                      stroke="#B91C1C"
                      strokeWidth="0.95"
                      markerEnd="url(#kn-pain-arrowhead)"
                      strokeLinecap="round"
                    />
                    <circle cx={a.x1} cy={a.y1} r="1.05" fill="#B91C1C" />
                  </g>
                ))}

                {/* Live Drag Preview Arrow */}
                {dragArrow && (
                  <line
                    x1={dragArrow.x1}
                    y1={dragArrow.y1}
                    x2={dragArrow.x2}
                    y2={dragArrow.y2}
                    stroke="#DC2626"
                    strokeWidth="0.9"
                    strokeDasharray="1.8 1.2"
                    markerEnd="url(#kn-pain-arrowhead)"
                    strokeLinecap="round"
                  />
                )}

                {/* Saved Pain Quality Symbol Stamps */}
                {diagram.marks.map((m) => {
                  const meta = SYMBOL_MAP[m.symbol] || PAIN_SYMBOL_META[0];
                  return (
                    <g
                      key={m.id}
                      data-erase-target="true"
                      onClick={() => handleErase('mark', m.id)}
                      className={tool.kind === 'eraser' && !readOnly ? 'cursor-pointer' : ''}
                    >
                      <circle cx={m.x} cy={m.y} r="3.4" fill="transparent" />
                      <text
                        x={m.x}
                        y={m.y}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={meta.color}
                        fontSize="3.4"
                        fontWeight="800"
                        fontFamily="monospace"
                        stroke="#FFFFFF"
                        strokeWidth="0.65"
                        paintOrder="stroke"
                      >
                        {meta.glyph.slice(0, 2)}
                      </text>
                    </g>
                  );
                })}

                {/* Numbered Complaint Pins (#1, #2, #3) */}
                {diagram.pins.map((p) => (
                  <g
                    key={p.id}
                    data-erase-target="true"
                    onClick={() => handleErase('pin', p.id)}
                    className={tool.kind === 'eraser' && !readOnly ? 'cursor-pointer' : ''}
                  >
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r="3"
                      fill="#23084E"
                      stroke="#FFFFFF"
                      strokeWidth="0.6"
                    />
                    <text
                      x={p.x}
                      y={p.y + 0.15}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      fontSize="3.1"
                      fontWeight="800"
                      fontFamily="sans-serif"
                    >
                      {p.num}
                    </text>
                  </g>
                ))}
                <FreehandSvgLayer
                  strokes={strokes}
                  activeStroke={activeStroke}
                  eraserActive={!readOnly && tool.kind === 'eraser'}
                  onEraseStroke={(id) => handleErase('stroke', id)}
                />
              </svg>
            </div>

            {!readOnly && (
              <div className="px-3 py-1.5 bg-[#FAF8FF] border-t border-[#E5DDF5] text-[10px] text-[#4D3F68] flex flex-wrap items-center justify-between gap-2">
                <span>
                  {tool.kind === 'symbol'
                    ? `Tap/click on any body view (Front, Back, Sides, Hands, Head, Feet) to stamp ${SYMBOL_MAP[tool.symbol].label} (${SYMBOL_MAP[tool.symbol].glyph}).`
                    : tool.kind === 'arrow'
                      ? 'Press & drag from the pain origin to where it radiates to draw a red arrow (→).'
                      : tool.kind === 'pin'
                        ? `Tap/click to place Complaint Pin #${tool.num} matching VAS line #${tool.num} below.`
                        : tool.kind === 'pencil'
                          ? 'Press & drag with mouse, stylus, or finger to draw freehand marks directly on the diagram.'
                          : 'Click any symbol, arrow, numbered pin, or pencil stroke on the body chart to erase it.'}
                </span>
                <span className="font-mono text-[#5B21B6]">
                  Front · Back · Sides · Hands · Head · Feet
                </span>
              </div>
            )}
          </div>

          {/* Active Mark Counts Summary Chips */}
          {(symbolCounts.length > 0 || diagram.arrows.length > 0) && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {symbolCounts.map((s) => (
                <span
                  key={s.id}
                  style={{ backgroundColor: s.bg, borderColor: s.border, color: s.color }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold"
                >
                  <span className="font-mono">{s.glyph}</span>
                  <span>
                    {s.label}: {s.count}
                  </span>
                </span>
              ))}
              {diagram.arrows.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-red-200 bg-red-50 text-red-700 font-semibold">
                  → Radiation: {diagram.arrows.length}
                </span>
              )}
            </div>
          )}

          {/* #1, #2, #3 Visual Analog Scale (VAS) Complaint Lines */}
          <div className="pt-3 border-t border-[#E5DDF5] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#23084E]">
                Visual Analog Scale (VAS) — Intensity Right Now (#1 Greatest Complaint → #3)
              </div>
              {!readOnly && onSyncPrimaryNrs && diagram.vasLines[0]?.value !== null && (
                <button
                  type="button"
                  onClick={() => onSyncPrimaryNrs(Math.round((diagram.vasLines[0].value || 0) / 10))}
                  className="px-2.5 py-1 rounded-lg border border-[#D9CCF2] bg-[#FAF8FF] hover:border-[#5B21B6] text-[10px] font-bold text-[#5B21B6]"
                >
                  Sync #1 → Main 0–10 NRS ({Math.round((diagram.vasLines[0].value || 0) / 10)}/10)
                </button>
              )}
            </div>

            <div className="space-y-3">
              {diagram.vasLines.map((line) => {
                const val = line.value;
                const severity =
                  val === null
                    ? 'Not rated'
                    : val === 0
                      ? 'No pain'
                      : val <= 34
                        ? 'Mild'
                        : val <= 64
                          ? 'Moderate'
                          : 'Severe';
                const badgeColor =
                  val === null
                    ? 'bg-gray-50 text-gray-500 border-gray-200'
                    : val <= 34
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : val <= 64
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-red-50 text-red-700 border-red-200';

                return (
                  <div
                    key={line.num}
                    className="p-3 rounded-xl bg-[#FAF8FF] border border-[#E5DDF5] space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#23084E] text-white font-mono text-[11px] font-bold shrink-0">
                        #{line.num}
                      </span>
                      {readOnly ? (
                        <span className="font-semibold text-[#23084E] flex-1">
                          {line.label || `Complaint #${line.num}`}
                        </span>
                      ) : (
                        <input
                          type="text"
                          maxLength={140}
                          value={line.label}
                          onChange={(e) =>
                            updateVasLine(line.num, { label: e.target.value })
                          }
                          placeholder={
                            line.num === 1
                              ? 'Greatest complaint location (e.g. Low back / L4-L5)'
                              : `Complaint #${line.num} location (optional)`
                          }
                          className="flex-1 min-w-[180px] px-2.5 py-1.5 bg-white border border-[#E5DDF5] rounded-lg text-xs"
                        />
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold font-mono whitespace-nowrap ${badgeColor}`}
                      >
                        {val === null ? 'Not Rated' : `${val} mm · ${(val / 10).toFixed(1)}/10 · ${severity}`}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-[10px] font-bold text-[#4D3F68] uppercase tracking-wide whitespace-nowrap">
                        No Pain
                      </span>
                      {readOnly ? (
                        <div className="relative flex-1 h-4 flex items-center">
                          <div className="w-full h-1 bg-[#23084E]/70 rounded-full" />
                          {val !== null && (
                            <div
                              style={{ left: `${val}%` }}
                              className="absolute -translate-x-1/2 w-0.5 h-4 bg-red-600 rounded"
                            />
                          )}
                        </div>
                      ) : (
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={val ?? 0}
                          onChange={(e) =>
                            updateVasLine(line.num, { value: Number(e.target.value) })
                          }
                          className={`flex-1 accent-[#5B21B6] ${val === null ? 'opacity-50' : ''}`}
                        />
                      )}
                      <span className="text-[10px] font-bold text-[#4D3F68] uppercase tracking-wide whitespace-nowrap">
                        Worst Pain Imaginable
                      </span>
                      {!readOnly && val !== null && (
                        <button
                          type="button"
                          onClick={() => updateVasLine(line.num, { value: null })}
                          className="text-[10px] text-[#6B5A87] hover:text-red-600 font-semibold"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
