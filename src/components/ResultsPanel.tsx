import { Check, Crosshair, Eye, X } from 'lucide-react';
import { formatResultSymbol, getDerivedEvidenceLabelZh } from '../data/constants';
import { InferenceOutput, QualitativeState } from '../types/pharma';
import { NodeVisibilityReason, PathwayVisibilityResult } from '../engine/focus';
import { resolveNodeDefinition } from '../engine/inference';
import { SelectionTarget } from './InspectorPopover';

interface ResultsPanelProps {
  inference: InferenceOutput;
  primaryEndpointId?: string;
  visibilityResult: PathwayVisibilityResult;
  selection: SelectionTarget;
  onSelectNode: (nodeId: string) => void;
  onToggleNodeVisibility: (nodeId: string, currentStatus: NodeVisibilityReason) => void;
  onToggleIsolateBranch: (nodeId: string) => void;
  onResetVisibility: () => void;
  hiddenCompactNodeIds?: string[];
  graphVisibleNodeIds?: string[];
}

function stateBadgeClass(state: QualitativeState): string {
  if (state === '+') return 'text-[#15803D] bg-[#EAF7EF] border-[#A9D9BB]';
  if (state === '−') return 'text-[#B91C1C] bg-[#FCECEB] border-[#EAB6B2]';
  if (state === 'undetermined') return 'text-[#8A5311] bg-[#FDF3E3] border-[#E59A3C]';
  return 'text-[#6B5B4D] bg-[#F3EEE7] border-[#D9CFC2]';
}

function hideReasonLabel(status: NodeVisibilityReason): string | null {
  if (status === 'manual-hidden') return '已隱藏';
  if (status === 'upstream-hidden') return '隨上游自動隱藏';
  if (status === 'outside-branch') return 'Not the current branch';
  return null;
}

