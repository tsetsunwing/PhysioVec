import { useRef, useState } from 'react';
import { Eye, FileCode2, FileImage, FileJson, Layers, X } from 'lucide-react';
import { DisplaySettings, InferenceOutput, LayoutGraph, WorkspaceTab } from '../types/pharma';
import { PathwayVisibilityResult } from '../engine/focus';
import { resolveNodeDefinition } from '../engine/inference';
import {
  buildExportBundle,
  exportSvgElementAsPng,
  exportSvgElementAsSvg,
  triggerDownloadBlob,
} from '../engine/export';
import { CausalGraphSvg } from './CausalGraphSvg';
import { CompactDrugCard, CompactNodeColor, CompactNodeNote } from '../engine/compactGraph';

interface ExportModalProps {
  open: boolean;
  tab: WorkspaceTab;
  title: string;
  completeSubtitle: string;
  partialSubtitle: string;
  fullInference: InferenceOutput;
  displayLayout: LayoutGraph;
  completeLayout: LayoutGraph;
  visibilityResult: PathwayVisibilityResult;
  displaySettings: DisplaySettings;
  getDisplaySvgElement: () => SVGSVGElement | null;
  onClose: () => void;
  compactCards?: Record<string, CompactDrugCard>;
  nodeNotes?: Record<string, CompactNodeNote>;
  nodeColors?: Record<string, CompactNodeColor>;
}

