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
      aria-label="路徑圖註解說明"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2118]/35 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#EBE3D8] bg-[#FAF6F0] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#2B2118]">路徑圖註解說明</h2>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              說明主圖連線、狀態符號、標的填色與 DDI 文字標記。匯出圖仍保留底部圖例。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉路徑圖註解說明"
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
                <span>Promote（促進）</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-block h-0.5 w-8 bg-[#B91C1C]" aria-hidden="true" />
                <span>Inhibit（抑制）</span>
              </li>
              <li className="flex items-center gap-2">
                <span
                  className="inline-block h-0 w-8 border-t-2 border-dashed border-[#6B5B4D]"
                  aria-hidden="true"
                />
                <span>Feedback（外側虛線回饋；線色仍表促進／抑制，非風險警報）</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#8A5311]" aria-hidden="true" />
                <span>Limit（限制幅度）</span>
              </li>
            </ul>
          </section>

          <section>
            <h3 className="font-semibold">Top-right status</h3>
            <p className="mt-1.5 leading-relaxed text-[#6B5B4D]">
              <span className="font-semibold text-[#15803D]">+</span> 上升
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#6B5B4D]">0</span> 無明顯改變
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#B91C1C]">−</span> 下降
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#8A5311]">?</span> 未能判定（可能因相反輸入、回饋或計算未收斂；不等於 0）
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#15803D]">+*</span> 升幅受限
              <span className="mx-2">·</span>
              <span className="font-semibold text-[#15803D]">+↩</span> 逆轉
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

          <section>
            <h3 className="font-semibold">DDI</h3>
            <p className="mt-1.5 leading-relaxed text-[#6B5B4D]">
              Text markers DDI stronger / weaker / similar / unknown are a comparison without the perpetrator drug. They are not the main-graph +/−, and they are not reversal. 點擊 DDI 標記可看詳細機制。
            </p>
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
