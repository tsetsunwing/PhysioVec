import { SOURCE_MAP } from '../data/sources';
import { displayMedicalTextEn, findingStatusLabelEn } from '../engine/ddiDisplay';
import { InferenceOutput } from '../types/pharma';

interface DdiPanelProps {
  inference: InferenceOutput;
  includeMetabolismInteractions: boolean;
  onToggleInteractions: () => void;
  onOpenFinding?: (findingId: string) => void;
}

function displayUnjudgedReason(reason: string): string {
  if (reason.startsWith('交互層已關閉')) {
    return displayMedicalTextEn('代謝交互目前不計入。作用藥自身藥效仍保留，代謝交互不進入比較。');
  }
  return displayMedicalTextEn(reason);
}

function displayDisclaimer(text: string): string {
  return displayMedicalTextEn(text)
    .replace(
      ' Main-graph +/− remains relative to baseline. Stronger or weaker is a comparison with the same selected drugs after removing the perpetrator drug.',
      '',
    )
    .trim();
}

function displayLimits(text: string): string {
  return displayMedicalTextEn(text)
    .replace('This version does not calculate concentration, dose, effect size, or genotype. ', '')
    .replace('This version does not calculate concentration, dose, effect size, or genotype.', '')
    .trim();
}

export function DdiPanel({
  inference,
  includeMetabolismInteractions,
  onToggleInteractions,
  onOpenFinding,
}: DdiPanelProps) {
  const metabolism = inference.metabolism;
  if (!metabolism) return null;

  const disclaimer = displayDisclaimer(metabolism.disclaimerZh);
  const allUnverified = metabolism.findings.every((finding) => finding.reviewStatus === 'unverified');

  return (
    <section
      aria-label="Metabolism and DDI"
      className="flex max-h-[32vh] min-h-0 shrink flex-col overflow-hidden rounded-[18px] border border-[#EBE3D8] bg-[#FFFDF9] px-4 py-2.5 xl:max-h-[30%]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-[#2B2118]">Metabolism & DDI</h2>
        </div>
        <button
          type="button"
          onClick={onToggleInteractions}
          className="shrink-0 rounded-full border border-[#D9CFC2] bg-[#F9F5F0] px-2.5 py-1 text-[11px] font-medium text-[#2B2118]"
          aria-pressed={includeMetabolismInteractions}
          title={
            includeMetabolismInteractions
              ? 'Metabolism inhibition or induction of one drug by another is counted. Click to leave it uncounted.'
              : 'Metabolism inhibition or induction of one drug by another is not counted. Click to count it.'
          }
        >
          {includeMetabolismInteractions ? 'Interactions: counted' : 'Interactions: not counted'}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[#6B5B4D]">
        {includeMetabolismInteractions
          ? 'Counts metabolic inhibition or induction of one drug by another. Each drug’s own pharmacologic action is still calculated.'
          : 'Metabolism interactions are not counted. Each drug’s own pharmacologic action is still calculated.'}
      </p>
      {allUnverified && metabolism.findings.length > 0 && (
        <p className="mt-1 text-[11px] text-[#6B5B4D]">These interaction records are unverified.</p>
      )}
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto pv-scroll">
        {metabolism.findings.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-[#6B5B4D]">
            Select two or more drugs to list recorded, unconfirmed, or unrecorded combinations here.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {metabolism.findings.map((finding) => {
              const status = findingStatusLabelEn(finding.status);
              const statusSentence = finding.statusSentenceZh
                ? displayMedicalTextEn(finding.statusSentenceZh)
                : '';
              const showStatusSentence =
                Boolean(statusSentence) && statusSentence !== `${status}.` && statusSentence !== status;
              const limits = finding.limitsZh ? displayLimits(finding.limitsZh) : '';
              const reason = finding.unjudgedReasonZh
                ? displayUnjudgedReason(finding.unjudgedReasonZh)
                : '';
              return (
                <li key={finding.id} className="rounded-xl border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-semibold leading-relaxed text-[#2B2118]">
                      {status}
                    </p>
                    <button
                      type="button"
                      className="shrink-0 text-[11px] font-semibold text-[#8A5311] underline-offset-2 hover:underline"
                      onClick={() => onOpenFinding?.(finding.id)}
                    >
                      查看詳細機制
                    </button>
                  </div>
                  {showStatusSentence && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[#2B2118]">{statusSentence}</p>
                  )}
                  {reason && <p className="mt-1 text-[11px] leading-relaxed text-[#8A5311]">{reason}</p>}
                  {limits && <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">{limits}</p>}
                  <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">
                    來源：
                    {finding.sourceIds.length === 0
                      ? '無組合來源'
                      : finding.sourceIds.map((id) => SOURCE_MAP[id]?.title ?? id).join('；')}
                    {!allUnverified ? `。覆核狀態：${finding.reviewStatus === 'unverified' ? '未核對' : finding.reviewStatus}。` : '。'}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
        {disclaimer && <p className="mt-2 text-[11px] leading-relaxed text-[#6B5B4D]">{disclaimer}</p>}
      </div>
    </section>
  );
}