export function ExportModal({
  open,
  tab,
  title,
  completeSubtitle,
  partialSubtitle,
  fullInference,
  displayLayout,
  completeLayout,
  visibilityResult,
  displaySettings,
  getDisplaySvgElement,
  onClose,
  compactCards,
  nodeNotes,
  nodeColors,
}: ExportModalProps) {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const completeSvgRef = useRef<SVGSVGElement | null>(null);

  if (!open) return null;

  const baseSlug =
    tab.label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'physiovec-case';

  const isPartialView = visibilityResult.isFiltered;
  const isolatedNames = visibilityResult.validIsolatedIds.map(
    (id) => resolveNodeDefinition(id)?.name ?? id,
  );
  const hasVisibleDisplayBoxes = displayLayout.boxes.length > 0;

  const getTargetSvg = (mode: 'partial' | 'complete'): SVGSVGElement | null => {
    if (mode === 'partial') return getDisplaySvgElement();
    return isPartialView ? completeSvgRef.current : getDisplaySvgElement();
  };

  const handleExportPng = async (mode: 'partial' | 'complete') => {
    const svg = getTargetSvg(mode);
    if (!svg) {
      setStatusMessage(
        mode === 'partial' && !hasVisibleDisplayBoxes
          ? 'All nodes are currently hidden in the filter view; please export the "Complete Graph" or restore node visibility first.'
          : 'No path map available for export at present (please switch back to the Workbench and select at least one drug).',
      );
      return;
    }
    const suffix = mode === 'partial' ? '-partial-view' : '-complete';
    setBusy(true);
    setStatusMessage(null);
    try {
      await exportSvgElementAsPng(svg, `${baseSlug}${suffix}.png`, 2);
      setStatusMessage(
        mode === 'partial'
          ? 'Exported "Partial View PNG" (including partial view label, hidden count statistics, and legend).'
          : 'Exported "Complete Pathway PNG" (including all active nodes, connections, and legend).',
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : '匯出 PNG 失敗。');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSvg = (mode: 'partial' | 'complete') => {
    const svg = getTargetSvg(mode);
    if (!svg) {
      setStatusMessage(
        mode === 'partial' && !hasVisibleDisplayBoxes
          ? 'All nodes are currently hidden in the filter view; please export the "Complete Graph" or restore node visibility first.'
          : 'No path map available for export at present (please switch back to the Workbench and select at least one drug).',
      );
      return;
    }
    const suffix = mode === 'partial' ? '-partial-view' : '-complete';
    exportSvgElementAsSvg(svg, `${baseSlug}${suffix}.svg`);
    setStatusMessage(
      mode === 'partial'
        ? 'Exported "Partial View SVG" (including partial view label, hidden count statistics, and legend).'
        : 'Exported "Complete Pathway SVG" (including all active nodes, connections, and legend).',
    );
  };

  const handleExportJson = (mode: 'partial' | 'complete') => {
    const suffix = mode === 'partial' ? '-partial-view' : '-complete';
    const isPartialExport = mode === 'partial' && isPartialView;
    const bundle = buildExportBundle(
      tab,
      fullInference,
      isPartialExport ? displayLayout : completeLayout,
      isPartialExport
        ? {
            viewMode: 'partial',
            hiddenNodeIds: visibilityResult.validHiddenIds,
            isolatedBranchIds: visibilityResult.validIsolatedIds,
            visibleNodeIds: visibilityResult.visibleNodeIds,
            visibleEdgeIds: visibilityResult.visibleEdgeIds,
            hiddenNodeCount: visibilityResult.hiddenNodeCount,
            hiddenEdgeCount: visibilityResult.hiddenEdgeCount,
          }
        : {
            viewMode: 'complete',
            hiddenNodeIds: [],
            isolatedBranchIds: [],
          },
    );
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerDownloadBlob(blob, `${baseSlug}${suffix}-data.json`);
    setStatusMessage(
      isPartialExport
        ? 'Exported "Partial View JSON" (including viewMode=partial flag, complete warnings, and sources).'
        : 'Exported "Complete Pathway JSON" (including all active nodes, inputs, sources, versions, and audit status).',
    );
  };

  return (
    <>
      {/* Off-screen complete SVG renderer used ONLY when Partial View is active and Export modal is open */}
      {isPartialView && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            left: '-99999px',
            top: 0,
            pointerEvents: 'none',
            opacity: 0,
          }}
        >
          <CausalGraphSvg
            title={title}
            subtitle={completeSubtitle}
            layout={completeLayout}
            inference={fullInference}
            displaySettings={{ ...displaySettings, showFeedbackEdges: true }}
            zoom={1}
            svgRef={completeSvgRef}
            interactive={false}
            compactCards={compactCards}
            nodeNotes={nodeNotes}
            nodeColors={nodeColors}
          />
        </div>
      )}

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Export graph and data"
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2118]/35 p-4"
        onClick={onClose}
      >
        <div
          className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl pv-scroll"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-[#EBE3D8] px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#2B2118]">Export Case</h2>
              <p className="mt-0.5 text-xs text-[#6B5B4D]">
                分頁：{tab.label} · 所有匯出皆包含完整標題、圖例且不裁切
              </p>
              <p className="mt-1 text-xs font-semibold text-[#8A5311]">
                {fullInference.calculationMode === 'primary'
                  ? 'Main pathway: exported content excludes feedback and does not represent the net result including feedback.'
                  : 'Complete result: Export content counted toward enabled feedback.'}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close export modal"
              className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 p-5">
            {/* Section 1: Current Partial View (shown whenever nodes are hidden or branch-isolated) */}
            {isPartialView && (
              <div className="rounded-[18px] border border-[#E59A3C]/55 bg-[#FDF3E3]/55 p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A5311]">
                      <Eye className="h-3.5 w-3.5 text-[#B65E2E]" aria-hidden="true" />
                      <span>Current View (Partial)</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8A5311]">
                      {isolatedNames.length > 0
                        ? `Isolated branch: ${isolatedNames.join(' + ')} (${visibilityResult.hiddenNodeCount} node(s) hidden) · not a complete mechanism explanation`
                        : `Hidden ${visibilityResult.hiddenNodeCount} nodes · Hidden paths do not imply no risk`}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-tabular text-[11px] text-[#8A5311]">
                    {displayLayout.boxes.length} boxes
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    disabled={busy || !hasVisibleDisplayBoxes}
                    onClick={() => handleExportPng('partial')}
                    className="flex items-center gap-2 rounded-[12px] border border-[#D88C61] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors disabled:opacity-50"
                  >
                    <FileImage className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                    <span>Partial PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={!hasVisibleDisplayBoxes}
                    onClick={() => handleExportSvg('partial')}
                    className="flex items-center gap-2 rounded-[12px] border border-[#D88C61] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors disabled:opacity-50"
                  >
                    <FileCode2 className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                    <span>Partial SVG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportJson('partial')}
                    className="flex items-center gap-2 rounded-[12px] border border-[#D88C61] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors"
                  >
                    <FileJson className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                    <span>Partial JSON</span>
                  </button>
                </div>
              </div>
            )}

            {/* Section 2: Complete Graph (always available!) */}
            <div className="rounded-[18px] border border-[#EBE3D8] bg-[#F9F5F0]/70 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2B2118]">
                    <Layers className="h-3.5 w-3.5 text-[#6B5B4D]" aria-hidden="true" />
                    <span>Complete Graph（目前模式的所有路徑）</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6B5B4D]">
                    Contains all derived nodes, edges, and legends under the current mode; the main path mode excludes feedback.
                  </p>
                </div>
                <span className="shrink-0 font-mono-tabular text-[11px] text-[#6B5B4D]">
                  {completeLayout.boxes.length} boxes
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleExportPng('complete')}
                  className="flex items-center gap-2 rounded-[12px] border border-[#EBE3D8] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4]/60 transition-colors disabled:opacity-60"
                >
                  <FileImage className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                  <span>Complete PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportSvg('complete')}
                  className="flex items-center gap-2 rounded-[12px] border border-[#EBE3D8] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4]/60 transition-colors"
                >
                  <FileCode2 className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                  <span>Complete SVG</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportJson('complete')}
                  className="flex items-center gap-2 rounded-[12px] border border-[#EBE3D8] bg-[#FFFDF9] px-3 py-2 text-left text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4]/60 transition-colors"
                >
                  <FileJson className="h-4 w-4 shrink-0 text-[#B65E2E]" aria-hidden="true" />
                  <span>Complete JSON</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-[10.5px] text-[#6B5B4D]">
                <span>Drugs: {tab.drugIds.length}</span>
                <span>
                  Complete canvas: {completeLayout.width}×{completeLayout.height}
                </span>
                {isPartialView && hasVisibleDisplayBoxes && (
                  <span>
                    Partial canvas: {displayLayout.width}×{displayLayout.height}
                  </span>
                )}
              </div>
            </div>

            {partialSubtitle && isPartialView && (
              <p className="text-[10.5px] leading-relaxed text-[#6B5B4D]">
                Note: the partial export image includes <span className="font-semibold text-[#8A5311]">PARTIAL VIEW</span> and the shown and hidden node counts, so it is not read as a complete mechanism.
              </p>
            )}

            {displayLayout.validationIssues.length > 0 && (
              <div className="rounded-[12px] border border-[#E59A3C]/40 bg-[#FDF3E3] p-3 text-xs text-[#8A5311]">
                <div className="font-medium">排版檢查提醒</div>
                <ul className="mt-1 list-disc pl-4 space-y-0.5">
                  {displayLayout.validationIssues.map((issue, idx) => (
                    <li key={idx}>{issue}</li>
                  ))}
                </ul>
              </div>
            )}

            {statusMessage && (
              <div className="rounded-[12px] border border-[#E5B89B] bg-[#FDEEE4] px-3 py-2 text-xs text-[#2B2118]">
                {statusMessage}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
