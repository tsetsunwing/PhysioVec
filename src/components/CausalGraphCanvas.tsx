import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import {
  DisplaySettings,
  InferenceOutput,
  LayoutGraph,
} from '../types/pharma';
import { SelectionTarget } from './InspectorPopover';
import { CausalGraphSvg } from './CausalGraphSvg';
import { resolveNodeDefinition } from '../engine/inference';
import { CompactDrugCard, CompactNodeColor, CompactNodeNote } from '../engine/compactGraph';
import { GraphAnnotationGuide } from './GraphAnnotationGuide';

interface CausalGraphCanvasProps {
  title: string;
  subtitle: string;
  layout: LayoutGraph;
  inference: InferenceOutput;
  displaySettings: DisplaySettings;
  searchQuery: string;
  isolatedBranchIds: string[];
  isPartialView: boolean;
  hiddenNodeCount: number;
  selection: SelectionTarget;
  svgRef: React.RefObject<SVGSVGElement | null>;
  onSelect: (target: SelectionTarget) => void;
  onHideNode: (nodeId: string) => void;
  onToggleIsolateBranch: (nodeId: string) => void;
  onResetVisibility: () => void;
  onOpenDrugPicker: () => void;
  hasDrugs: boolean;
  compactCards?: Record<string, CompactDrugCard>;
  nodeNotes?: Record<string, CompactNodeNote>;
  nodeColors?: Record<string, CompactNodeColor>;
}

