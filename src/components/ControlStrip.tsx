import { ChevronDown, Plus, RotateCcw, Search, X } from 'lucide-react';
import { CONTEXT_CATEGORIES, ORGAN_SYSTEMS } from '../data/constants';
import { VALIDATION_CASES } from '../data/cases';
import { DRUG_MAP } from '../data/drugs';
import {
  ContextState,
  DisplaySettings,
  OrganSystem,
  WorkspaceTab,
} from '../types/pharma';

interface ControlStripProps {
  tabs: WorkspaceTab[];
  activeTab: WorkspaceTab;
  displaySettings: DisplaySettings;
  endpointOptions: Array<{ id: string; name: string }>;
  isolatedBranchIds: string[];
  hiddenNodeIds: string[];
  onSelectTab: (tabId: string) => void;
  onAddTab: () => void;
  onCloseTab: (tabId: string) => void;
  onLoadPreset: (caseId: string) => void;
  onOpenDrugPicker: () => void;
  onRemoveDrug: (drugId: string) => void;
  onChangeContext: (key: keyof ContextState, value: string) => void;
  onChangeSystemFilter: (val: OrganSystem | 'all') => void;
  onChangeEndpointFilter: (val: string | 'all') => void;
  onResetVisibility: () => void;
  onChangeSearch: (q: string) => void;
  onToggleSetting: (key: keyof DisplaySettings) => void;
  onResetWorkspace: () => void;
}

