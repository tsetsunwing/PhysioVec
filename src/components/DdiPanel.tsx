import { DRUG_MAP } from '../data/drugs';
import { SOURCE_MAP } from '../data/sources';
import { InferenceOutput } from '../types/pharma';

interface DdiPanelProps {
  inference: InferenceOutput;
  includeMetabolismInteractions: boolean;
  onToggleInteractions: () => void;
  onOpenFinding?: (findingId: string) => void;
}

function drugLabel(id: string): string {
  return DRUG_MAP[id]?.name ?? id;
}

function entityLabel(entity?: string): string {
  if (entity === 'active-metabolite') return '活性代謝物';
  if (entity === 'prodrug') return '前藥';
  if (entity === 'parent') return '原藥';
  return entity ?? '';
}

function displayUnjudgedReason(reason: string): string {
  if (reason.startsWith('交互層已關閉')) {
    return '代謝交互目前不計入。作用藥自身藥效仍保留，代謝交互不進入比較。';
  }
  return reason
    .replace('模型只給定性比較。', '')
    .replace('模型只給定性比較', '')
    .trim();
}

function displayDisclaimer(text: string): string {
  return text
    .replace('主圖 +／− 仍是相對基線；較強／較弱是相對同一選藥但去掉作用藥的比較。', '')
    .trim();
}

function displayLimits(text: string): string {
  return text.replace('第一版不計算濃度、劑量、效應大小或基因型。', '').trim();
}

function statusLabel(status: string): string {
  if (status === 'recorded') return '已記錄交互';
  if (status === 'unconfirmed') return '未確認';
  return '未記錄';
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
              ? '目前會計入一藥對另一藥的代謝抑制或誘導。點擊後改為不計入。'
              : '目前不計入一藥對另一藥的代謝抑制或誘導。點擊後改為計入。'
          }
        >
          {includeMetabolismInteractions ? '代謝交互：計入' : '代謝交互：不計入'}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-[#6B5B4D]">
        {includeMetabolismInteractions
          ? '計入一藥對另一藥的代謝抑制或誘導。各藥自身藥效一律照常計算。'
          : '目前不計入代謝交互。各藥自身藥效仍計算。'}
      </p>
      {allUnverified && metabolism.findings.length > 0 && (
        <p className="mt-1 text-[11px] text-[#6B5B4D]">以下交互紀錄未核對。</p>
      )}
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto pv-scroll">
        {metabolism.findings.length === 0 ? (
          <p className="text-[11px] leading-relaxed text-[#6B5B4D]">
            選取兩隻或以上藥物後，這裡列出已記錄、未確認或未記錄的組合。
          </p>
        ) : (
          <ul className="space-y-2.5">
            {metabolism.findings.map((finding) => {
              const status = statusLabel(finding.status);
              const showStatusSentence =
                Boolean(finding.statusSentenceZh) && finding.statusSentenceZh !== `${status}。`;
              const limits = finding.limitsZh ? displayLimits(finding.limitsZh) : '';
              const reason = finding.unjudgedReasonZh
                ? displayUnjudgedReason(finding.unjudgedReasonZh)
                : '';
              return (
                <li key={finding.id} className="rounded-xl border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[11px] font-semibold leading-relaxed text-[#2B2118]">
                      {status}
                      {' · '}
                      {finding.enzymeOrProcessId || '無共用過程'}
                      {' · '}
                      {finding.comparisonLabelZh}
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
                    <p className="mt-1 text-[11px] leading-relaxed text-[#2B2118]">{finding.statusSentenceZh}</p>
                  )}
                  <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">
                    作用藥 {drugLabel(finding.perpetratorDrugId)}；受影響 {drugLabel(finding.affectedDrugId)}
                    {finding.affectedEntity ? `（${entityLabel(finding.affectedEntity)}）` : ''}
                    。進入主圖：{finding.enteredMainGraph ? '是' : '否'}。
                  </p>
                  {finding.pharmacodynamicEffectZh && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">
                      {finding.pharmacodynamicEffectZh}
                    </p>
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
