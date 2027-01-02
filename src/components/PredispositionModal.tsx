import { useEffect } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { ContextState } from '../types/pharma';
import { PREDISPOSITION_SETTINGS } from '../data/predisposition';

interface PredispositionModalProps {
  open: boolean;
  context: ContextState;
  onChangeContext: (key: keyof ContextState, value: string) => void;
  onResetAll: () => void;
  onClose: () => void;
}

export function PredispositionModal({ open, context, onChangeContext, onResetAll, onClose }: PredispositionModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  const activeCount = PREDISPOSITION_SETTINGS.filter((s) => context[s.key] === s.onValue).length;

  return (
    <div role="dialog" aria-modal="true" aria-label="Predisposition and scenario settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <div className="w-full max-w-xl rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between border-b border-[#EBE3D8] px-5 py-4 bg-[#FAF6F0]">
          <div>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-[#B65E2E]" aria-hidden="true" />
              <h2 className="text-base font-semibold text-[#2B2118]">Predisposition & Scenarios</h2>
            </div>
            <p className="mt-1 text-xs text-[#6B5B4D] leading-relaxed">Off uses general/absence of the state as a model assumption rather than confirming the patient's actual status; legacy "unspecified" items convert to Off.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close predisposition panel" className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F0EAE1]"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex items-center justify-between border-b border-[#EBE3D8] px-5 py-2.5 bg-[#FFFDF9] text-xs">
          <span className="text-[#6B5B4D]">已啟用 <strong>{activeCount}</strong> 項</span>
          {activeCount > 0 && <button type="button" onClick={onResetAll} className="inline-flex items-center gap-1 font-medium text-[#8A5311] hover:underline"><RotateCcw className="h-3 w-3" />全部關閉</button>}
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-3 pv-scroll">
          {PREDISPOSITION_SETTINGS.map((item) => {
            const isOn = context[item.key] === item.onValue;
            return (
              <div key={item.key} className="rounded-[16px] border border-[#EBE3D8] bg-[#FFFDF9] p-3.5">
                <div className="flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2"><span className="text-sm font-semibold text-[#2B2118]">{item.title}</span></div>
                    <p className="mt-0.5 text-[11px] text-[#6B5B4D] leading-relaxed">{item.descriptionZh}</p>
                    <p className="mt-1 text-xs font-medium text-[#6B5B4D]">{isOn ? `On · ${item.onLabelZh}` : `Off · ${item.offLabelZh}`}</p>
                  </div>
                  <button type="button" role="switch" aria-checked={isOn} aria-label={item.title}
                    onClick={() => onChangeContext(item.key, isOn ? item.offValue : item.onValue)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D88C61] ${isOn ? 'border-[#B65E2E] bg-[#B65E2E]' : 'border-[#D9CFC2] bg-[#E8E1D5]'}`}>
                    <span aria-hidden="true" className={`pointer-events-none inline-block h-4 w-4 rounded-full bg-[#FFFDF9] shadow-xs transition-transform mt-0.5 ${isOn ? 'translate-x-[22px]' : 'translate-x-[2px]'}`} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center justify-between border-t border-[#EBE3D8] px-5 py-3 bg-[#FAF6F0] text-xs">
          <span className="text-[#6B5B4D]">變更情境會即時更新目前的圖譜。</span>
          <button type="button" onClick={onClose} className="rounded-full bg-[#2B2118] px-4 py-1.5 font-medium text-[#FFFDF9] hover:bg-[#433529]">完成</button>
        </div>
      </div>
    </div>
  );
}
