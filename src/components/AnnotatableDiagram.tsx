import { useRef, useState } from 'react';
import { Eraser, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import type { DiagramStroke } from '../types/clinicDesk';

export const PENCIL_COLORS = [
  { label: 'Red', value: '#DC2626' },
  { label: 'Purple', value: '#6D28D9' },
  { label: 'Blue', value: '#0284C7' },
  { label: 'Teal', value: '#0F766E' },
  { label: 'Black', value: '#170F26' },
];

export const PENCIL_WIDTHS = [
  { label: 'Fine', value: 0.45 },
  { label: 'Medium', value: 0.85 },
  { label: 'Thick', value: 1.45 },
];

export function FreehandSvgLayer({
  strokes,
  activeStroke,
  eraserActive = false,
  onEraseStroke,
}: {
  strokes: DiagramStroke[];
  activeStroke?: DiagramStroke | null;
  eraserActive?: boolean;
  onEraseStroke?: (id: string) => void;
}) {
  return (
    <>
      {strokes.map((s) => (
        <g
          key={s.id}
          data-erase-target="true"
          onClick={() => eraserActive && onEraseStroke?.(s.id)}
          className={eraserActive ? 'cursor-pointer' : ''}
        >
          {eraserActive && (
            <polyline
              points={s.points}
              fill="none"
              stroke="transparent"
              strokeWidth={Math.max(3, s.width * 4)}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          <polyline
            points={s.points}
            fill="none"
            stroke={s.color || '#DC2626'}
            strokeWidth={s.width || 0.85}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ))}
      {activeStroke && (
        <polyline
          points={activeStroke.points}
          fill="none"
          stroke={activeStroke.color}
          strokeWidth={activeStroke.width}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.9}
        />
      )}
    </>
  );
}

export function PencilControlsBar({
  color,
  onColorChange,
  width,
  onWidthChange,
}: {
  color: string;
  onColorChange: (c: string) => void;
  width: number;
  onWidthChange: (w: number) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 px-2 py-1 rounded-lg bg-[#FAF8FF] border border-[#E5DDF5]">
      <span className="text-[10px] font-bold text-[#4D3F68]">Color:</span>
      {PENCIL_COLORS.map((c) => (
        <button
          key={c.value}
          type="button"
          title={c.label}
          aria-label={`Pencil color ${c.label}`}
          onClick={() => onColorChange(c.value)}
          style={{ backgroundColor: c.value }}
          className={`w-4 h-4 rounded-full transition-transform ${
            color === c.value
              ? 'ring-2 ring-offset-1 ring-[#5B21B6] scale-110'
              : 'opacity-80 hover:opacity-100'
          }`}
        />
      ))}
      <span className="w-px h-3.5 bg-[#D5C7F2] mx-0.5" />
      <span className="text-[10px] font-bold text-[#4D3F68]">Size:</span>
      {PENCIL_WIDTHS.map((pw) => (
        <button
          key={pw.label}
          type="button"
          onClick={() => onWidthChange(pw.value)}
          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
            width === pw.value
              ? 'bg-[#23084E] text-white border-[#23084E]'
              : 'bg-white text-[#23084E] border-[#E5DDF5]'
          }`}
        >
          {pw.label}
        </button>
      ))}
    </div>
  );
}

interface AnnotatableDiagramProps {
  title: string;
  subtitle?: string;
  imageSrc: string;
  imageAlt: string;
  strokes: DiagramStroke[];
  onChangeStrokes?: (next: DiagramStroke[]) => void;
  notes?: string;
  onChangeNotes?: (next: string) => void;
  notesPlaceholder?: string;
  readOnly?: boolean;
  maxWidthClass?: string;
}

export function AnnotatableDiagram({
  title,
  subtitle,
  imageSrc,
  imageAlt,
  strokes,
  onChangeStrokes,
  notes,
  onChangeNotes,
  notesPlaceholder = 'Optional notes about marked points...',
  readOnly = false,
  maxWidthClass = 'max-w-xl',
}: AnnotatableDiagramProps) {
  const [tool, setTool] = useState<'pencil' | 'eraser'>('pencil');
  const [color, setColor] = useState('#DC2626');
  const [width, setWidth] = useState(0.85);
  const [activeStroke, setActiveStroke] = useState<DiagramStroke | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const safeStrokes = Array.isArray(strokes) ? strokes : [];

  const getCoords = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (readOnly) return;
    if (tool === 'eraser') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getCoords(e);
    setActiveStroke({
      id: `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      color,
      width,
      points: `${x},${y} ${x + 0.1},${y + 0.1}`,
    });
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!activeStroke || readOnly) return;
    const { x, y } = getCoords(e);
    setActiveStroke((prev) =>
      prev ? { ...prev, points: `${prev.points} ${x},${y}` } : null
    );
  };

  const handlePointerUp = () => {
    if (!activeStroke || readOnly) return;
    onChangeStrokes?.([...safeStrokes, activeStroke]);
    setActiveStroke(null);
  };

  const handleErase = (id: string) => {
    if (readOnly || tool !== 'eraser') return;
    onChangeStrokes?.(safeStrokes.filter((s) => s.id !== id));
  };

  return (
    <div className="rounded-xl border border-[#D9CCF2] bg-white overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#FAF8FF] border-b border-[#E5DDF5] flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#23084E]">{title}</div>
          {subtitle && <div className="text-[10.5px] text-[#4D3F68]">{subtitle}</div>}
        </div>
        <span className="px-2 py-0.5 rounded bg-white border border-[#E5DDF5] font-mono text-[10px] font-bold text-[#5B21B6]">
          {safeStrokes.length} mark{safeStrokes.length === 1 ? '' : 's'}
        </span>
      </div>

      <div className="p-3 space-y-2.5">
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTool('pencil')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                  tool === 'pencil'
                    ? 'bg-[#5B21B6] text-white border-[#5B21B6]'
                    : 'bg-white text-[#23084E] border-[#E5DDF5]'
                }`}
              >
                <Pencil className="w-3 h-3" />
                Pencil Draw
              </button>
              <button
                type="button"
                onClick={() => setTool('eraser')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                  tool === 'eraser'
                    ? 'bg-red-600 text-white border-red-600'
                    : 'bg-white text-red-700 border-red-200'
                }`}
              >
                <Eraser className="w-3 h-3" />
                Eraser
              </button>
              {tool === 'pencil' && (
                <PencilControlsBar
                  color={color}
                  onColorChange={setColor}
                  width={width}
                  onWidthChange={setWidth}
                />
              )}
            </div>

            {safeStrokes.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeStrokes?.(safeStrokes.slice(0, -1))}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E5DDF5] bg-white text-[10.5px] font-semibold text-[#23084E]"
                >
                  <RotateCcw className="w-3 h-3" />
                  Undo
                </button>
                <button
                  type="button"
                  onClick={() => onChangeStrokes?.([])}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-red-200 bg-white text-[10.5px] font-semibold text-red-700"
                >
                  <Trash2 className="w-3 h-3" />
                  Clear
                </button>
              </div>
            )}
          </div>
        )}

        <div
          className={`mx-auto rounded-lg border border-[#E5DDF5] bg-white overflow-hidden relative select-none print-avoid-break ${maxWidthClass}`}
        >
          <img
            src={imageSrc}
            alt={imageAlt}
            draggable={false}
            className="w-full h-auto block pointer-events-none select-none"
          />
          <svg
            ref={svgRef}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => setActiveStroke(null)}
            className={`absolute inset-0 w-full h-full touch-none ${
              readOnly
                ? 'pointer-events-none'
                : tool === 'eraser'
                  ? 'cursor-not-allowed'
                  : 'cursor-crosshair'
            }`}
          >
            <FreehandSvgLayer
              strokes={safeStrokes}
              activeStroke={activeStroke}
              eraserActive={!readOnly && tool === 'eraser'}
              onEraseStroke={handleErase}
            />
          </svg>
        </div>

        {onChangeNotes && !readOnly && (
          <input
            type="text"
            value={notes || ''}
            onChange={(e) => onChangeNotes(e.target.value)}
            placeholder={notesPlaceholder}
            className="w-full px-3 py-1.5 bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg text-xs"
          />
        )}
        {readOnly && notes?.trim() && (
          <div className="text-[11px] text-[#23084E] bg-[#FAF8FF] border border-[#E5DDF5] rounded-lg px-2.5 py-1.5">
            <strong>Notes:</strong> {notes}
          </div>
        )}
      </div>
    </div>
  );
}
