import { DATA_SOURCES } from '../data/sources';
import { ENDPOINT_ICON_LIST } from '../data/endpointIcons';
import { NODE_MAP } from '../data/nodes';
import { REVIEW_STATUS_META, VERB_DEFINITIONS } from '../data/constants';
import { EdgeVerb } from '../types/pharma';

export function SourcesView() {
  const verbs = Object.entries(VERB_DEFINITIONS) as Array<
    [EdgeVerb, { chemblRef: string; noteZh: string }]
  >;

  return (
    <main className="mx-auto max-w-[1440px] px-4 py-6 md:px-6 space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-[#2B2118]">Sources & Vocabulary</h1>
        <p className="mt-1 text-sm text-[#6B5B4D] max-w-3xl">
          Audit versions, licenses, and review statuses of ChEMBL, BindingDB, DrugBank, PrimeKG, and internal physiological reconciliation data. This application does not require login and does not sync user settings to the cloud by default.
        </p>
      </div>

      {/* Database inventory */}
      <section className="overflow-x-auto rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9]">
        <div className="border-b border-[#EBE3D8] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#2B2118]">Data Sources & Review Status</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D]">
            <tr>
              <th className="px-5 py-3 font-medium">Database</th>
              <th className="px-4 py-3 font-medium">Version</th>
              <th className="px-4 py-3 font-medium">License</th>
              <th className="px-4 py-3 font-medium">Network</th>
              <th className="px-4 py-3 font-medium">Review</th>
              <th className="px-5 py-3 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBE3D8]">
            {DATA_SOURCES.map((src) => {
              const rev = REVIEW_STATUS_META[src.reviewStatus];
              return (
                <tr key={src.id} className="hover:bg-[#F9F5F0]/60">
                  <td className="px-5 py-3 font-medium text-[#2B2118]">
                    {src.database}
                    <div className="text-[11px] font-normal text-[#6B5B4D]">{src.title}</div>
                  </td>
                  <td className="px-4 py-3 text-[#6B5B4D]">{src.version}</td>
                  <td className="px-4 py-3 text-[#6B5B4D]">{src.license}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-[#6B5B4D]">
                    {src.requiresNetwork ? 'Requires network (external ref)' : 'Bundled offline'}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap font-medium" style={{ color: rev.color }}>
                    {rev.label}
                  </td>
                  <td className="px-5 py-3 text-[#6B5B4D] max-w-md leading-relaxed">
                    {src.notesZh}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Clinical endpoint icons attribution */}
      <section className="overflow-x-auto rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9]">
        <div className="border-b border-[#EBE3D8] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#2B2118]">
            Clinical Endpoint SVG Icons (Bundled Offline)
          </h2>
          <p className="mt-0.5 text-xs text-[#6B5B4D]">
            All clinical endpoint icons are sourced from the local lucide-react v0.546.0 package (ISC license, partially derived from Feather Icons MIT); no custom anatomical icons were drawn.
          </p>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D]">
            <tr>
              <th className="px-5 py-3 font-medium">Icon</th>
              <th className="px-4 py-3 font-medium">Endpoint</th>
              <th className="px-4 py-3 font-medium">Library & License</th>
              <th className="px-5 py-3 font-medium">Selection Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBE3D8]">
            {ENDPOINT_ICON_LIST.map((item) => {
              const Icon = item.icon;
              const endpointName =
                item.endpointId === 'default'
                  ? 'Fallback (default)'
                  : NODE_MAP[item.endpointId]?.name ?? item.endpointId;
              return (
                <tr key={item.endpointId} className="hover:bg-[#F9F5F0]/60">
                  <td className="px-5 py-2.5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-2 font-mono-tabular text-[#2B2118]">
                      <Icon className="h-4 w-4 text-[#6B5B4D]" aria-hidden="true" />
                      {item.iconName}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-medium text-[#2B2118]">{endpointName}</td>
                  <td className="px-4 py-2.5 text-[#6B5B4D]">
                    {item.library} · {item.license}
                  </td>
                  <td className="px-5 py-2.5 text-[#6B5B4D] max-w-md leading-relaxed">
                    {item.rationaleZh}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Single-word edge verbs mapping table */}
      <section className="overflow-x-auto rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9]">
        <div className="border-b border-[#EBE3D8] px-5 py-3.5">
          <h2 className="text-sm font-semibold text-[#2B2118]">
            Single-Word Edge Verbs & ChEMBL ACTION_TYPE Mapping
          </h2>
          <p className="mt-0.5 text-xs text-[#6B5B4D]">
            Each directed edge shows only one primary English verb; drug abbreviations are not repeated on arrows. Line color (green=stimulation/red=inhibition) and feedback (dashed line) are recorded independently.
          </p>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D]">
            <tr>
              <th className="px-5 py-3 font-medium">Display verb</th>
              <th className="px-4 py-3 font-medium">ChEMBL reference</th>
              <th className="px-5 py-3 font-medium">Condition / Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBE3D8]">
            {verbs.map(([verb, meta]) => (
              <tr key={verb} className="hover:bg-[#F9F5F0]/60">
                <td className="px-5 py-2.5 font-mono-tabular font-semibold text-[#2B2118]">
                  {verb}
                </td>
                <td className="px-4 py-2.5 text-[#6B5B4D]">{meta.chemblRef}</td>
                <td className="px-5 py-2.5 text-[#6B5B4D]">{meta.noteZh}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
