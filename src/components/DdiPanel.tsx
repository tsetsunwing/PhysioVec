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
      className="shrink-0 rounded-[18px] border border-[#EBE3D8] bg-[#FFFDF9] px-3 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold text-[#2B2118]">Metabolism & DDI</h2>
          <p className="text-[11px] text-[#6B5B4D]">
            主圖 +／− 仍是相對基線。較強／較弱是相對同一選藥但去掉作用藥，不是逆轉。
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleInteractions}
          className="rounded-full border border-[#D9CFC2] bg-[#F9F5F0] px-2.5 py-1 text-[11px] font-medium text-[#2B2118]"
          aria-pressed={includeMetabolismInteractions}
        >
          {includeMetabolismInteractions ? '交互層：開啟' : '交互層：關閉'}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-[#6B5B4D]">{metabolism.disclaimerZh}</p>
      {metabolism.findings.length === 0 ? (
        <p className="mt-1 text-[11px] text-[#6B5B4D]">選取兩隻或以上藥物後，這裡列出已記錄、未確認或未記錄的組合。</p>
      ) : (
        <ul className="mt-2 max-h-40 space-y-2 overflow-y-auto">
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
                <p className="text-[11px] text-[#8A5311]">{finding.unjudgedReasonZh}</p>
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
    </section>
  );
}
