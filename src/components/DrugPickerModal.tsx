import { useMemo, useState } from 'react';
import { Check, Search, X } from 'lucide-react';
import { DRUGS } from '../data/drugs';
import { REVIEW_STATUS_META } from '../data/constants';

interface DrugPickerModalProps {
  open: boolean;
  selectedDrugIds: string[];
  onToggleDrug: (drugId: string) => void;
  onClose: () => void;
}

export function DrugPickerModal({
  open,
  selectedDrugIds,
  onToggleDrug,
  onClose,
}: DrugPickerModalProps) {
  const [query, setQuery] = useState('');

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = DRUGS.filter((d) => {
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.abbreviation.toLowerCase().includes(q) ||
        d.drugClass.toLowerCase().includes(q) ||
        d.drugClassZh.toLowerCase().includes(q) ||
        (d.representativeOf?.toLowerCase().includes(q) ?? false)
      );
    });

    const map = new Map<string, typeof DRUGS>();
    matches.forEach((d) => {
      const list = map.get(d.drugClass) ?? [];
      list.push(d);
      map.set(d.drugClass, list);
    });
    return Array.from(map.entries());
  }, [query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Select drugs"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B2118]/35 p-4"
      onClick={onClose}
    >
      <div
        className="flex max-h-[82vh] w-full max-w-2xl flex-col rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#EBE3D8] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-[#2B2118]">Select Drugs</h2>
            <p className="mt-0.5 text-xs text-[#6B5B4D]">
              支援多選並於同圖疊加顯示。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drug selector"
            className="rounded-full p-1.5 text-[#6B5B4D] hover:bg-[#F9F5F0] hover:text-[#2B2118]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[#EBE3D8] px-5 py-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5B4D]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search drug name, abbreviation, or class (e.g. ACE, NSAID, β2)..."
              aria-label="Search drugs"
              className="w-full rounded-full border border-[#EBE3D8] bg-[#F9F5F0] py-2 pl-10 pr-4 text-sm text-[#2B2118] placeholder:text-[#6B5B4D] focus:bg-[#FFFDF9]"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pv-scroll space-y-5">
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#6B5B4D]">
              找不到符合「{query}」的藥物。
            </div>
          ) : (
            grouped.map(([cls, list]) => (
              <div key={cls}>
                <h3 className="mb-2 text-xs font-semibold text-[#6B5B4D]">
                  {list[0].drugClassZh && list[0].drugClassZh !== cls ? `${cls} · ${list[0].drugClassZh}` : cls}
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {list.map((drug) => {
                    const selected = selectedDrugIds.includes(drug.id);
                    const review = REVIEW_STATUS_META[drug.reviewStatus];
                    return (
                      <button
                        key={drug.id}
                        type="button"
                        onClick={() => onToggleDrug(drug.id)}
                        aria-pressed={selected}
                        className={`flex items-start justify-between gap-2 rounded-[14px] border p-3 text-left transition-colors ${
                          selected
                            ? 'border-[#D88C61] bg-[#F2A679]/25'
                            : 'border-[#EBE3D8] bg-[#FFFDF9] hover:bg-[#F9F5F0]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-semibold text-[#2B2118]">
                            <span>{drug.name}</span>
                          </div>
                          <div className="mt-1 text-[11px] text-[#6B5B4D] leading-relaxed">
                            {drug.descriptionZh}
                          </div>
                          <div className="mt-1.5 text-[11px] text-[#6B5B4D]">
                            <span>Targets: {drug.actions.length}</span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span style={{ color: review.color }}>{review.labelZh}</span>
                            {drug.isClassRepresentative && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span>{drug.representativeOf} representative</span>
                              </>
                            )}
                          </div>
                        </div>
                        <div
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            selected
                              ? 'border-[#2B2118] bg-[#2B2118] text-[#FFFDF9]'
                              : 'border-[#D5C8B8] bg-[#FFFDF9]'
                          }`}
                          aria-hidden="true"
                        >
                          {selected && <Check className="h-3.5 w-3.5" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#EBE3D8] bg-[#F9F5F0] px-5 py-3">
          <span className="text-xs text-[#6B5B4D]">
            Selected: <span className="font-mono-tabular font-semibold text-[#2B2118]">{selectedDrugIds.length}</span> drugs
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#2B2118] px-5 py-1.5 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529]"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
