import { useEffect } from 'react';
import { Bookmark, Check, X } from 'lucide-react';
import { VALIDATION_CASES } from '../data/cases';
import { DRUG_MAP } from '../data/drugs';

interface ExamplesModalProps {
  open: boolean;
  activePresetId?: string;
  onSelectPreset: (caseId: string) => void;
  onClose: () => void;
}

export function ExamplesModal({
  open,
  activePresetId,
  onSelectPreset,
  onClose,
}: ExamplesModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Example Preset Cases"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#EBE3D8] px-5 py-4 bg-[#FAF6F0]">
          <div>
            <div className="flex items-center gap-2">
              <Bookmark className="h-4 w-4 text-[#B65E2E]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#2B2118]">
                Example Preset Cases · 示例案例
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#6B5B4D]">
              選擇預設臨床情境，自動帶入經典藥物組合、基礎生理情境與主要評估終點。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close examples panel"
            className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F0EAE1] hover:text-[#2B2118] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* List of cases */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 pv-scroll">
          {VALIDATION_CASES.map((c) => {
            const isActive = activePresetId === c.id;
            const drugNames = c.drugIds
              .map((id) => DRUG_MAP[id]?.name ?? id)
              .join(' + ');

            const contextBadges = [
              c.context.volume !== 'unknown' ? `Volume: ${c.context.volume}` : null,
              c.context.baroreflex !== 'unknown' ? `Baroreflex: ${c.context.baroreflex}` : null,
              c.context.asthma !== 'unknown' ? `Asthma: ${c.context.asthma}` : null,
              c.context.renalBaseline !== 'unknown' ? `Renal: ${c.context.renalBaseline}` : null,
              c.context.diabetes !== 'unknown' ? `Diabetes: ${c.context.diabetes}` : null,
              c.context.nsaidSensitivity !== 'unknown' ? `NSAID sens.: ${c.context.nsaidSensitivity}` : null,
            ].filter(Boolean);

            return (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onSelectPreset(c.id);
                  onClose();
                }}
                className={`w-full text-left rounded-[16px] border p-3.5 transition-all ${
                  isActive
                    ? 'border-[#D88C61] bg-[#FDF3E3] shadow-xs ring-1 ring-[#D88C61]'
                    : 'border-[#EBE3D8] bg-[#FFFDF9] hover:border-[#D88C61]/70 hover:bg-[#FAF6F0]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#2B2118]">
                        {c.title}
                      </span>
                      <span className="text-xs text-[#6B5B4D]">
                        {c.titleZh}
                      </span>
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#B65E2E]">
                      {drugNames}
                    </div>
                  </div>
                  {isActive && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#B65E2E] px-2.5 py-0.5 text-[11px] font-semibold text-[#FFFDF9]">
                      <Check className="h-3 w-3" />
                      <span>Active</span>
                    </span>
                  )}
                </div>

                <p className="mt-2 text-xs leading-relaxed text-[#6B5B4D]">
                  {c.summaryZh}
                </p>

                {contextBadges.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 pt-2 border-t border-[#EBE3D8]/60 text-[10.5px]">
                    <span className="text-[#8C7B6D] font-medium self-center mr-1">
                      Assumptions:
                    </span>
                    {contextBadges.map((badge, idx) => (
                      <span
                        key={idx}
                        className="rounded-md border border-[#EBE3D8] bg-[#F9F5F0] px-2 py-0.5 text-[#6B5B4D]"
                      >
                        {badge}
                      </span>
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#EBE3D8] px-5 py-3 bg-[#FAF6F0] text-xs text-[#6B5B4D]">
          <span>Each case tab maintains independent drug combinations and settings.</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-[#D5C8B8] bg-[#FFFDF9] px-4 py-1.5 font-medium text-[#2B2118] hover:bg-[#FDEEE4] transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
