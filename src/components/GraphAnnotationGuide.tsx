import { useEffect } from 'react';
import { X } from 'lucide-react';
import { TARGET_CLASS_LEGEND } from '../data/constants';

interface GraphAnnotationGuideProps {
  open: boolean;
  isPartialView: boolean;
  hiddenNodeCount: number;
  onClose: () => void;
}

export function GraphAnnotationGuide({
  open,
  isPartialView,
  hiddenNodeCount,
  onClose,
}: GraphAnnotationGuideProps) {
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
      aria-label="Pathway graph help"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2118]/35 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EBE3D8] bg-[#FAF6F0] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#2B2118]">Pathway graph help</h2>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              Description of main graph connections, state symbols, and target coloring. Exported graph retains the bottom legend.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pathway graph help"
            className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#FFFDF9] hover:text-[#2B2118]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 py-4 text-xs text-[#2B2118] pv-scroll">
          <section>
            <h3 className="font-semibold">Relationships</h3>
            <ul className="mt-2 space-y-1.5 text-[#6B5B4D]">
              <li className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-8 bg-[#15803D]" aria-hidden="true" />
                <span>Promote</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-8 bg-[#B91C1C]" aria-hidden="true" />
                <span>Inhibit</span>
              </li>
              <li className="flex items-center gap-2">
                <span
                  className="inline-block h-0 w-8 border-t-2 border-dashed border-[#6B5B4D]"
                  aria-hidden="true"
                />
                <span>Feedback (lateral dashed feedback; color still denotes promotion/inhibition, not risk alert)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#8A5311]" aria-hidden="true" />
                <span>Limit magnitude</span>
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold">Top-right status</h3>
            <p className="mt-1.5 leading-relaxed text-[#6B5B4D]">
              <span className="font-semibold text-[#15803D]">+</span> Increase
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#6B5B4D]">0</span> No clear change
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#B91C1C]">−</span> Decrease
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#8A5311]">?</span> Undetermined (possibly due to conflicting inputs, feedback, or non-convergence; does not equal 0)
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#15803D]">+*</span> Increase limited
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#15803D]">+↩</span> Reversal
            </p>
          </section>

          <section>
            <h3 className="font-semibold">Target fill (12%)</h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {TARGET_CLASS_LEGEND.map((item) => (
                <span
                  key={item.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-2 py-0.5 text-[11px] text-[#6B5B4D]"
                >
                  <span
                    className="h-3 w-3 rounded-[3px] border"
                    style={{ backgroundColor: item.fillHex, borderColor: item.hex }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
              ))}
            </div>
          </section>

          <p className={`leading-relaxed ${isPartialView ? 'font-semibold text-[#8A5311]' : 'text-[#6B5B4D]'}`}>
            {isPartialView
              ? `PARTIAL VIEW: ${hiddenNodeCount} active node(s) hidden — unshown pathways do NOT imply absence of risk · Endpoint icons: lucide-react v0.546.0 (ISC)`
              : 'Endpoint icons: lucide-react v0.546.0 (ISC license, bundled offline) · No drug abbreviations shown on arrows'}
          </p>
        </div>
      </div>
    </div>
  );
}
