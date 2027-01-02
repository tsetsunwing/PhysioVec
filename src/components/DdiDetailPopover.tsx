import { X } from 'lucide-react';
import { DdiDetailView } from '../engine/compactGraph';

interface DdiDetailPopoverProps {
  detail: DdiDetailView | null;
  onClose: () => void;
}

export function DdiDetailPopover({ detail, onClose }: DdiDetailPopoverProps) {
  if (!detail) return null;

  return (
    <div
      role="dialog"
      aria-label="DDI mechanism details"
      className="fixed inset-x-3 bottom-3 z-40 max-h-[78vh] overflow-y-auto rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl pv-scroll md:inset-x-auto md:bottom-auto md:left-6 md:top-24 md:w-[400px]"
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#EBE3D8] px-4 py-3.5">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#2B2118] leading-snug">{detail.titleZh}</h3>
          <p className="mt-0.5 text-xs text-[#6B5B4D]">Mechanism detail. Process nodes are not returned to the main graph.</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close DDI details"
          className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="space-y-3 px-4 py-3 text-xs text-[#2B2118]">
        <div>
          <div className="text-[11px] font-medium text-[#6B5B4D]">Mechanism</div>
          <ul className="mt-1 space-y-1 leading-relaxed">
            {detail.mechanismStepsZh.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </div>
        {detail.processNotesZh.length > 0 && (
          <div>
            <div className="text-[11px] font-medium text-[#6B5B4D]">Process and metabolite</div>
            <ul className="mt-1 space-y-1 leading-relaxed text-[#6B5B4D]">
              {detail.processNotesZh.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="leading-relaxed text-[#6B5B4D]">{detail.comparisonBaselineZh}</p>
        {detail.conditionsZh && <p className="leading-relaxed text-[#6B5B4D]">{detail.conditionsZh}</p>}
        {detail.limitsZh && <p className="leading-relaxed text-[#6B5B4D]">{detail.limitsZh}</p>}
        {detail.uncertaintyZh && <p className="leading-relaxed text-[#8A5311]">{detail.uncertaintyZh}</p>}
        <p className="leading-relaxed text-[#6B5B4D]">
          來源：{detail.sourceTitles.length > 0 ? detail.sourceTitles.join('；') : '無組合來源'}
          . Entered main graph: {detail.enteredMainGraph ? 'yes' : 'no'}.
        </p>
      </div>
    </div>
  );
}
