import { useMemo } from 'react';
import { CheckCircle2, XCircle, ArrowRight } from 'lucide-react';
import { VALIDATION_CASES } from '../data/cases';
import { DRUG_MAP } from '../data/drugs';
import { formatStateSymbol } from '../data/constants';
import { runQualitativeInference, resolveNodeDefinition } from '../engine/inference';

interface VerificationViewProps {
  onLoadCaseInWorkbench: (caseId: string, useCompareContext?: boolean) => void;
}

export function VerificationView({ onLoadCaseInWorkbench }: VerificationViewProps) {
  const evaluated = useMemo(() => {
    return VALIDATION_CASES.map((vc) => {
      const primaryRun = runQualitativeInference({
        drugIds: vc.drugIds,
        context: vc.context,
        requiredNodeIds: vc.requiredNodeIds,
      });
      const compareRun = vc.compareContext
        ? runQualitativeInference({
            drugIds: vc.drugIds,
            context: vc.compareContext,
            requiredNodeIds: vc.requiredNodeIds,
          })
        : null;

      const checks = vc.expectedDirections.map((exp) => {
        const run = exp.contextMatch === 'compare' && compareRun ? compareRun : primaryRun;
        const actual = run.nodeResults[exp.nodeId]?.state ?? '0';
        const allowed = Array.isArray(exp.expected) ? exp.expected : [exp.expected];
        const passed = allowed.includes(actual);
        return {
          ...exp,
          actual,
          passed,
          nodeName: resolveNodeDefinition(exp.nodeId)?.name ?? exp.nodeId,
        };
      });

      const missingRequired = vc.requiredNodeIds.filter(
        (id) => !primaryRun.activeNodeIds.includes(id),
      );

      return {
        vc,
        primaryRun,
        compareRun,
        checks,
        missingRequired,
        allPassed: checks.every((c) => c.passed) && missingRequired.length === 0,
      };
    });
  }, []);

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#2B2118]">Validation Cases</h1>
        <p className="mt-1 text-sm text-[#6B5B4D] max-w-3xl">
          All results below are calculated in real-time by the inference engine and are not hardcoded for specific drug combinations. Itemized display includes inputs, comparison scenarios, mandatory nodes, expected directions, acceptable uncertainties, and unassumed premises.
        </p>
      </div>

      <div className="space-y-5">
        {evaluated.map(({ vc, checks, missingRequired, allPassed }) => (
          <article
            key={vc.id}
            className="rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] overflow-hidden"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EBE3D8] px-5 py-4">
              <div className="min-w-0 max-w-3xl">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B5B4D]">
                  <span>{vc.isPriorityCase ? 'Priority verification case' : 'Exploratory case'}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={
                      vc.contextPendingNoteZh
                        ? 'text-[#8A5311] font-medium'
                        : allPassed
                          ? 'text-[#15803D] font-medium'
                          : 'text-[#B91C1C] font-medium'
                    }
                  >
                    {vc.contextPendingNoteZh
                      ? 'Comparison incomplete (some items are for review only)'
                      : allPassed
                        ? 'All checks match model'
                        : 'Check mismatch'}
                  </span>
                </div>
                <h2 className="mt-1 text-base font-semibold text-[#2B2118]">
                  {vc.title}
                </h2>
                <p className="mt-1 text-xs text-[#6B5B4D] leading-relaxed">{vc.summaryZh}</p>
                <div className="mt-2 text-xs text-[#2B2118]">
                  <span className="text-[#6B5B4D]">Drugs: </span>
                  {vc.drugIds.map((id) => DRUG_MAP[id]?.name ?? id).join(' + ')}
                  <span className="mx-2 text-[#6B5B4D]" aria-hidden="true">·</span>
                  <span className="text-[#6B5B4D]">Primary context: </span>
                  <span className="font-mono-tabular">
                    volume={vc.context.volume}, asthma={vc.context.asthma}, baroreflex={vc.context.baroreflex}
                  </span>
                  {vc.compareContext && (
                    <>
                      <span className="mx-2 text-[#6B5B4D]" aria-hidden="true">·</span>
                      <span className="text-[#6B5B4D]">Compare: </span>
                      <span className="font-mono-tabular">
                        volume={vc.compareContext.volume}, asthma={vc.compareContext.asthma}, baroreflex={vc.compareContext.baroreflex}
                      </span>
                    </>
                  )}
                  {vc.primaryEndpointId && (
                    <>
                      <span className="mx-2 text-[#6B5B4D]" aria-hidden="true">·</span>
                      <span className="text-[#6B5B4D]">Primary endpoint: </span>
                      <span className="font-medium">
                        {resolveNodeDefinition(vc.primaryEndpointId)?.name ?? vc.primaryEndpointId}
                      </span>
                    </>
                  )}
                </div>
                {vc.contextPendingNoteZh && (
                  <p className="mt-2 rounded-[12px] border border-[#E59A3C]/40 bg-[#FDF3E3] px-3 py-1.5 text-[11px] text-[#7A4B0C]">
                    {vc.contextPendingNoteZh}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onLoadCaseInWorkbench(vc.id, false)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#2B2118] px-4 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#3F3124]"
                >
                  <span>Open in Workbench</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {vc.compareContext && (
                  <button
                    type="button"
                    onClick={() => onLoadCaseInWorkbench(vc.id, true)}
                    className="rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-4 py-1.5 text-xs font-medium text-[#2B2118] hover:bg-[#EBE3D8]/60"
                  >
                    Open comparison
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D]">
                  <tr>
                    <th className="px-5 py-2.5 font-medium">Node</th>
                    <th className="px-4 py-2.5 font-medium">Context</th>
                    <th className="px-4 py-2.5 font-medium">Expected</th>
                    <th className="px-4 py-2.5 font-medium">Derived</th>
                    <th className="px-4 py-2.5 font-medium">Rationale</th>
                    <th className="px-5 py-2.5 font-medium text-right">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBE3D8]">
                  {checks.map((chk, idx) => (
                    <tr key={`${chk.nodeId}-${idx}`} className="hover:bg-[#F9F5F0]/50">
                      <td className="px-5 py-2.5 font-medium text-[#2B2118]">{chk.nodeName}</td>
                      <td className="px-4 py-2.5 text-[#6B5B4D]">{chk.contextMatch}</td>
                      <td
                        className="px-4 py-2.5 whitespace-nowrap font-mono-tabular text-[#2B2118]"
                        title={Array.isArray(chk.expected) ? chk.expected.join(' / ') : chk.expected}
                      >
                        {Array.isArray(chk.expected)
                          ? chk.expected.map((s) => formatStateSymbol(s)).join(' / ')
                          : formatStateSymbol(chk.expected)}
                      </td>
                      <td
                        className="px-4 py-2.5 whitespace-nowrap font-mono-tabular font-semibold text-[#2B2118]"
                        title={chk.actual === 'undetermined' ? '? (mixed response)' : chk.actual}
                      >
                        {formatStateSymbol(chk.actual)}
                      </td>
                      <td className="px-4 py-2.5 text-[#6B5B4D] max-w-md leading-relaxed">
                        {chk.rationaleZh}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        {chk.passed ? (
                          <span className="inline-flex items-center gap-1 text-[#15803D] font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Pass
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#B91C1C] font-medium">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Mismatch
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-3 border-t border-[#EBE3D8] bg-[#F9F5F0]/70 px-5 py-3 text-[11px] text-[#6B5B4D] md:grid-cols-2">
              <div>
                <span className="font-medium text-[#2B2118]">Acceptable uncertainty:</span>
                {vc.acceptableUncertaintyZh}
              </div>
              <div>
                <span className="font-medium text-[#2B2118]">Do not assume:</span>
                {vc.doNotAssumeZh}
              </div>
              {missingRequired.length > 0 && (
                <div className="md:col-span-2 text-[#B91C1C] font-medium">
                  Missing required nodes: {missingRequired.join(', ')}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
