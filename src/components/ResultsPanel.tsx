import { AlertTriangle, Check, Crosshair, Eye, X } from 'lucide-react';
import { formatStateSymbol, getDerivedEvidenceLabelZh } from '../data/constants';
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
  if (status === 'outside-branch') return '非目前分支';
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
}: ResultsPanelProps) {
  const { isFiltered, isIsolated, validIsolatedIds, nodeStatusMap, hiddenNodeCount } =
    visibilityResult;
  const isolatedSet = new Set(validIsolatedIds);

  const physiologyRows: Array<{
    id: string;
    name: string;
    site: string;
    state: QualitativeState;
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
    evidenceLabelZh: string | null;
    isInsufficient: boolean;
    isPrimary: boolean;
    hasContext: boolean;
    status: NodeVisibilityReason;
  }> = [];

  // ALWAYS list every active physiology measure and clinical endpoint from the FULL unfiltered inference
  inference.activeNodeIds.forEach((id) => {
    const def = resolveNodeDefinition(id);
    const res = inference.nodeResults[id];
    if (!def || !res || def.nodeClass === 'drug') return;
    const status = nodeStatusMap[id] ?? 'visible';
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

  const renderRow = (
    row: {
      id: string;
      name: string;
      site: string;
      state: QualitativeState;
      evidenceLabelZh: string | null;
      isInsufficient: boolean;
      isPrimary?: boolean;
      hasContext?: boolean;
      status: NodeVisibilityReason;
    },
  ) => {
    const isVisible = row.status === 'visible';
    const isRowIsolated = isolatedSet.has(row.id);
    const isInspected = selection?.type === 'node' && selection.id === row.id;
    const reasonText = hideReasonLabel(row.status);

    return (
      <div
        key={row.id}
        data-row-status={row.status}
        className={`group flex items-center justify-between gap-1.5 py-1.5 px-2 -mx-2 rounded-[10px] transition-colors ${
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
            className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
              isVisible
                ? 'border-[#8A4420] bg-[#B65E2E] text-[#FFFDF9]'
                : 'border-[#CBBFAD] bg-[#FFFDF9] text-transparent'
            }`}
          >
            <Check className="h-3 w-3" strokeWidth={2.5} />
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
            <span className="mt-0.5 block text-[10.5px] text-[#6B5B4D]">
              <span>{row.site}</span>
              {reasonText && (
                <>
                  <span className="mx-1" aria-hidden="true">·</span>
                  <span
                    className={
                      row.status === 'outside-branch'
                        ? 'font-medium text-[#6B5B4D]'
                        : 'font-medium text-[#8A5311]'
                    }
                  >
                    {reasonText}
                  </span>
                </>
              )}
              {row.evidenceLabelZh && (
                <>
                  <span className="mx-1" aria-hidden="true">·</span>
                  <span className={row.isInsufficient ? 'text-[#52647A]' : 'text-[#8A5311]'}>
                    {row.evidenceLabelZh}
                  </span>
                </>
              )}
              {row.hasContext && (
                <>
                  <span className="mx-1" aria-hidden="true">·</span>
                  <span>情境敏感</span>
                </>
              )}
            </span>
          </span>
        </button>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => onToggleIsolateBranch(row.id)}
            aria-pressed={isRowIsolated}
            aria-label={
              isRowIsolated
                ? `Remove branch isolation for ${row.name}`
                : `Isolate pathway branch for ${row.name}`
            }
            title={isRowIsolated ? '取消僅顯示此分支' : '僅顯示此分支（收起其他無關分支）'}
            data-result-isolate={row.id}
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
              isRowIsolated
                ? 'border-[#8A4420] bg-[#B65E2E] text-[#FFFDF9]'
                : 'border-transparent text-[#6B5B4D] opacity-40 group-hover:opacity-100 group-focus-within:opacity-100 hover:border-[#EBE3D8] hover:bg-[#FFFDF9] hover:text-[#2B2118]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => onSelectNode(row.id)}
            title={`Inspect ${row.name}`}
            aria-label={`Inspect ${row.name} (${row.state === 'undetermined' ? '? — 混合反應，點擊查看原因' : row.state})`}
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] border font-mono-tabular text-xs font-bold hover:ring-2 hover:ring-[#D88C61]/40 transition-shadow ${stateBadgeClass(
              row.state,
            )}`}
          >
            {formatStateSymbol(row.state)}
          </button>
        </div>
      </div>
    );
  };

  return (
    <aside
      aria-label="Derived qualitative results"
      className="flex min-h-[600px] w-full shrink-0 flex-col rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] overflow-hidden xl:w-[324px]"
    >
      <div className="border-b border-[#EBE3D8] px-4 py-3.5">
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
        <p className="mt-0.5 text-[11px] leading-relaxed text-[#6B5B4D]">
          取消勾選可隱藏節點（僅影響下游）；點準星可「僅顯示此分支」；點狀態標籤（+ / 0 / − / ?）查看依據。
        </p>
      </div>

      {/* Explicit Partial View Status Banner */}
      {isFiltered && (
        <div
          data-testid="results-partial-banner"
          className="border-b border-[#E59A3C]/50 bg-[#FDF3E3] px-4 py-2.5 text-[11px] text-[#8A5311]"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <Eye className="h-3.5 w-3.5 shrink-0 text-[#B65E2E]" aria-hidden="true" />
            <span>部分視圖 · 已隱藏 {hiddenNodeCount} 個節點</span>
          </div>
          <p className="mt-1 leading-relaxed">
            所有完整項目仍保留於下方清單供隨時恢復；已隱藏項目標有「已隱藏」、「隨上游自動隱藏」或「非目前分支」。
          </p>
          {isIsolated && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {validIsolatedIds.map((id) => {
                const name = resolveNodeDefinition(id)?.name ?? id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onToggleIsolateBranch(id)}
                    aria-label={`Remove ${name} branch isolation`}
                    className="inline-flex items-center gap-1 rounded-full border border-[#D88C61] bg-[#FFFDF9] px-2 py-0.5 text-[10.5px] font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors"
                  >
                    <span className="truncate max-w-[140px]">僅看：{name}</span>
                    <X className="h-3 w-3 shrink-0 text-[#8A5311]" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Moderate caution / review notice (ALWAYS kept visible!) */}
      {inference.warningsZh.length > 0 && (
        <div className="border-b border-[#E59A3C]/40 bg-[#FDF3E3]/65 px-4 py-2.5 text-[11px] text-[#8A5311] space-y-1">
          <div className="flex items-center gap-1.5 font-medium">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#E59A3C]" aria-hidden="true" />
            <span>審核與假設提醒</span>
          </div>
          {inference.warningsZh.map((w, i) => (
            <p key={i} className="leading-relaxed">{w}</p>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto pv-scroll">
        {/* Clinical Endpoints (Risks) */}
        <div className="border-b border-[#EBE3D8] px-4 py-3">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-[#2B2118]">Clinical Endpoints</h3>
            <span className="font-mono-tabular text-[11px] text-[#6B5B4D]">
              {isFiltered
                ? `${visibleEndpointCount} / ${endpointRows.length}`
                : endpointRows.length}
            </span>
          </div>

          {endpointRows.length === 0 ? (
            <p className="text-xs text-[#6B5B4D]">尚無啟用之臨床終點。</p>
          ) : (
            <div className="divide-y divide-[#F1EBE2]">
              {endpointRows.map(renderRow)}
            </div>
          )}
        </div>

        {/* Physiology */}
        <div className="px-4 py-3">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 className="text-xs font-semibold text-[#2B2118]">Physiology</h3>
            <span className="font-mono-tabular text-[11px] text-[#6B5B4D]">
              {isFiltered
                ? `${visiblePhysiologyCount} / ${physiologyRows.length}`
                : physiologyRows.length}
            </span>
          </div>

          {physiologyRows.length === 0 ? (
            <p className="text-xs text-[#6B5B4D]">尚無啟用之生理量節點。</p>
          ) : (
            <div className="divide-y divide-[#F1EBE2]">
              {physiologyRows.map(renderRow)}
            </div>
          )}
        </div>
      </div>

      {/* Explicit unknown defaults footer */}
      {inference.defaultsUsedZh.length > 0 && (
        <div className="border-t border-[#EBE3D8] bg-[#FAF6F0]/70 px-4 py-2.5 text-[10.5px] text-[#6B5B4D]">
          <div className="font-medium text-[#2B2118]">未指定情境假設紀錄</div>
          <ul className="mt-1 space-y-0.5 leading-relaxed">
            {inference.defaultsUsedZh.slice(0, 3).map((note, idx) => (
              <li key={idx}>• {note}</li>
            ))}
          </ul>
        </div>
      )}
    </aside>
  );
}