export function ResultsPanel({
  inference,
  primaryEndpointId,
  visibilityResult,
  selection,
  onSelectNode,
  onToggleNodeVisibility,
  onToggleIsolateBranch,
  onResetVisibility,
  hiddenCompactNodeIds = [],
  graphVisibleNodeIds = [],
}: ResultsPanelProps) {
  const { isFiltered, isIsolated, validIsolatedIds, nodeStatusMap, hiddenNodeCount } =
    visibilityResult;
  const isolatedSet = new Set(validIsolatedIds);

  const physiologyRows: Array<{
    id: string;
    name: string;
    site: string;
    state: QualitativeState;
    limitedChange: boolean;
    evidenceLabelZh: string | null;
    isInsufficient: boolean;
    hasContext: boolean;
    status: NodeVisibilityReason;
  }> = [];

  const endpointRows: Array<{
    id: string;
    name: string;
    site: string;
    state: QualitativeState;
    limitedChange: boolean;
    evidenceLabelZh: string | null;
    isInsufficient: boolean;
    isPrimary: boolean;
    hasContext: boolean;
    status: NodeVisibilityReason;
  }> = [];

  // ALWAYS list every active physiology measure and clinical endpoint from the FULL unfiltered inference
  const compactHidden = new Set(hiddenCompactNodeIds);
  const graphVisible = new Set(graphVisibleNodeIds);
  inference.activeNodeIds.forEach((id) => {
    const def = resolveNodeDefinition(id);
    const res = inference.nodeResults[id];
    if (!def || !res || def.nodeClass === 'drug') return;
    if (compactHidden.has(id)) return;
    const status = nodeStatusMap[id] ?? 'visible';
    // Physiology already drawn on the graph does not need a second list row.
    if (def.kind === 'physiology' && graphVisible.has(id) && status === 'visible') return;
    const evidenceLabelZh = getDerivedEvidenceLabelZh(
      def.reviewStatus,
      res.hasUnverifiedInputDependency,
      res.hasInsufficientInputDependency,
    );
    const isInsufficient = def.reviewStatus === 'insufficient' || res.hasInsufficientInputDependency;
    if (def.kind === 'physiology') {
      physiologyRows.push({
        id,
        name: def.name,
        site: def.site,
        state: res.state,
        limitedChange: Boolean(res.limitedChange),
        evidenceLabelZh,
        isInsufficient,
        hasContext: Boolean(res.contextShiftZh),
        status,
      });
    } else if (def.kind === 'endpoint') {
      endpointRows.push({
        id,
        name: def.name,
        site: def.site,
        state: res.state,
        limitedChange: Boolean(res.limitedChange),
        evidenceLabelZh,
        isInsufficient,
        isPrimary: id === primaryEndpointId,
        hasContext: Boolean(res.contextShiftZh),
        status,
      });
    }
  });

  endpointRows.sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  physiologyRows.sort((a, b) => a.name.localeCompare(b.name));

  const visibleEndpointCount = endpointRows.filter((r) => r.status === 'visible').length;
  const visiblePhysiologyCount = physiologyRows.filter((r) => r.status === 'visible').length;
  const evidenceLabels = [...endpointRows, ...physiologyRows]
    .map((row) => row.evidenceLabelZh)
    .filter((label): label is string => Boolean(label));
  const sharedEvidenceLabel =
    evidenceLabels.length > 0 && evidenceLabels.every((label) => label === evidenceLabels[0])
      ? evidenceLabels[0]
      : null;

  const renderRow = (
    row: {
      id: string;
      name: string;
      site: string;
      state: QualitativeState;
      limitedChange: boolean;
      evidenceLabelZh: string | null;
      isInsufficient: boolean;
      isPrimary?: boolean;
      hasContext?: boolean;
      status: NodeVisibilityReason;
    },
  ) => {
    const displaySymbol = formatResultSymbol(row.state, row.limitedChange);
    const isVisible = row.status === 'visible';
    const isRowIsolated = isolatedSet.has(row.id);
    const isInspected = selection?.type === 'node' && selection.id === row.id;
    const reasonText = hideReasonLabel(row.status);

    return (
      <div
        key={row.id}
        data-row-status={row.status}
        className={`group flex items-center justify-between gap-2 py-1.5 px-1.5 -mx-1.5 rounded-[8px] transition-colors ${
          isRowIsolated
            ? 'bg-[#F2A679]/25 ring-1 ring-inset ring-[#D88C61]/60'
            : isInspected
              ? 'bg-[#F9F5F0]'
              : 'hover:bg-[#F9F5F0]'
        }`}
      >
        <button
          type="button"
          onClick={() => onToggleNodeVisibility(row.id, row.status)}
          aria-pressed={isVisible}
          aria-label={
            isVisible
              ? `Hide ${row.name} from graph`
              : `Show ${row.name} in graph (${reasonText ?? 'hidden'})`
          }
          data-result-visibility={row.id}
          className={`flex min-w-0 flex-1 items-start gap-2 text-left transition-opacity ${
            isVisible ? 'opacity-100' : 'opacity-65 hover:opacity-95'
          }`}
        >
          <span
            aria-hidden="true"
            className={`mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors ${
              isVisible
                ? 'border-[#8A4420] bg-[#B65E2E] text-[#FFFDF9]'
                : 'border-[#CBBFAD] bg-[#FFFDF9] text-transparent'
            }`}
          >
            <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
          </span>
          <span className="min-w-0 flex-1">
            <span
              className={`block text-xs font-medium ${
                isVisible ? 'text-[#2B2118]' : 'text-[#6B5B4D] line-through decoration-[#CBBFAD]'
              }`}
            >
              {row.name}
              {row.isPrimary && (
                <span className="ml-1.5 inline-block text-[10px] font-normal no-underline text-[#B65E2E]">
                  (Primary)
                </span>
              )}
            </span>
            <span className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#6B5B4D]">
              <span>{row.site}</span>
              {row.evidenceLabelZh && row.evidenceLabelZh !== sharedEvidenceLabel && (
                <span
                  className={`rounded px-1 text-[9.5px] ${
                    row.isInsufficient
                      ? 'border border-[#CBD5E1] bg-[#F1F5F9] text-[#475569]'
                      : 'border border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]'
                  }`}
                >
                  {row.evidenceLabelZh}
                </span>
              )}
              {row.hasContext && (
                <span className="text-[9.5px] text-[#8A5311]">
                  Context-sensitive
                </span>
              )}
              {reasonText && (
                <span className="font-medium text-[#8A5311]">
                  · {reasonText}
                </span>
              )}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleIsolateBranch(row.id);
            }}
            aria-label={
              isRowIsolated
                ? `Clear branch isolation for ${row.name}`
                : `Isolate pathway branch for ${row.name}`
            }
            title={
              isRowIsolated
                ? '目前正在單獨顯示此分支，點擊清除隔離'
                : '僅顯示此分支（隱藏無關路徑，可同時多選分支）'
            }
            className={`rounded-full p-1 transition-colors ${
              isRowIsolated
                ? 'bg-[#B65E2E] text-[#FFFDF9] hover:bg-[#8A4420]'
                : 'text-[#8C7B6D] hover:bg-[#F2A679]/20 hover:text-[#B65E2E]'
            }`}
          >
            <Crosshair className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={() => onSelectNode(row.id)}
            aria-label={
              row.state === 'undetermined'
                ? `Inspect ${row.name} (? — unable to determine, click to view reason)`
                : row.limitedChange
                  ? `Inspect ${row.name} (${displaySymbol} — increase limited, click to view reason)`
                  : `Inspect ${row.name} (${row.state})`
            }
            title={
              row.state === 'undetermined'
                ? 'Undetermined (click to view derivation basis)'
                : row.limitedChange
                  ? `Derived result: ${displaySymbol} (direction remains, but the increase or decrease is limited; click to view the basis)`
                  : `Derivation result: ${row.state} (Click to view derivation basis)`
            }
            className={`inline-flex min-w-[24px] h-[22px] items-center justify-center rounded-[6px] border px-1.5 font-mono-tabular text-xs font-semibold shadow-2xs hover:scale-105 transition-transform ${
              row.limitedChange ? 'min-w-[32px]' : ''
            } ${stateBadgeClass(
              row.state,
            )}`}
          >
            {displaySymbol}
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Derived qualitative results"
      className="flex h-full min-h-[520px] w-full flex-1 flex-col overflow-hidden rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xs"
    >
      {/* Header */}
      <div className="shrink-0 border-b border-[#EBE3D8] px-4 py-2.5 bg-[#FAF6F0]/60">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#2B2118]">Results</h2>
          {isFiltered && (
            <button
              type="button"
              onClick={onResetVisibility}
              className="whitespace-nowrap rounded-full border border-[#D88C61] bg-[#FDF3E3] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#8A5311] hover:bg-[#FDEEE4] transition-colors"
            >
              Show all pathways
            </button>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">
          Click a state badge to view the evidence. Use the crosshair to show only that branch.
        </p>
        {sharedEvidenceLabel && (
          <p className="mt-1 text-[11px] font-semibold text-[#8A5311]" data-testid="calculation-mode-note">
            {sharedEvidenceLabel}
          </p>
        )}
      </div>

      {/* Partial View Status Banner (Compact) */}
      {isFiltered && (
        <div
          data-testid="results-partial-banner"
          className="shrink-0 border-b border-[#E59A3C]/50 bg-[#FDF3E3] px-4 py-2 text-[11px] text-[#8A5311]"
        >
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1.5 font-semibold">
              <Eye className="h-3 w-3 shrink-0 text-[#B65E2E]" aria-hidden="true" />
              <span>部分視圖（隱藏 {hiddenNodeCount} 個節點）</span>
            </div>
            {isIsolated && (
              <span className="text-[10px] text-[#8A5311]">
                {validIsolatedIds.length} 個分支隔離中
              </span>
            )}
          </div>
          {isIsolated && (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {validIsolatedIds.map((id) => {
                const name = resolveNodeDefinition(id)?.name ?? id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onToggleIsolateBranch(id)}
                    aria-label={`Remove ${name} branch isolation`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#D88C61] bg-[#FFFDF9] px-2 py-0.5 text-[10px] font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors"
                  >
                    <span className="truncate max-w-[120px]">僅看：{name}</span>
                    <X className="h-2.5 w-2.5 shrink-0 text-[#8A5311]" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Two Independent Scrollable Sections */}
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden">
        {/* Section 1: Clinical Endpoints */}
        <section
          aria-label="Clinical endpoints"
          className="flex min-h-[280px] flex-1 flex-col border-b border-[#EBE3D8]"
        >
          <div className="shrink-0 flex items-center justify-between bg-[#FAF6F0]/80 px-4 py-1 border-b border-[#EBE3D8]/60">
            <h3 className="text-xs font-semibold text-[#2B2118]">Clinical Endpoints</h3>
            <span className="font-mono-tabular text-[11px] text-[#6B5B4D]">
              {isFiltered
                ? `${visibleEndpointCount} / ${endpointRows.length}`
                : endpointRows.length}
            </span>
          </div>

          <div
            data-testid="results-endpoint-list"
            className="min-h-[220px] flex-1 overflow-y-auto px-4 py-2 pv-scroll divide-y divide-[#F1EBE2]"
          >
            {endpointRows.length === 0 ? (
              <p className="py-2 text-xs text-[#6B5B4D]">No active clinical endpoint.</p>
            ) : (
              endpointRows.map(renderRow)
            )}
          </div>
        </section>

        {/* Section 2: Physiology. An empty list stays short so endpoints keep several visible rows. */}
        <section
          aria-label="Physiology variables"
          className={`flex flex-col ${physiologyRows.length === 0 ? 'shrink-0' : 'max-h-[32%] min-h-0'}`}
        >
          <div className="shrink-0 flex items-center justify-between bg-[#FAF6F0]/80 px-4 py-1 border-b border-[#EBE3D8]/60">
            <h3 className="text-xs font-semibold text-[#2B2118]">Physiology</h3>
            <span className="font-mono-tabular text-[11px] text-[#6B5B4D]">
              {isFiltered
                ? `${visiblePhysiologyCount} / ${physiologyRows.length}`
                : physiologyRows.length}
            </span>
          </div>

          <div
            className={`px-4 py-2 pv-scroll divide-y divide-[#F1EBE2] ${
              physiologyRows.length === 0 ? '' : 'min-h-0 overflow-y-auto'
            }`}
          >
            {physiologyRows.length === 0 ? (
              <p className="py-2 text-xs text-[#6B5B4D]">No physiology beyond the graph.</p>
            ) : (
              physiologyRows.map(renderRow)
            )}
          </div>
        </section>
      </div>
    </aside>
  );
}
