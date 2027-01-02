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
  return reason;
}

export function DdiPanel({
  inference,
  includeMetabolismInteractions,
  onToggleInteractions,
  onOpenFinding,
}: DdiPanelProps) {
  const metabolism = inference.metabolism;
  if (!metabolism) return null;

  return (
    <section
      aria-label="Metabolism and DDI"
      className="flex max-h-[46vh] shrink-0 flex-col overflow-hidden rounded-[18px] border border-[#EBE3D8] bg-[#FFFDF9] px-3 py-2 xl:max-h-[46%]"
    >
      <div className="flex flex-col gap-1.5">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-[#2B2118]">Metabolism & DDI</h2>
          <p className="text-[11px] text-[#6B5B4D]">
            主圖 +／− 仍是相對基線。較強／較弱是相對同一選藥但去掉作用藥，不是逆轉。
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleInteractions}
          className="self-start rounded-full border border-[#D9CFC2] bg-[#F9F5F0] px-2.5 py-1 text-[11px] font-medium text-[#2B2118]"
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
      <p className="mt-1 text-[11px] leading-relaxed text-[#6B5B4D]">
        {includeMetabolismInteractions
          ? '此開關決定是否把一藥對另一藥的代謝抑制或誘導計入主圖與比較。各藥自身藥效一律照常計算。'
          : '目前不計入代謝交互：各藥自身藥效仍計算；一藥對另一藥的代謝抑制或誘導不進入主圖與比較。'}
      </p>
      <p className="mt-1 text-[11px] text-[#6B5B4D]">{metabolism.disclaimerZh}</p>
      <div className="mt-1 min-h-0 flex-1 overflow-y-auto pv-scroll">
        {metabolism.findings.length === 0 ? (
          <p className="mt-1 text-[11px] text-[#6B5B4D]">選取兩隻或以上藥物後，這裡列出已記錄、未確認或未記錄的組合。</p>
        ) : (
          <ul className="mt-1 space-y-2">
            {metabolism.findings.map((finding) => (
              <li key={finding.id} className="rounded-xl border border-[#EBE3D8] bg-[#F9F5F0] px-2.5 py-1.5">
                <button
                  type="button"
                  className="mb-1 text-[11px] font-semibold text-[#8A5311] underline-offset-2 hover:underline"
                  onClick={() => onOpenFinding?.(finding.id)}
                >
                  查看詳細機制
                </button>
                <p className="text-[11px] font-semibold text-[#2B2118]">
                  {finding.status === 'recorded' ? '已記錄交互' : finding.status === 'unconfirmed' ? '未確認' : '未記錄'}
                  {' · '}
                  {finding.enzymeOrProcessId || '無共用過程'}
                  {' · '}
                  {finding.comparisonLabelZh}
                </p>
                <p className="text-[11px] text-[#2B2118]">{finding.statusSentenceZh}</p>
                <p className="text-[11px] text-[#6B5B4D]">{finding.mechanismZh}</p>
                <p className="text-[11px] text-[#6B5B4D]">
                  作用藥 {drugLabel(finding.perpetratorDrugId)}；受影響 {drugLabel(finding.affectedDrugId)}
                  {finding.affectedEntity ? `（${entityLabel(finding.affectedEntity)}）` : ''}
                  。是否進入主圖：{finding.enteredMainGraph ? '是' : '否'}。
                </p>
                {finding.pharmacodynamicEffectZh && (
                  <p className="text-[11px] text-[#6B5B4D]">{finding.pharmacodynamicEffectZh}</p>
                )}
                {finding.unjudgedReasonZh && (
                  <p className="text-[11px] text-[#8A5311]">{displayUnjudgedReason(finding.unjudgedReasonZh)}</p>
                )}
                {finding.limitsZh && <p className="text-[11px] text-[#6B5B4D]">{finding.limitsZh}</p>}
                <p className="text-[11px] text-[#6B5B4D]">
                  來源：
                  {finding.sourceIds.length === 0
                    ? '無組合來源'
                    : finding.sourceIds.map((id) => SOURCE_MAP[id]?.title ?? id).join('；')}
                  。覆核狀態：未核對。
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