export function ControlStrip({
  tabs,
  activeTab,
  displaySettings,
  endpointOptions,
  isolatedBranchIds,
  hiddenNodeIds,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onLoadPreset,
  onOpenDrugPicker,
  onRemoveDrug,
  onChangeContext,
  onChangeSystemFilter,
  onChangeEndpointFilter,
  onResetVisibility,
  onChangeSearch,
  onToggleSetting,
  onResetWorkspace,
}: ControlStripProps) {
  const hasActiveFilter =
    activeTab.selectedSystemFilter !== 'all' ||
    activeTab.searchQuery.trim() !== '' ||
    !displaySettings.showFeedbackEdges;

  const singleIsolatedEndpointId =
    hiddenNodeIds.length === 0 &&
    isolatedBranchIds.length === 1 &&
    endpointOptions.some((ep) => ep.id === isolatedBranchIds[0])
      ? isolatedBranchIds[0]
      : null;
  const endpointSelectValue =
    isolatedBranchIds.length === 0 && hiddenNodeIds.length === 0
      ? 'all'
      : singleIsolatedEndpointId ?? '__custom__';

  return (
    <div className="flex flex-col gap-4">
      {/* Section 2: Case-comparison tabs (min height 40px) */}
      <div className="flex min-h-[40px] flex-wrap items-center justify-between gap-2">
        <div className="relative min-w-0 flex-1">
          <div
            role="tablist"
            aria-label="Comparison cases"
            className="flex items-center gap-2 overflow-x-auto py-0.5 pr-4 pv-scroll"
          >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTab.id;
            return (
              <div
                key={tab.id}
                className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-[#D88C61] bg-[#F2A679]/30 text-[#2B2118]'
                    : 'border-[#EBE3D8] bg-[#FFFDF9] text-[#6B5B4D] hover:bg-[#FDEEE4]/60 hover:text-[#2B2118]'
                }`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => onSelectTab(tab.id)}
                  className="max-w-[190px] truncate whitespace-nowrap"
                >
                  {tab.label}
                </button>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onCloseTab(tab.id)}
                    aria-label={`Close tab ${tab.label}`}
                    className="rounded-full p-0.5 text-[#6B5B4D] hover:bg-[#FFFDF9] hover:text-[#2B2118]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            );
          })}
          <button
            type="button"
            onClick={onAddTab}
            aria-label="Add comparison tab"
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-[#D5C8B8] bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#6B5B4D] hover:border-[#D88C61] hover:text-[#2B2118] transition-colors"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Tab</span>
          </button>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#F9F5F0] to-transparent"
          />
        </div>

        <button
          type="button"
          onClick={onResetWorkspace}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#EBE3D8] bg-[#FFFDF9] px-3.5 py-1.5 text-xs font-medium text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Section 3: Drug search / selection and scenario controls card (min height 144px) */}
      <section
        aria-label="Workbench controls"
        className="min-h-[144px] rounded-[24px] border border-[#EBE3D8] bg-[#FFFDF9] overflow-hidden"
      >
        {/* Row A: Selected Drugs + Example presets */}
        <div className="flex flex-col gap-3 px-4 py-3.5 md:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="shrink-0 text-xs font-semibold text-[#6B5B4D]">Drugs</span>
            {activeTab.drugIds.length === 0 ? (
              <span className="text-xs text-[#6B5B4D]">尚未選擇藥物</span>
            ) : (
              activeTab.drugIds.map((id) => {
                const d = DRUG_MAP[id];
                if (!d) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B89B] bg-[#FDEEE4] px-3 py-1 text-xs font-medium text-[#2B2118]"
                  >
                    <span>{d.name}</span>
                    <button
                      type="button"
                      onClick={() => onRemoveDrug(id)}
                      aria-label={`Remove ${d.name}`}
                      className="rounded-full p-0.5 text-[#6B5B4D] hover:bg-[#FFFDF9] hover:text-[#B91C1C]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })
            )}
            <button
              type="button"
              onClick={onOpenDrugPicker}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#2B2118] px-3.5 py-1 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add drug</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 shrink-0 text-xs font-medium text-[#6B5B4D]">Examples</span>
            {VALIDATION_CASES.map((c) => {
              const isPreset = activeTab.presetCaseId === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onLoadPreset(c.id)}
                  className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-xs transition-colors ${
                    isPreset
                      ? 'border-[#D88C61] bg-[#F2A679]/30 font-medium text-[#2B2118]'
                      : 'border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118]'
                  }`}
                >
                  {c.title}
                </button>
              );
            })}
          </div>
        </div>

        {/* Row B: Scenario contexts (always visible on mobile, categorical only) */}
        <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 border-t border-[#EBE3D8] bg-[#FAF6F0]/70 px-4 py-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 md:px-6">
          {CONTEXT_CATEGORIES.map((cat) => (
            <label key={cat.key} className="flex flex-col gap-1 text-xs">
              <span className="flex flex-wrap items-baseline justify-between gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-[#6B5B4D]">
                <span>{cat.label}</span>
                <span className="shrink-0 text-[10px] font-normal text-[#6B5B4D]">
                  {cat.labelZh}
                </span>
              </span>
              <div className="relative">
                <select
                  value={activeTab.context[cat.key]}
                  onChange={(e) => onChangeContext(cat.key, e.target.value)}
                  aria-label={cat.label}
                  className="w-full appearance-none rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1.5 pl-3.5 pr-8 text-xs font-medium text-[#2B2118] hover:border-[#D88C61] transition-colors"
                >
                  {cat.options.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.labelZh})
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B5B4D]"
                  aria-hidden="true"
                />
              </div>
            </label>
          ))}
        </div>

        {/* Row C: Graph search, filters & display toggles */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#EBE3D8] px-4 py-2.5 md:px-6">
          <div className="relative min-w-[180px] flex-1 max-w-[280px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B5B4D]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={activeTab.searchQuery}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Search node in graph..."
              aria-label="Search node in graph"
              className="w-full rounded-full border border-[#EBE3D8] bg-[#F9F5F0] py-1.5 pl-8 pr-3 text-xs text-[#2B2118] placeholder:text-[#6B5B4D] focus:bg-[#FFFDF9]"
            />
          </div>

          <label className="flex items-center gap-1.5 text-xs text-[#6B5B4D]">
            <span className="shrink-0">System</span>
            <div className="relative">
              <select
                value={activeTab.selectedSystemFilter}
                onChange={(e) => onChangeSystemFilter(e.target.value as OrganSystem | 'all')}
                aria-label="Filter by organ system"
                className="appearance-none rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1 pl-3 pr-7 text-xs text-[#2B2118]"
              >
                <option value="all">All systems</option>
                {ORGAN_SYSTEMS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6B5B4D]"
                aria-hidden="true"
              />
            </div>
          </label>

          <label className="flex items-center gap-1.5 text-xs text-[#6B5B4D]">
            <span className="shrink-0">Endpoint</span>
            <div className="relative">
              <select
                value={endpointSelectValue}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    onChangeEndpointFilter(e.target.value);
                  }
                }}
                aria-label="Filter by endpoint path"
                className="max-w-[200px] appearance-none rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1 pl-3 pr-7 text-xs text-[#2B2118]"
              >
                <option value="all">All active endpoints</option>
                {endpointSelectValue === '__custom__' && (
                  <option value="__custom__">
                    Partial view (custom)
                  </option>
                )}
                {endpointOptions.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6B5B4D]"
                aria-hidden="true"
              />
            </div>
          </label>

          <div className="flex items-center gap-3 ml-auto text-xs text-[#6B5B4D]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
              <input
                type="checkbox"
                checked={displaySettings.showFeedbackEdges}
                onChange={() => onToggleSetting('showFeedbackEdges')}
                className="rounded border-[#D5C8B8] accent-[#B65E2E]"
              />
              <span>Feedback</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap">
              <input
                type="checkbox"
                checked={displaySettings.showEdgeLabels}
                onChange={() => onToggleSetting('showEdgeLabels')}
                className="rounded border-[#D5C8B8] accent-[#B65E2E]"
              />
              <span>Verbs</span>
            </label>
          </div>
        </div>

        {/* Active filter notice */}
        {hasActiveFilter && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E59A3C]/40 bg-[#FDF3E3] px-4 py-2 text-xs text-[#8A5311] md:px-6">
            <div>
              篩選啟用中：
              {activeTab.selectedSystemFilter !== 'all' && ` System = ${activeTab.selectedSystemFilter} ·`}
              {activeTab.searchQuery.trim() !== '' && ` Search = "${activeTab.searchQuery}" ·`}
              {!displaySettings.showFeedbackEdges && ' Feedback edges hidden ·'}
              被隱藏的路徑不代表不存在風險或因果關係。
            </div>
            <button
              type="button"
              onClick={() => {
                onChangeSystemFilter('all');
                onResetVisibility();
                onChangeSearch('');
                if (!displaySettings.showFeedbackEdges) onToggleSetting('showFeedbackEdges');
              }}
              className="shrink-0 whitespace-nowrap font-medium underline hover:text-[#6B3F09]"
            >
              Show all pathways
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
