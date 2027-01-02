import { useState } from 'react';
import { Bookmark, ChevronDown, Plus, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { ORGAN_SYSTEMS } from '../data/constants';
import { VALIDATION_CASES } from '../data/cases';
import { DRUG_MAP } from '../data/drugs';
import {
  CalculationMode,
  ContextState,
  DisplaySettings,
  OrganSystem,
  WorkspaceTab,
} from '../types/pharma';
import { ExamplesModal } from './ExamplesModal';
import { PREDISPOSITION_SETTINGS } from '../data/predisposition';
import { PredispositionModal } from './PredispositionModal';

interface ControlStripProps {
  tabs: WorkspaceTab[];
  activeTab: WorkspaceTab;
  calculationMode: CalculationMode;
  onChangeCalculationMode: (mode: CalculationMode) => void;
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
  onResetAllContext?: () => void;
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
  calculationMode,
  onChangeCalculationMode,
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
  onResetAllContext,
  onChangeSystemFilter,
  onChangeEndpointFilter,
  onResetVisibility,
  onChangeSearch,
  onToggleSetting,
  onResetWorkspace,
}: ControlStripProps) {
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [predispositionOpen, setPredispositionOpen] = useState(false);

  const hasActiveFilter =
    activeTab.selectedSystemFilter !== 'all' ||
    activeTab.searchQuery.trim() !== '' ||
    (calculationMode === 'full' && !displaySettings.showFeedbackEdges);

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

  const configuredContextCount = PREDISPOSITION_SETTINGS.filter(
    (s) => activeTab.context[s.key] === s.onValue,
  ).length;

  const activePresetCase = VALIDATION_CASES.find(
    (c) => c.id === activeTab.presetCaseId,
  );

  const handleResetAllPredispositions = () => {
    if (onResetAllContext) {
      onResetAllContext();
    } else {
      PREDISPOSITION_SETTINGS.forEach((s) => onChangeContext(s.key, s.offValue));
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Section 1: Browser-style case-comparison tabs */}
      <div className="flex items-end justify-between gap-2 border-b border-[#D5C8B8] bg-[#EFE6DA] px-1 pt-1">
        <div className="relative min-w-0 flex-1">
          <div
            role="tablist"
            aria-label="Comparison cases"
            className="flex items-end gap-0.5 overflow-x-auto pr-4 pv-scroll"
          >
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab.id;
              return (
                <div
                  key={tab.id}
                  className={`-mb-px flex shrink-0 items-center gap-1 border px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'z-10 rounded-t-[10px] border-[#D5C8B8] border-b-[#F9F5F0] bg-[#F9F5F0] text-[#2B2118]'
                      : 'rounded-t-[8px] border-transparent bg-[#E4D8C8] text-[#6B5B4D] hover:bg-[#EADFD2] hover:text-[#2B2118]'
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
                      className="rounded-[4px] p-0.5 text-[#6B5B4D] hover:bg-[#FFFDF9] hover:text-[#2B2118]"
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
              className="mb-0.5 ml-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-[#6B5B4D] hover:bg-[#E4D8C8] hover:text-[#2B2118] transition-colors"
              title="New Tab"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sr-only">New Tab</span>
            </button>
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-gradient-to-l from-[#EFE6DA] to-transparent"
          />
        </div>

        <button
          type="button"
          onClick={onResetWorkspace}
          className="mb-1 inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-[#D5C8B8] bg-[#FFFDF9] px-2.5 py-1 text-xs font-medium text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118] transition-colors"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Section 2: Compact Workbench controls card */}
      <section
        aria-label="Workbench controls"
        className="rounded-[20px] border border-[#EBE3D8] bg-[#FFFDF9] shadow-2xs overflow-hidden"
      >
        {/* Row 1: Drugs on its own row, with Examples & Predisposition panel triggers */}
        <div className="flex flex-col gap-2.5 px-4 py-2.5 md:px-5 lg:flex-row lg:items-center lg:justify-between">
          {/* Drugs selection */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="shrink-0 text-xs font-semibold text-[#6B5B4D]">Drugs</span>
            {activeTab.drugIds.length === 0 ? (
              <span className="text-xs text-[#8C7B6D]">No drugs selected</span>
            ) : (
              activeTab.drugIds.map((id) => {
                const d = DRUG_MAP[id];
                if (!d) return null;
                return (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#E5B89B] bg-[#FDEEE4] px-2.5 py-0.5 text-xs font-medium text-[#2B2118]"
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
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#2B2118] px-3 py-1 text-xs font-medium text-[#FFFDF9] hover:bg-[#433529] transition-colors"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add drug</span>
            </button>
          </div>

          {/* Action triggers: Examples & Predisposition buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Examples button */}
            <button
              type="button"
              onClick={() => setExamplesOpen(true)}
              aria-label="Open example preset cases"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#EBE3D8] bg-[#F9F5F0] px-3 py-1 text-xs font-medium text-[#2B2118] hover:bg-[#FDEEE4] hover:border-[#D88C61] transition-colors"
            >
              <Bookmark className="h-3.5 w-3.5 text-[#B65E2E]" aria-hidden="true" />
              <span>Examples</span>
              {activePresetCase && (
                <span className="text-[10px] text-[#8A5311] font-normal truncate max-w-[120px]">
                  ({activePresetCase.title.split(' ')[0]})
                </span>
              )}
            </button>

            {/* Predisposition button */}
            <button
              type="button"
              onClick={() => setPredispositionOpen(true)}
              aria-label="Open predisposition and scenario settings"
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                configuredContextCount > 0
                  ? 'border-[#D88C61] bg-[#FDF3E3] text-[#8A5311] hover:bg-[#FDEEE4]'
                  : 'border-[#EBE3D8] bg-[#F9F5F0] text-[#2B2118] hover:bg-[#FDEEE4] hover:border-[#D88C61]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#B65E2E]" aria-hidden="true" />
              <span>Predisposition</span>
              {configuredContextCount > 0 ? (
                <span className="rounded-full bg-[#B65E2E] px-1.5 py-0.2 text-[10px] font-semibold text-[#FFFDF9]">
                  {configuredContextCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>

        {/* Row 2: Search, System & Endpoint filters, and display toggles */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-[#EBE3D8] bg-[#FAF6F0]/50 px-4 py-2 md:px-5">
          <div role="group" aria-label="Calculation mode" className="inline-flex rounded-full border border-[#D88C61] bg-[#FFFDF9] p-0.5 text-xs">
            <button type="button" aria-pressed={calculationMode === 'primary'}
              onClick={() => onChangeCalculationMode('primary')}
              title="Calculates only paths without feedback. This is not the net result that includes feedback."
              className={`rounded-full px-2.5 py-1 font-medium ${calculationMode === 'primary' ? 'bg-[#B65E2E] text-white' : 'text-[#6B5B4D] hover:bg-[#FDEEE4]'}`}>
              Main pathway (no feedback)
            </button>
            <button type="button" aria-pressed={calculationMode === 'full'}
              onClick={() => onChangeCalculationMode('full')}
              title="Calculates the feedback paths enabled in the model"
              className={`rounded-full px-2.5 py-1 font-medium ${calculationMode === 'full' ? 'bg-[#B65E2E] text-white' : 'text-[#6B5B4D] hover:bg-[#FDEEE4]'}`}>
              Complete result
            </button>
          </div>
          <div className="relative min-w-[160px] flex-1 max-w-[260px]">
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
              className="w-full rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1 pl-8 pr-3 text-xs text-[#2B2118] placeholder:text-[#6B5B4D] focus:bg-[#FFFDF9] focus:outline-none focus:border-[#D88C61]"
            />
          </div>

          <label className="flex items-center gap-1 text-xs text-[#6B5B4D]">
            <span className="shrink-0">System</span>
            <div className="relative">
              <select
                value={activeTab.selectedSystemFilter}
                onChange={(e) => onChangeSystemFilter(e.target.value as OrganSystem | 'all')}
                aria-label="Filter by organ system"
                className="appearance-none rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1 pl-2.5 pr-6 text-xs text-[#2B2118]"
              >
                <option value="all">All systems</option>
                {ORGAN_SYSTEMS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6B5B4D]"
                aria-hidden="true"
              />
            </div>
          </label>

          <label className="flex items-center gap-1 text-xs text-[#6B5B4D]">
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
                className="max-w-[180px] appearance-none rounded-full border border-[#EBE3D8] bg-[#FFFDF9] py-1 pl-2.5 pr-6 text-xs text-[#2B2118]"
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
                className="pointer-events-none absolute right-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#6B5B4D]"
                aria-hidden="true"
              />
            </div>
          </label>

          <div className="flex items-center gap-3 ml-auto text-xs text-[#6B5B4D]">
            <label className={`inline-flex items-center gap-1.5 whitespace-nowrap ${calculationMode === 'primary' ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
              title={calculationMode === 'primary' ? 'Main pathway mode does not calculate feedback. Switch to Complete result to show feedback lines.' : 'Shows or hides feedback lines only. This does not change the complete-result calculation.'}>
              <input
                type="checkbox"
                checked={calculationMode === 'full' && displaySettings.showFeedbackEdges}
                disabled={calculationMode === 'primary'}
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E59A3C]/40 bg-[#FDF3E3] px-4 py-1.5 text-xs text-[#8A5311] md:px-5">
            <div>
              篩選啟用中：
              {activeTab.selectedSystemFilter !== 'all' && ` System = ${activeTab.selectedSystemFilter} ·`}
              {activeTab.searchQuery.trim() !== '' && ` Search = "${activeTab.searchQuery}" ·`}
              {calculationMode === 'full' && !displaySettings.showFeedbackEdges && ' Feedback edges hidden ·'}
              A hidden pathway does not mean there is no risk or causal relationship.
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

      {/* Examples Selection Panel */}
      <ExamplesModal
        open={examplesOpen}
        activePresetId={activeTab.presetCaseId}
        onSelectPreset={onLoadPreset}
        onClose={() => setExamplesOpen(false)}
      />

      {/* Predisposition Switches Panel */}
      <PredispositionModal
        open={predispositionOpen}
        context={activeTab.context}
        onChangeContext={onChangeContext}
        onResetAll={handleResetAllPredispositions}
        onClose={() => setPredispositionOpen(false)}
      />
    </div>
  );
}
