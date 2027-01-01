import { Check, Crosshair, Eye, EyeOff, X } from 'lucide-react';
import {
  CONDITION_STATUS_META,
  REVIEW_STATUS_META,
  TARGET_CLASS_COLORS,
  VERB_DEFINITIONS,
  formatResultSymbol,
  formatStateSymbol,
  getDerivedInputEvidenceMeta,
} from '../data/constants';
import { DRUG_MAP } from '../data/drugs';
import { SOURCE_MAP } from '../data/sources';
import { DerivedEdgeResult, DerivedNodeResult } from '../types/pharma';
import { NodeVisibilityReason } from '../engine/focus';
import { resolveNodeDefinition } from '../engine/inference';

export type SelectionTarget =
  | { type: 'node'; id: string }
  | { type: 'edge'; id: string }
  | null;

interface InspectorPopoverProps {
  selection: SelectionTarget;
  nodeResult?: DerivedNodeResult;
  edgeResult?: DerivedEdgeResult;
  visibilityStatus?: NodeVisibilityReason;
  isIsolatedNode?: boolean;
  onToggleNodeVisibility?: (nodeId: string, status: NodeVisibilityReason) => void;
  onToggleIsolateBranch?: (nodeId: string) => void;
  onClose: () => void;
}

export function InspectorPopover({
  selection,
  nodeResult,
  edgeResult,
  visibilityStatus = 'visible',
  isIsolatedNode = false,
  onToggleNodeVisibility,
  onToggleIsolateBranch,
  onClose,
}: InspectorPopoverProps) {
  if (!selection) return null;

  if (selection.type === 'node' && nodeResult) {
    const node = resolveNodeDefinition(selection.id);
    if (!node) return null;
    const source = SOURCE_MAP[node.sourceId];
    const classMeta = TARGET_CLASS_COLORS[node.nodeClass];
    const review = REVIEW_STATUS_META[node.reviewStatus];
    const inputEvidence = getDerivedInputEvidenceMeta(
      nodeResult.hasUnverifiedInputDependency,
      nodeResult.hasInsufficientInputDependency,
    );
    const isDrug = node.nodeClass === 'drug';
    const drugDef = isDrug ? DRUG_MAP[selection.id.slice(5)] : undefined;

    return (
      <div
        role="dialog"
        aria-label={`Inspect node ${node.name}`}
        className="fixed inset-x-3 bottom-3 z-40 max-h-[78vh] overflow-y-auto rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl pv-scroll md:inset-x-auto md:bottom-auto md:right-6 md:top-24 md:w-[380px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EBE3D8] px-4 py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#2B2118] leading-snug">{node.name}</h3>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              {isDrug ? (
                <>
                  <span>{node.drugClass ?? drugDef?.drugClass ?? 'Medication'}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{node.site}</span>
                </>
              ) : (
                <>
                  {node.kind !== 'endpoint' && node.abbreviation && (
                    <>
                      <span>{node.abbreviation}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                    </>
                  )}
                  <span>{classMeta?.label ?? node.nodeClass}</span>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>{node.site}</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="shrink-0 rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 text-xs text-[#2B2118]">
          {/* State & Role */}
          <div className="grid grid-cols-2 gap-3 rounded-[14px] border border-[#EBE3D8] bg-[#F9F5F0] p-3">
            <div>
              <div className="text-[11px] text-[#6B5B4D]">
                {isDrug ? 'Drug class' : 'Current status'}
              </div>
              <div className="mt-0.5 font-mono-tabular text-sm font-semibold text-[#2B2118]">
                {isDrug
                  ? node.drugClass ?? drugDef?.drugClass ?? 'Medication'
                  : formatResultSymbol(nodeResult.state, nodeResult.limitedChange, nodeResult.reversedChange)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B5B4D]">Role in current set</div>
              <div className="mt-0.5 font-medium text-[#2B2118]">
                {isDrug
                  ? 'Exogenous compound'
                  : nodeResult.isDirectTarget
                    ? `Direct target (${nodeResult.targetedByDrugs.join(', ')})`
                    : node.nodeClass === 'endpoint' || node.kind === 'endpoint'
                      ? 'Clinical endpoint / risk'
                      : node.nodeClass === 'process'
                        ? 'Physiological process'
                        : node.nodeClass === 'variable' || node.kind === 'physiology'
                          ? 'Physiological variable'
                          : node.nodeClass === 'mediator'
                            ? 'Mediator'
                            : 'Molecular target'}
              </div>
            </div>
          </div>

          {/* Evidence status: internal definition review and derived inputs */}
          {!isDrug && (
            <div className="rounded-[12px] border border-[#EBE3D8] bg-[#FFFDF9] p-3 space-y-1.5">
              <div className="text-[11px] font-medium text-[#6B5B4D]">證據狀態</div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#6B5B4D]">內部核對（節點定義）</span>
                <span className="font-medium" style={{ color: review.color }}>
                  {review.labelZh}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-[#6B5B4D]">本次推導依據</span>
                <span className="font-medium" style={{ color: inputEvidence.color }}>
                  {inputEvidence.labelZh}
                </span>
              </div>
            </div>
          )}

          {/* Interactive Visibility & Branch Isolation Actions (Physiology & Clinical Endpoints only) */}
          {(node.kind === 'physiology' || node.kind === 'endpoint') &&
            (onToggleNodeVisibility || onToggleIsolateBranch) && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {onToggleNodeVisibility && (
                  <button
                    type="button"
                    onClick={() => onToggleNodeVisibility(node.id, visibilityStatus)}
                    aria-pressed={visibilityStatus === 'visible'}
                    className={`flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors ${
                      visibilityStatus === 'visible'
                        ? 'border-[#EBE3D8] bg-[#F9F5F0] text-[#2B2118] hover:bg-[#FDEEE4]'
                        : 'border-[#D88C61] bg-[#FDF3E3] text-[#8A5311] hover:bg-[#FDEEE4]'
                    }`}
                  >
                    {visibilityStatus === 'visible' ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>隱藏此節點</span>
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>恢復顯示</span>
                      </>
                    )}
                  </button>
                )}

                {onToggleIsolateBranch && (
                  <button
                    type="button"
                    onClick={() => onToggleIsolateBranch(node.id)}
                    aria-pressed={isIsolatedNode}
                    className={`flex items-center justify-center gap-1.5 rounded-full border px-3 py-2 text-xs font-medium transition-colors ${
                      isIsolatedNode
                        ? 'border-[#8A4420] bg-[#B65E2E] text-[#FFFDF9] hover:bg-[#9E4F25]'
                        : 'border-[#D88C61] bg-[#FDF3E3] text-[#8A5311] hover:bg-[#FDEEE4]'
                    }`}
                  >
                    {isIsolatedNode ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>已僅顯示此分支</span>
                      </>
                    ) : (
                      <>
                        <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>僅顯示此分支</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

          {/* Explanation & Uncertainty */}
          {!isDrug && nodeResult.state === 'undetermined' &&
            (nodeResult.feedforwardState === '+' || nodeResult.feedforwardState === '−') && (
              <div className="rounded-[12px] border border-[#D9CFC2] bg-[#F9F5F0] p-2.5 leading-relaxed">
                <div className="font-medium text-[#2B2118]">
                  不含回饋的模型方向：{nodeResult.feedforwardState}
                </div>
                <p className="mt-1 text-[#6B5B4D]">
                  此方向只計算沒有回饋線的路徑，並非包含所有作用的合計結果。
                </p>
              </div>
            )}

          <div>
            <div className="text-[11px] font-medium text-[#6B5B4D]">Mechanism note</div>
            <p className="mt-1 leading-relaxed text-[#2B2118]">{node.descriptionZh}</p>
          </div>

          {!isDrug && nodeResult.limitedChange && (
            <div className="rounded-[12px] border border-[#A9D9BB] bg-[#EAF7EF] p-2.5 leading-relaxed">
              <div className="font-medium text-[#15803D]">升幅或降幅受限</div>
              <p className="mt-1 text-[#2B2118]">
                方向仍保留，但有幅度限制輸入。此結果不是相反輸入衝突，因此不會標示為 ?。
              </p>
            </div>
          )}

          {!isDrug && nodeResult.reversedChange && (
            <div className="rounded-[12px] border border-[#A9D9BB] bg-[#EAF7EF] p-2.5 leading-relaxed">
              <div className="font-medium text-[#15803D]">已選藥物逆轉</div>
              <p className="mt-1 text-[#2B2118]">
                同時選取的藥物出現相反輸入，但資料標明其中一項可逆轉另一項。合計方向依逆轉作用保留，並標示為逆轉，因此不會標示為 ?。
              </p>
            </div>
          )}

          <div>
            <div className="text-[11px] font-medium text-[#6B5B4D]">Derived reasoning</div>
            <p className="mt-1 leading-relaxed text-[#2B2118]">{nodeResult.reasonZh}</p>
          </div>

          {nodeResult.contextShiftZh && (
            <div className="rounded-[12px] border border-[#E59A3C]/40 bg-[#FDF3E3] p-2.5 text-[#8A5311] leading-relaxed">
              {nodeResult.contextShiftZh}
            </div>
          )}

          {nodeResult.baselineAssumptionNoteZh && (
            <div className="rounded-[12px] bg-[#F3EEE7] p-2.5 text-[#6B5B4D] leading-relaxed">
              {nodeResult.baselineAssumptionNoteZh}
            </div>
          )}

          {nodeResult.uncertaintyReasonsZh.length > 0 && (
            <div className="rounded-[12px] border border-[#E59A3C] bg-[#FDF3E3] p-2.5 text-[#8A5311]">
              <div className="font-medium">未能判定的原因（?）</div>
              <ul className="mt-1 list-disc space-y-1 pl-4 leading-relaxed">
                {nodeResult.uncertaintyReasonsZh.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Contributions */}
          {!isDrug && nodeResult.contributions.length > 0 && (
            <div>
              <div className="text-[11px] font-medium text-[#6B5B4D]">Incoming causal inputs</div>
              <div className="mt-1.5 divide-y divide-[#EBE3D8] rounded-[12px] border border-[#EBE3D8]">
                {nodeResult.contributions.map((c) => (
                  <div key={c.edgeId} className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#2B2118]">{c.fromNodeLabel}</span>
                      <span
                        className={`font-mono-tabular font-semibold ${
                          c.edgeDirection === 'promote'
                            ? 'text-[#15803D]'
                            : c.edgeDirection === 'inhibit'
                              ? 'text-[#B91C1C]'
                              : 'text-[#6B5B4D]'
                        }`}
                      >
                        {c.limitsMagnitude
                          ? `${c.verb} → 限制幅度`
                          : `${c.verb} → ${formatStateSymbol(c.impliedEffect)}`}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#6B5B4D]">
                      {c.isFeedback ? 'Feedback · ' : ''}
                      {REVIEW_STATUS_META[c.reviewStatus].labelZh}
                      {' · '}
                      {c.reasonZh}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Reference-only PK & Affinity Archive */}
          {drugDef?.referencePk && (
            <div className="rounded-[12px] border border-[#EBE3D8] bg-[#F9F5F0] p-2.5">
              <div className="text-[11px] font-medium text-[#6B5B4D]">
                Reference PK archive (not used in v1)
              </div>
              <div className="mt-1 space-y-0.5 text-[11px] text-[#2B2118]">
                {drugDef.referencePk.halfLifeHours && <div>t½: {drugDef.referencePk.halfLifeHours}</div>}
                {drugDef.referencePk.oralBioavailability && (
                  <div>F: {drugDef.referencePk.oralBioavailability}</div>
                )}
                {drugDef.referencePk.primaryElimination && (
                  <div>Elimination: {drugDef.referencePk.primaryElimination}</div>
                )}
              </div>
              <p className="mt-1 text-[11px] text-[#6B5B4D]">{drugDef.referencePk.noteZh}</p>
            </div>
          )}

          {/* Source & Review Metadata */}
          <div className="border-t border-[#EBE3D8] pt-3 text-[11px] text-[#6B5B4D] space-y-1">
            <div>
              ID: <span className="font-mono-tabular text-[#2B2118]">{node.id}</span>
            </div>
            <div>
              Definition review status:{' '}
              <span className="font-medium" style={{ color: review.color }}>
                {review.label} ({review.labelZh})
              </span>
            </div>
            {source && (
              <>
                <div>
                  Source: <span className="text-[#2B2118]">{source.database} — {source.version}</span>
                </div>
                <div>License: {source.license}</div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (selection.type === 'edge' && edgeResult) {
    const { edge } = edgeResult;
    const fromNode = resolveNodeDefinition(edge.from);
    const toNode = resolveNodeDefinition(edge.to);
    const source = SOURCE_MAP[edge.sourceId];
    const review = REVIEW_STATUS_META[edge.reviewStatus];
    const verbMeta = VERB_DEFINITIONS[edge.verb];

    return (
      <div
        role="dialog"
        aria-label={`Inspect relationship ${edge.verb}`}
        className="fixed inset-x-3 bottom-3 z-40 max-h-[78vh] overflow-y-auto rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl pv-scroll md:inset-x-auto md:bottom-auto md:right-6 md:top-24 md:w-[396px]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EBE3D8] px-4 py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#2B2118]">
              {fromNode?.abbreviation ?? fromNode?.name} → {toNode?.abbreviation ?? toNode?.name}
            </h3>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              <span>{edge.verb}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>
                {edge.limitsMagnitude
                  ? 'Limit magnitude (限制幅度)'
                  : edge.direction === 'promote'
                    ? 'Promote (+)'
                    : edge.direction === 'inhibit'
                      ? 'Inhibit (−)'
                      : 'Undetermined (?)'}
              </span>
              {edge.isFeedback && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>Feedback (dashed)</span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="shrink-0 rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-4 text-xs text-[#2B2118]">
          <div className="grid grid-cols-2 gap-3 rounded-[14px] border border-[#EBE3D8] bg-[#F9F5F0] p-3">
            <div>
              <div className="text-[11px] text-[#6B5B4D]">Source state</div>
              <div className="mt-0.5 font-mono-tabular font-semibold">
                {fromNode?.nodeClass === 'drug'
                  ? fromNode.drugClass ?? 'Medication'
                  : formatStateSymbol(edgeResult.sourceState)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#6B5B4D]">Transmitted effect</div>
              <div className="mt-0.5 font-mono-tabular font-semibold">
                {edge.limitsMagnitude
                  ? edgeResult.sourceState === '+'
                    ? '限制幅度'
                    : formatStateSymbol(edgeResult.transmittedEffect)
                  : formatStateSymbol(edgeResult.transmittedEffect)}
              </div>
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-[#6B5B4D]">Mechanism detail</div>
            <p className="mt-1 leading-relaxed">{edge.mechanismDetailZh}</p>
          </div>

          {edge.uncertaintyNoteZh && (
            <div className="rounded-[12px] border border-[#E59A3C]/40 bg-[#FDF3E3] p-2.5 text-[#8A5311] leading-relaxed">
              {edge.uncertaintyNoteZh}
            </div>
          )}

          {edge.condition && (
            <div className="rounded-[12px] border border-[#EBE3D8] bg-[#F9F5F0] p-2.5 text-[11px] leading-relaxed space-y-1">
              <div className="font-medium text-[#2B2118]">
                Context condition: {edge.condition.contextKey} in [{edge.condition.allowedValues.join(', ')}]
              </div>
              <div
                className="font-medium"
                style={{ color: CONDITION_STATUS_META[edgeResult.conditionStatus].color }}
              >
                評估狀態：{CONDITION_STATUS_META[edgeResult.conditionStatus].labelZh}
              </div>
              <p className="text-[#6B5B4D]">{edge.condition.noteZh}</p>
            </div>
          )}

          {edge.selectedDrugCondition && (
            <div className="rounded-[12px] border border-[#EBE3D8] bg-[#F9F5F0] p-2.5 text-[11px] leading-relaxed space-y-1">
              <div className="font-medium text-[#2B2118]">
                已選藥物條件：同時選取 [{edge.selectedDrugCondition.anySelectedDrugIds.join(', ')}]
              </div>
              <div
                className="font-medium"
                style={{ color: CONDITION_STATUS_META[edgeResult.conditionStatus].color }}
              >
                評估狀態：{CONDITION_STATUS_META[edgeResult.conditionStatus].labelZh}
              </div>
              <p className="text-[#6B5B4D]">{edge.selectedDrugCondition.noteZh}</p>
            </div>
          )}

          <div className="border-t border-[#EBE3D8] pt-3 text-[11px] text-[#6B5B4D] space-y-1">
            <div>
              ID: <span className="font-mono-tabular text-[#2B2118]">{edge.id}</span>
            </div>
            <div>
              Site / Tissue: <span className="text-[#2B2118]">{edge.tissue}</span>
            </div>
            <div>
              Primary verb: <span className="font-mono-tabular text-[#2B2118]">{edge.verb}</span>
              {edge.rawActionType ? ` (ChEMBL ACTION_TYPE: ${edge.rawActionType})` : ''}
            </div>
            {verbMeta && <div>Verb mapping: {verbMeta.noteZh}</div>}
            <div>
              Review status:{' '}
              <span className="font-medium" style={{ color: review.color }}>
                {review.label} ({review.labelZh})
              </span>
            </div>
            {source && (
              <div>
                Source: <span className="text-[#2B2118]">{source.database} — {source.version}</span>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return null;
}
