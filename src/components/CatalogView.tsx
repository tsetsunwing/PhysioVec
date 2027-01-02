import { useMemo, useState } from 'react';
import { SIX_SYSTEM_CATALOG } from '../data/catalog';
import { ORGAN_SYSTEMS } from '../data/constants';
import { OrganSystem } from '../types/pharma';

interface CatalogViewProps {
  onFocusNodeInWorkbench: (nodeId: string) => void;
}

const SUPPORT_LABEL = {
  supported: { label: 'Supported', labelZh: 'Supported', color: '#15803D' },
  unverified: { label: 'Unverified', labelZh: 'Unverified', color: '#9A6316' },
  insufficient: { label: 'Insufficient data', labelZh: 'Insufficient data', color: '#6B5B4D' },
} as const;

export function CatalogView({ onFocusNodeInWorkbench }: CatalogViewProps) {
  const [systemFilter, setSystemFilter] = useState<OrganSystem | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'supported' | 'unverified' | 'insufficient'>('all');

  const coreEntries = useMemo(
    () =>
      SIX_SYSTEM_CATALOG.filter(
        (e) =>
          !e.isExtendedCandidate &&
          (systemFilter === 'all' || e.system === systemFilter) &&
          (statusFilter === 'all' || e.supportStatus === statusFilter),
      ),
    [systemFilter, statusFilter],
  );

  const extendedEntries = useMemo(
    () => SIX_SYSTEM_CATALOG.filter((e) => e.isExtendedCandidate),
    [],
  );

  const counts = useMemo(() => {
    const core = SIX_SYSTEM_CATALOG.filter((e) => !e.isExtendedCandidate);
    return {
      total: core.length,
      supported: core.filter((e) => e.supportStatus === 'supported').length,
      unverified: core.filter((e) => e.supportStatus === 'unverified').length,
      insufficient: core.filter((e) => e.supportStatus === 'insufficient').length,
    };
  }, []);

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#2B2118]">Six-System Catalog</h1>
        <p className="mt-1 text-sm text-[#6B5B4D] max-w-3xl">
          Catalog of physiology measures and clinical endpoints across six systems (cardiovascular, respiratory and airway, renal fluid and electrolytes, central nervous system, gastrointestinal and smooth muscle, metabolic and coagulation). Each item is marked supported, unverified, or insufficient data. Pathways without evidence are not invented.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#6B5B4D]">
          <span>
            Core items: <strong className="font-mono-tabular text-[#2B2118]">{counts.total}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-[#15803D]">
            Supported: <strong className="font-mono-tabular">{counts.supported}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="text-[#9A6316]">
            Unverified: <strong className="font-mono-tabular">{counts.unverified}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Insufficient data: <strong className="font-mono-tabular text-[#2B2118]">{counts.insufficient}</strong>
          </span>
        </div>
      </div>

      {/* Interactive filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] px-4 py-3">
        <label className="flex items-center gap-2 text-xs text-[#6B5B4D]">
          <span>System</span>
          <select
            value={systemFilter}
            onChange={(e) => setSystemFilter(e.target.value as OrganSystem | 'all')}
            className="rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-1.5 text-xs text-[#2B2118]"
          >
            <option value="all">All 6 systems</option>
            {ORGAN_SYSTEMS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-1 rounded-full border border-[#EBE3D8] bg-[#F9F5F0] p-1">
          {(['all', 'supported', 'unverified', 'insufficient'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === st
                  ? 'bg-[#F2A679]/35 text-[#2B2118]'
                  : 'text-[#6B5B4D] hover:text-[#2B2118]'
              }`}
            >
              {st === 'all' ? 'All' : SUPPORT_LABEL[st].label}
            </button>
          ))}
        </div>
      </div>

      {/* Core table */}
      <div className="overflow-x-auto rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D]">
            <tr>
              <th className="px-4 py-3 font-medium">System</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Variable / Endpoint</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Notes</th>
              <th className="px-4 py-3 font-medium text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBE3D8]">
            {coreEntries.map((entry) => {
              const sys = ORGAN_SYSTEMS.find((s) => s.key === entry.system);
              const meta = SUPPORT_LABEL[entry.supportStatus];
              return (
                <tr key={entry.id} className="hover:bg-[#F9F5F0]/60">
                  <td className="px-4 py-3 whitespace-nowrap text-[#6B5B4D]">
                    {sys?.label ?? entry.system}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#6B5B4D]">
                    {entry.kind === 'physiology' ? 'Physiology' : 'Endpoint (risk)'}
                  </td>
                  <td className="px-4 py-3 font-medium text-[#2B2118]">
                    {entry.nameEn}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap font-medium" style={{ color: meta.color }}>
                    {meta.label}
                  </td>
                  <td className="px-4 py-3 text-[#6B5B4D] max-w-md leading-relaxed">
                    {entry.noteZh}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    {entry.nodeId ? (
                      <button
                        type="button"
                        onClick={() => onFocusNodeInWorkbench(entry.nodeId!)}
                        className="rounded-full px-2.5 py-1 font-medium text-[#B65E2E] hover:bg-[#F2A679]/20"
                      >
                        Inspect node
                      </button>
                    ) : (
                      <span className="text-[#8C7B6D]">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Separated Extended Candidates */}
      <div className="rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] p-5">
        <h2 className="text-sm font-semibold text-[#2B2118]">
          Extended Candidates (Separated from Six-System v1 Core)
        </h2>
        <p className="mt-0.5 text-xs text-[#6B5B4D]">
          The following are future expansion candidates, recorded separately from the first edition of the six major systems catalog to avoid confusion and coverage overlap.
        </p>
        <div className="mt-3 divide-y divide-[#EBE3D8]">
          {extendedEntries.map((entry) => (
            <div key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
              <div>
                <span className="font-medium text-[#2B2118]">{entry.nameEn}</span>
              </div>
              <div className="text-[#6B5B4D]">{entry.noteZh}</div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