export function CausalGraphCanvas({
  title,
  subtitle,
  layout,
  inference,
  displaySettings,
  searchQuery,
  isolatedBranchIds,
  isPartialView,
  hiddenNodeCount,
  selection,
  svgRef,
  onSelect,
  onHideNode,
  onToggleIsolateBranch,
  onResetVisibility,
  onOpenDrugPicker,
  hasDrugs,
  compactCards,
  nodeNotes,
  nodeColors,
}: CausalGraphCanvasProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const layoutWidthRef = useRef(layout.width);
  layoutWidthRef.current = layout.width;
  const hasDrugsRef = useRef(hasDrugs);
  hasDrugsRef.current = hasDrugs;
  // Fit the opened graph so columns 3 to 5 stay in the first view.
  const [zoom, setZoom] = useState(1);
  const [guideOpen, setGuideOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragOrigin = useRef<{ x: number; y: number; scrollLeft: number; scrollTop: number } | null>(
    null,
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingNodeIds = useMemo(() => {
    if (!normalizedQuery) return null;
    const set = new Set<string>();
    layout.boxes.forEach((box) => {
      box.members.forEach((m) => {
        const hay = `${m.node.name} ${m.node.abbreviation ?? ''} ${m.node.site} ${m.node.nodeClass} ${m.node.drugClass ?? ''}`.toLowerCase();
        if (hay.includes(normalizedQuery)) {
          set.add(m.nodeId);
        }
      });
    });
    return set;
  }, [layout.boxes, normalizedQuery]);

  const isolatedBranchSet = useMemo(() => new Set(isolatedBranchIds), [isolatedBranchIds]);
  const isolatedKey = isolatedBranchIds.join(',');
  const isolatedNames = useMemo(
    () => isolatedBranchIds.map((id) => resolveNodeDefinition(id)?.name ?? id),
    [isolatedBranchIds],
  );

  const fitGraphToCanvas = () => {
    const el = scrollContainerRef.current;
    const width = layoutWidthRef.current;
    if (!el || !hasDrugsRef.current || width === 0 || el.clientWidth < 100) return;
    const availableW = Math.max(240, el.clientWidth - 16);
    const fit = Math.min(1.0, Math.max(0.28, Math.round((availableW / width) * 100) / 100));
    setZoom(fit);
    el.scrollLeft = 0;
    el.scrollTop = 0;
  };

  // Open on a fitted graph so the indication path through columns 3 to 5 is visible.
  useEffect(() => {
    if (!hasDrugs) return;
    let frame = 0;
    let cancelled = false;
    const fitWhenReady = () => {
      if (cancelled) return;
      const el = scrollContainerRef.current;
      if (!el || el.clientWidth < 100) {
        frame = requestAnimationFrame(fitWhenReady);
        return;
      }
      fitGraphToCanvas();
    };
    fitWhenReady();
    window.addEventListener('resize', fitGraphToCanvas);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', fitGraphToCanvas);
    };
    // layout identity changes when the selected drugs or visible path change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDrugs, layout.width, layout.height, isolatedKey]);

  // Keep Column 0 and the drug column in view when the graph is taller than the canvas.
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const focusBoxes = layout.boxes.filter((box) => box.layer <= 2);
    const source = focusBoxes.length > 0 ? focusBoxes : layout.boxes;
    const minY = source.reduce((min, box) => Math.min(min, box.y), Infinity);
    el.scrollLeft = 0;
    // Keep column headers in view. Scrolling to the first card hid the header row.
    if (isolatedBranchIds.length === 0) {
      el.scrollTop = 0;
      return;
    }
    el.scrollTop = Number.isFinite(minY) ? Math.max(0, minY * zoom - 8) : 0;
  }, [isolatedKey, layout, zoom]);

  const handleFit = () => {
    fitGraphToCanvas();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | SVGElement;
    if (target.closest('[data-interactive="true"]')) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    setDragging(true);
    dragOrigin.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: el.scrollLeft,
      scrollTop: el.scrollTop,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging || !dragOrigin.current || !scrollContainerRef.current) return;
    const dx = e.clientX - dragOrigin.current.x;
    const dy = e.clientY - dragOrigin.current.y;
    scrollContainerRef.current.scrollLeft = dragOrigin.current.scrollLeft - dx;
    scrollContainerRef.current.scrollTop = dragOrigin.current.scrollTop - dy;
  };

  const handlePointerUp = () => {
    setDragging(false);
    dragOrigin.current = null;
  };

  if (!hasDrugs) {
    return (
      <div className="flex h-full min-h-[500px] xl:min-h-0 flex-1 flex-col items-center justify-center rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] p-8 text-center shadow-2xs">
        <h2 className="text-base font-semibold text-[#2B2118]">No drugs selected</h2>
        <p className="mt-1.5 max-w-md text-sm text-[#6B5B4D]">
          Please select at least one drug or load the example case above (Triple Whammy, Amlodipine, Propranolol). The system will dynamically generate the pathway map based on actual causal relationships.
        </p>
        <button
          type="button"
          onClick={onOpenDrugPicker}
          className="mt-5 rounded-full bg-[#2B2118] px-5 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
        >
          Select Drugs
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-[500px] xl:min-h-0 min-w-0 flex-1 flex-col rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xs overflow-hidden">
      {/* Canvas Utility Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBE3D8] px-5 py-3">
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-xs">
          <span className="font-semibold text-[#2B2118]">Pathway Graph</span>
          <span className="text-[#6B5B4D]">
            Click a node to view its source and the reason for ?. On column 4 or 5 cards, hide a node or show only that branch.
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.3, Math.round((z - 0.1) * 100) / 100))}
            aria-label="Zoom out"
            className="rounded-full border border-[#EBE3D8] bg-[#F9F5F0] p-1.5 text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono-tabular text-[#2B2118]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.6, Math.round((z + 0.1) * 100) / 100))}
            aria-label="Zoom in"
            className="rounded-full border border-[#EBE3D8] bg-[#F9F5F0] p-1.5 text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            aria-label="Fit graph to view"
            className="ml-1 inline-flex items-center gap-1 rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-1 text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
          >
            <Maximize2 className="h-3 w-3" aria-hidden="true" />
            <span>Fit</span>
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-1 text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
          >
            100%
          </button>
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label="Pathway graph help"
            aria-haspopup="dialog"
            aria-expanded={guideOpen}
            title="Pathway graph help"
            className="ml-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EBE3D8] bg-[#F9F5F0] text-xs font-semibold text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
          >
            ?
          </button>
        </div>
      </div>

      {/* Explicit Partial View Banner with Hidden Count & One-Click Restore */}
      {isPartialView && (
        <div
          data-testid="canvas-partial-banner"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E59A3C]/50 bg-[#FDF3E3] px-5 py-2.5 text-xs text-[#8A5311]"
        >
          <div className="min-w-0 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Eye className="h-3.5 w-3.5 shrink-0 text-[#B65E2E]" aria-hidden="true" />
              <span>部分視圖</span>
            </span>
            <span>
              {isolatedNames.length > 0
                ? `Isolated branch: ${isolatedNames.join(' + ')} · ${hiddenNodeCount} node(s) hidden (a pathway that is not shown does not mean there is no risk)`
                : `Hidden ${hiddenNodeCount} nodes (undisplayed pathways do not imply absence of risk)`}
            </span>
          </div>
          <button
            type="button"
            onClick={onResetVisibility}
            className="shrink-0 whitespace-nowrap rounded-full border border-[#D88C61] bg-[#FFFDF9] px-3 py-1 text-[11px] font-semibold text-[#8A5311] hover:bg-[#FDEEE4] transition-colors"
          >
            Show all pathways
          </button>
        </div>
      )}

      {/* Scrollable + Pannable Graph Surface */}
      <div
        ref={scrollContainerRef}
        data-testid="graph-scroll-viewport"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`relative flex-1 overflow-auto bg-[#FFFDF9] p-3 pv-scroll ${
          dragging ? 'cursor-grabbing select-none' : 'cursor-grab'
        }`}
        style={{ minHeight: 420 }}
      >
        {layout.validationIssues.length > 0 && (
          <div className="mb-3 rounded-[14px] border border-[#E59A3C]/50 bg-[#FDF3E3] px-3.5 py-2 text-xs text-[#8A5311]">
            Layout check: {layout.validationIssues.join('; ')}
          </div>
        )}

        {layout.boxes.length === 0 ? (
          <div
            data-testid="canvas-empty-hidden"
            className="flex min-h-[480px] flex-col items-center justify-center rounded-[16px] border border-dashed border-[#D5C8B8] bg-[#F9F5F0]/50 p-8 text-center"
          >
            <EyeOff className="h-6 w-6 text-[#8A5311]" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-[#2B2118]">目前已隱藏所有顯示節點</p>
            <p className="mt-1 max-w-sm text-xs text-[#6B5B4D]">
              可從右側 Results 清單重新勾選顯示，或一鍵恢復完整 5 欄路徑圖。
            </p>
            <button
              type="button"
              onClick={onResetVisibility}
              className="mt-4 rounded-full bg-[#2B2118] px-4 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
            >
              Show all pathways
            </button>
          </div>
        ) : (
          <CausalGraphSvg
            title={title}
            subtitle={subtitle}
            layout={layout}
            inference={inference}
            displaySettings={displaySettings}
            zoom={zoom}
            matchingNodeIds={matchingNodeIds}
            isolatedBranchIds={isolatedBranchSet}
            isPartialView={isPartialView}
            hiddenNodeCount={hiddenNodeCount}
            selection={selection}
            svgRef={svgRef}
            interactive={true}
            onSelect={onSelect}
            onHideNode={onHideNode}
            onToggleIsolateBranch={onToggleIsolateBranch}
            compactCards={compactCards}
            nodeNotes={nodeNotes}
            nodeColors={nodeColors}
          />
        )}
      </div>

      <GraphAnnotationGuide
        open={guideOpen}
        isPartialView={isPartialView}
        hiddenNodeCount={hiddenNodeCount}
        onClose={() => setGuideOpen(false)}
      />
    </div>
  );
}
