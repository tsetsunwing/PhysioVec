/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { CASE_MAP, VALIDATION_CASES } from './data/cases';
import { normalizePredispositionContext } from './data/predisposition';
import { DRUG_MAP } from './data/drugs';
import { runQualitativeInference, resolveNodeDefinition } from './engine/inference';
import { computeVisibleSubgraph, NodeVisibilityReason } from './engine/focus';
import { buildOrthogonalLayout } from './engine/layout';
import {
  CalculationMode,
  ContextState,
  DisplaySettings,
  OrganSystem,
  WorkspaceTab,
} from './types/pharma';
import { ActivePage, TopBar } from './components/TopBar';
import { ControlStrip } from './components/ControlStrip';
import { CausalGraphCanvas } from './components/CausalGraphCanvas';
import { ResultsPanel } from './components/ResultsPanel';
import { InspectorPopover, SelectionTarget } from './components/InspectorPopover';
import { DrugPickerModal } from './components/DrugPickerModal';
import { ExportModal } from './components/ExportModal';
import { DdiPanel } from './components/DdiPanel';
import { DdiDetailPopover } from './components/DdiDetailPopover';
import { buildDdiDetailView, projectCompactMainGraph } from './engine/compactGraph';
import { CatalogView } from './components/CatalogView';
import { VerificationView } from './components/VerificationView';
import { SourcesView } from './components/SourcesView';

const STORAGE_KEY = 'physiovec-workspace-v1';

interface PersistedWorkspace {
  tabs: WorkspaceTab[];
  activeTabId: string;
  displaySettings: DisplaySettings;
}

function buildDefaultTabs(): WorkspaceTab[] {
  const tw = CASE_MAP['case-triple-whammy'];
  const aml = CASE_MAP['case-amlodipine'];
  const pro = CASE_MAP['case-propranolol-asthma'];

  return [
    {
      id: 'tab-triple-whammy',
      label: tw.title,
      drugIds: [...tw.drugIds],
      context: normalizePredispositionContext(tw.context),
      presetCaseId: tw.id,
      selectedEndpointId: 'all',
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedSystemFilter: 'all',
      searchQuery: '',
      showSecondaryEndpoints: true,
    },
    {
      id: 'tab-amlodipine',
      label: aml.title,
      drugIds: [...aml.drugIds],
      context: normalizePredispositionContext(aml.context),
      presetCaseId: aml.id,
      selectedEndpointId: 'all',
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedSystemFilter: 'all',
      searchQuery: '',
      showSecondaryEndpoints: true,
    },
    {
      id: 'tab-propranolol-asthma',
      label: pro.title,
      drugIds: [...pro.drugIds],
      context: normalizePredispositionContext(pro.context),
      presetCaseId: pro.id,
      selectedEndpointId: 'all',
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedSystemFilter: 'all',
      searchQuery: '',
      showSecondaryEndpoints: true,
    },
  ];
}

const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  showEdgeLabels: true,
  showFeedbackEdges: true,
  highlightUnverified: true,
  compactResults: false,
};

function loadInitialWorkspace(): PersistedWorkspace {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const tabs = buildDefaultTabs();
      return {
        tabs,
        activeTabId: tabs[0].id,
        displaySettings: DEFAULT_DISPLAY_SETTINGS,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    if (
      Array.isArray(parsed.tabs) &&
      parsed.tabs.length > 0 &&
      typeof parsed.activeTabId === 'string'
    ) {
      const validActive = parsed.tabs.some((t) => t.id === parsed.activeTabId)
        ? parsed.activeTabId
        : parsed.tabs[0].id;
      const migratedTabs: WorkspaceTab[] = parsed.tabs.map((t) => ({
        ...t,
        context: normalizePredispositionContext(t.context ?? {}),
        hiddenNodeIds: Array.isArray(t.hiddenNodeIds) ? t.hiddenNodeIds : [],
        isolatedBranchIds: Array.isArray(t.isolatedBranchIds)
          ? t.isolatedBranchIds
          : Array.isArray(t.focusedNodeIds)
            ? t.focusedNodeIds
            : t.selectedEndpointId && t.selectedEndpointId !== 'all'
              ? [t.selectedEndpointId]
              : [],
      }));
      return {
        tabs: migratedTabs,
        activeTabId: validActive,
        displaySettings: {
          ...DEFAULT_DISPLAY_SETTINGS,
          ...(parsed.displaySettings ?? {}),
        },
      };
    }
  } catch {
    // Graceful fallback when localStorage is unavailable or malformed
  }
  const tabs = buildDefaultTabs();
  return {
    tabs,
    activeTabId: tabs[0].id,
    displaySettings: DEFAULT_DISPLAY_SETTINGS,
  };
}

function summarizeTabLabel(drugIds: string[], fallback?: string): string {
  if (fallback) return fallback;
  if (drugIds.length === 0) return 'Empty Tab';
  return drugIds
    .map((id) => DRUG_MAP[id]?.abbreviation ?? id.toUpperCase())
    .join(' + ');
}

export default function App() {
  const [initial] = useState<PersistedWorkspace>(() => loadInitialWorkspace());
  const [tabs, setTabs] = useState<WorkspaceTab[]>(initial.tabs);
  const [activeTabId, setActiveTabId] = useState<string>(initial.activeTabId);
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(
    initial.displaySettings,
  );
  const [activePage, setActivePage] = useState<ActivePage>('workbench');
  const [calculationMode, setCalculationMode] = useState<CalculationMode>('primary');
  const [includeMetabolismInteractions, setIncludeMetabolismInteractions] = useState(true);
  const [selection, setSelection] = useState<SelectionTarget>(null);
  const [drugPickerOpen, setDrugPickerOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [ddiDetailFindingId, setDdiDetailFindingId] = useState<string | null>(null);
  const [sideWindow, setSideWindow] = useState<'results' | 'ddi' | null>('results');

  const svgRef = useRef<SVGSVGElement | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId],
  );

  // Persist workspace to localStorage (no login, no cloud sync)
  useEffect(() => {
    try {
      const payload: PersistedWorkspace = {
        tabs,
        activeTabId: activeTab.id,
        displaySettings,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private browsing errors gracefully
    }
  }, [tabs, activeTab.id, displaySettings]);

  const activeCaseMeta = activeTab.presetCaseId
    ? CASE_MAP[activeTab.presetCaseId]
    : undefined;

  // 1. Always run pure, UNFILTERED qualitative inference for the current drugs & scenario.
  //    Hiding or isolating ONLY changes display — never calculation, sources, or warnings!
  const fullInference = useMemo(
    () =>
      runQualitativeInference({
        drugIds: activeTab.drugIds,
        context: activeTab.context,
        calculationMode,
        requiredNodeIds: activeCaseMeta?.requiredNodeIds ?? [],
        endpointFilter: 'all',
        systemFilter: activeTab.selectedSystemFilter,
        showFeedbackEdges: true,
        includeMetabolismInteractions,
      }),
    [
      activeTab.drugIds,
      activeTab.context,
      calculationMode,
      activeTab.selectedSystemFilter,
      activeCaseMeta?.requiredNodeIds,
      includeMetabolismInteractions,
    ],
  );

  // 2. Endpoint dropdown options derived from the unfiltered active run
  const endpointOptions = useMemo(() => {
    return fullInference.activeNodeIds
      .map((id) => resolveNodeDefinition(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n && n.kind === 'endpoint'))
      .map((n) => ({ id: n.id, name: n.name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [fullInference]);

  // 3. Pure pathway visibility projection (rightward-only manual hide + clean branch isolation)
  const visibilityResult = useMemo(
    () =>
      computeVisibleSubgraph({
        fullInference,
        hiddenNodeIds: activeTab.hiddenNodeIds ?? [],
        isolatedBranchIds: activeTab.isolatedBranchIds ?? [],
        showFeedbackEdges: displaySettings.showFeedbackEdges,
      }),
    [
      fullInference,
      activeTab.hiddenNodeIds,
      activeTab.isolatedBranchIds,
      displaySettings.showFeedbackEdges,
    ],
  );

  const drugText = activeTab.drugIds.map((id) => DRUG_MAP[id]?.name ?? id).join(' + ');

  const extraBadgeNodeIds = useMemo(() => {
    const ids = new Set<string>();
    Object.entries(fullInference.nodeResults).forEach(([id, res]) => {
      const def = resolveNodeDefinition(id);
      if (def && def.reviewStatus === 'verified' && res.hasUnverifiedInputDependency) {
        ids.add(id);
      }
    });
    return ids;
  }, [fullInference.nodeResults]);

  // 4. Compact main-graph projection. Hide metabolism process/exposure clutter from display only.
  const completeCompact = useMemo(
    () =>
      projectCompactMainGraph({
        inference: fullInference,
        visibleNodeIds: fullInference.activeNodeIds,
        visibleEdgeIds: fullInference.activeEdgeIds,
        drugIds: activeTab.drugIds,
      }),
    [fullInference, activeTab.drugIds],
  );

  const displayCompact = useMemo(
    () =>
      projectCompactMainGraph({
        inference: fullInference,
        visibleNodeIds: visibilityResult.visibleNodeIds,
        visibleEdgeIds: visibilityResult.visibleEdgeIds,
        drugIds: activeTab.drugIds,
      }),
    [fullInference, visibilityResult.visibleNodeIds, visibilityResult.visibleEdgeIds, activeTab.drugIds],
  );

  // 5. Complete compact layout (for unfiltered view & separate Complete Graph export)
  const completeLayout = useMemo(() => {
    const nodes = completeCompact.visibleNodeIds
      .map((id) => resolveNodeDefinition(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));

    return buildOrthogonalLayout({
      nodes,
      edges: completeCompact.visibleEdges,
      title: drugText || activeTab.label,
      primaryEndpointId: activeCaseMeta?.primaryEndpointId,
      extraBadgeNodeIds,
      extraLineCounts: completeCompact.extraLineCounts,
      displayLayerByNodeId: completeCompact.displayLayerByNodeId,
      deckPairs: completeCompact.deckPairs,
      leftwardEdgeIds: completeCompact.leftwardEdgeIds,
      displayGroups: completeCompact.displayGroups,
    });
  }, [completeCompact, drugText, activeTab.label, activeCaseMeta?.primaryEndpointId, extraBadgeNodeIds]);

  // 6. Displayed 5-column layout
  const displayLayout = useMemo(() => {
    if (!visibilityResult.isFiltered && displaySettings.showFeedbackEdges) {
      return completeLayout;
    }
    const nodes = displayCompact.visibleNodeIds
      .map((id) => resolveNodeDefinition(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));

    return buildOrthogonalLayout({
      nodes,
      edges: displayCompact.visibleEdges,
      title: drugText || activeTab.label,
      primaryEndpointId: activeCaseMeta?.primaryEndpointId,
      extraBadgeNodeIds,
      extraLineCounts: displayCompact.extraLineCounts,
      displayLayerByNodeId: displayCompact.displayLayerByNodeId,
      deckPairs: displayCompact.deckPairs,
      leftwardEdgeIds: displayCompact.leftwardEdgeIds,
      displayGroups: displayCompact.displayGroups,
    });
  }, [
    visibilityResult,
    displaySettings.showFeedbackEdges,
    completeLayout,
    displayCompact,
    drugText,
    activeTab.label,
    activeCaseMeta?.primaryEndpointId,
    extraBadgeNodeIds,
  ]);

  const ddiDetail = useMemo(() => {
    if (!ddiDetailFindingId || !fullInference.metabolism) return null;
    const finding = fullInference.metabolism.findings.find((item) => item.id === ddiDetailFindingId);
    if (!finding) return null;
    return buildDdiDetailView(finding, { inference: fullInference });
  }, [ddiDetailFindingId, fullInference]);

  const updateActiveTab = (updater: (tab: WorkspaceTab) => WorkspaceTab) => {
    setTabs((prev) => prev.map((t) => (t.id === activeTab.id ? updater(t) : t)));
  };

  const handleToggleDrug = (drugId: string) => {
    setSelection(null);
    updateActiveTab((tab) => {
      const exists = tab.drugIds.includes(drugId);
      const nextDrugs = exists
        ? tab.drugIds.filter((id) => id !== drugId)
        : [...tab.drugIds, drugId];
      return {
        ...tab,
        drugIds: nextDrugs,
        presetCaseId: undefined,
        selectedEndpointId: 'all',
        hiddenNodeIds: [],
        isolatedBranchIds: [],
        label: summarizeTabLabel(nextDrugs),
      };
    });
  };

  const handleRemoveDrug = (drugId: string) => {
    setSelection(null);
    updateActiveTab((tab) => {
      const nextDrugs = tab.drugIds.filter((id) => id !== drugId);
      return {
        ...tab,
        drugIds: nextDrugs,
        presetCaseId: undefined,
        selectedEndpointId: 'all',
        hiddenNodeIds: [],
        isolatedBranchIds: [],
        label: summarizeTabLabel(nextDrugs),
      };
    });
  };

  const handleHideNode = (nodeId: string) => {
    updateActiveTab((tab) => {
      const currentHidden = tab.hiddenNodeIds ?? [];
      if (currentHidden.includes(nodeId)) return tab;
      return {
        ...tab,
        hiddenNodeIds: [...currentHidden, nodeId],
      };
    });
  };

  const handleToggleNodeVisibility = (nodeId: string, currentStatus: NodeVisibilityReason) => {
    updateActiveTab((tab) => {
      const currentHidden = tab.hiddenNodeIds ?? [];
      const currentIsolated = tab.isolatedBranchIds ?? [];

      if (currentStatus === 'visible') {
        return {
          ...tab,
          hiddenNodeIds: currentHidden.includes(nodeId)
            ? currentHidden
            : [...currentHidden, nodeId],
        };
      }

      if (currentStatus === 'manual-hidden') {
        return {
          ...tab,
          hiddenNodeIds: currentHidden.filter((id) => id !== nodeId),
        };
      }

      if (currentStatus === 'upstream-hidden') {
        const blockers = new Set(visibilityResult.hiddenBlockersMap[nodeId] ?? []);
        blockers.add(nodeId);
        return {
          ...tab,
          hiddenNodeIds: currentHidden.filter((id) => !blockers.has(id)),
        };
      }

      // currentStatus === 'outside-branch': include this branch in isolated view & ensure not hidden
      return {
        ...tab,
        hiddenNodeIds: currentHidden.filter((id) => id !== nodeId),
        isolatedBranchIds: currentIsolated.includes(nodeId)
          ? currentIsolated
          : [...currentIsolated, nodeId],
      };
    });
  };

  const handleToggleIsolateBranch = (nodeId: string) => {
    updateActiveTab((tab) => {
      const currentIsolated = tab.isolatedBranchIds ?? [];
      const currentHidden = tab.hiddenNodeIds ?? [];
      const exists = currentIsolated.includes(nodeId);
      const nextIsolated = exists
        ? currentIsolated.filter((id) => id !== nodeId)
        : [...currentIsolated, nodeId];
      return {
        ...tab,
        isolatedBranchIds: nextIsolated,
        // Unhide the isolated target if it had been manually hidden previously
        hiddenNodeIds: exists ? currentHidden : currentHidden.filter((id) => id !== nodeId),
        selectedEndpointId: nextIsolated.length === 1 ? nextIsolated[0] : 'all',
      };
    });
  };

  const handleResetVisibility = () => {
    updateActiveTab((tab) => ({
      ...tab,
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedEndpointId: 'all',
    }));
  };

  const handleChangeContext = (key: keyof ContextState, value: string) => {
    updateActiveTab((tab) => ({
      ...tab,
      context: {
        ...tab.context,
        [key]: value,
      },
    }));
  };

  const handleLoadPreset = (caseId: string, useCompareContext = false) => {
    const preset = CASE_MAP[caseId];
    if (!preset) return;
    setSelection(null);
    setActivePage('workbench');
    const chosenContext =
      useCompareContext && preset.compareContext ? preset.compareContext : preset.context;
    const suffix = useCompareContext ? ' (Control)' : '';

    updateActiveTab((tab) => ({
      ...tab,
      label: `${preset.title}${suffix}`,
      drugIds: [...preset.drugIds],
      context: normalizePredispositionContext(chosenContext),
      presetCaseId: preset.id,
      selectedEndpointId: 'all',
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedSystemFilter: 'all',
      searchQuery: '',
    }));
  };

  const handleAddTab = () => {
    const id = `tab-${Date.now()}`;
    const newTab: WorkspaceTab = {
      id,
      label: `Comparison ${tabs.length + 1}`,
      drugIds: ['lisinopril'],
      context: normalizePredispositionContext({}),
      selectedEndpointId: 'all',
      hiddenNodeIds: [],
      isolatedBranchIds: [],
      selectedSystemFilter: 'all',
      searchQuery: '',
      showSecondaryEndpoints: true,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(id);
    setSelection(null);
  };

  const handleCloseTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((t) => t.id === tabId);
    const nextTabs = tabs.filter((t) => t.id !== tabId);
    setTabs(nextTabs);
    if (activeTab.id === tabId) {
      setActiveTabId(nextTabs[Math.max(0, idx - 1)].id);
      setSelection(null);
    }
  };

  const handleResetWorkspace = () => {
    const fresh = buildDefaultTabs();
    setTabs(fresh);
    setActiveTabId(fresh[0].id);
    setDisplaySettings(DEFAULT_DISPLAY_SETTINGS);
    setSelection(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const handleToggleSetting = (key: keyof DisplaySettings) => {
    setDisplaySettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleFocusNodeFromCatalog = (nodeId: string) => {
    const matchCase = VALIDATION_CASES.find((vc) => {
      const r = runQualitativeInference({
        drugIds: vc.drugIds,
        context: vc.context,
      });
      return r.activeNodeIds.includes(nodeId);
    });
    if (matchCase) {
      handleLoadPreset(matchCase.id);
    } else {
      setActivePage('workbench');
    }
    setSelection({ type: 'node', id: nodeId });
  };

  const drugTitle =
    activeTab.drugIds.length > 0
      ? activeTab.drugIds.map((id) => DRUG_MAP[id]?.name ?? id).join(' + ')
      : activeTab.label;
  const graphTitle = drugTitle;

  const baseContextSubtitle = [
    `volume: ${activeTab.context.volume}`,
    `asthma: ${activeTab.context.asthma}`,
    `baroreflex: ${activeTab.context.baroreflex}`,
    activeTab.context.nsaidSensitivity !== 'unknown'
      ? `nsaidSensitivity: ${activeTab.context.nsaidSensitivity}`
      : null,
    activeTab.context.renalBaseline !== 'unknown'
      ? `renalBaseline: ${activeTab.context.renalBaseline}`
      : null,
    activeTab.context.diabetes !== 'unknown'
      ? `diabetes: ${activeTab.context.diabetes}`
      : null,
    activeTab.context.copd !== 'unknown'
      ? `copd: ${activeTab.context.copd}`
      : null,
    'PhysioVec v0.1 qualitative',
  ]
    .filter(Boolean)
    .join(' · ');

  const isolatedLabels = visibilityResult.validIsolatedIds.map(
    (id) => resolveNodeDefinition(id)?.name ?? id,
  );
  const graphSubtitle = visibilityResult.isFiltered
    ? `${
        isolatedLabels.length > 0 ? `Isolated: ${isolatedLabels.join(' + ')} · ` : ''
      }${visibilityResult.hiddenNodeCount} active node(s) hidden (partial view) · ${baseContextSubtitle}`
    : baseContextSubtitle;

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#F9F5F0] text-[#2B2118] ${
        activePage === 'workbench' ? 'xl:h-screen xl:overflow-hidden' : ''
      }`}
    >
      <div
        className={`flex w-full flex-1 min-h-0 flex-col gap-2.5 px-2 py-2.5 md:px-3 md:py-3 ${
          activePage === 'workbench' ? 'xl:overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        <TopBar
          activePage={activePage}
          onNavigate={(page) => {
            setActivePage(page);
            setSelection(null);
          }}
          onOpenExport={() => setExportOpen(true)}
        />

        {activePage === 'workbench' && (
          <>
            <ControlStrip
              tabs={tabs}
              activeTab={activeTab}
              calculationMode={calculationMode}
              onChangeCalculationMode={(mode) => {
                setCalculationMode(mode);
                setSelection(null);
              }}
              displaySettings={displaySettings}
              endpointOptions={endpointOptions}
              isolatedBranchIds={visibilityResult.validIsolatedIds}
              hiddenNodeIds={visibilityResult.validHiddenIds}
              onSelectTab={(id) => {
                setActiveTabId(id);
                setSelection(null);
              }}
              onAddTab={handleAddTab}
              onCloseTab={handleCloseTab}
              onLoadPreset={(caseId) => handleLoadPreset(caseId, false)}
              onOpenDrugPicker={() => setDrugPickerOpen(true)}
              onRemoveDrug={handleRemoveDrug}
              onChangeContext={handleChangeContext}
              onResetAllContext={() =>
                updateActiveTab((tab) => ({
                  ...tab,
                  context: normalizePredispositionContext({}),
                }))
              }
              onChangeSystemFilter={(val: OrganSystem | 'all') =>
                updateActiveTab((tab) => ({ ...tab, selectedSystemFilter: val }))
              }
              onChangeEndpointFilter={(val) =>
                updateActiveTab((tab) => ({
                  ...tab,
                  selectedEndpointId: val,
                  hiddenNodeIds: [],
                  isolatedBranchIds: val === 'all' ? [] : [val],
                }))
              }
              onResetVisibility={handleResetVisibility}
              onChangeSearch={(q) =>
                updateActiveTab((tab) => ({ ...tab, searchQuery: q }))
              }
              onToggleSetting={handleToggleSetting}
              onResetWorkspace={handleResetWorkspace}
            />

            <main className="flex flex-1 min-h-0 flex-col gap-3 xl:flex-row xl:items-stretch overflow-hidden">
              <CausalGraphCanvas
                title={graphTitle}
                subtitle={graphSubtitle}
                layout={displayLayout}
                inference={fullInference}
                displaySettings={displaySettings}
                searchQuery={activeTab.searchQuery}
                isolatedBranchIds={visibilityResult.validIsolatedIds}
                isPartialView={visibilityResult.isFiltered}
                hiddenNodeCount={visibilityResult.hiddenNodeCount}
                selection={selection}
                svgRef={svgRef}
                onSelect={setSelection}
                onHideNode={handleHideNode}
                onToggleIsolateBranch={handleToggleIsolateBranch}
                onResetVisibility={handleResetVisibility}
                onOpenDrugPicker={() => setDrugPickerOpen(true)}
                hasDrugs={activeTab.drugIds.length > 0}
                compactCards={
                  !visibilityResult.isFiltered && displaySettings.showFeedbackEdges
                    ? completeCompact.compactCards
                    : displayCompact.compactCards
                }
                nodeNotes={
                  !visibilityResult.isFiltered && displaySettings.showFeedbackEdges
                    ? completeCompact.nodeNotes
                    : displayCompact.nodeNotes
                }
                nodeColors={
                  !visibilityResult.isFiltered && displaySettings.showFeedbackEdges
                    ? completeCompact.nodeColors
                    : displayCompact.nodeColors
                }
              />

              <div className="flex min-h-0 w-full shrink-0 flex-col xl:h-full xl:w-auto xl:flex-row">
                {sideWindow && (
                  <div
                    id={sideWindow === 'results' ? 'workbench-results-window' : 'workbench-ddi-window'}
                    role="tabpanel"
                    aria-labelledby={sideWindow === 'results' ? 'workbench-results-tab' : 'workbench-ddi-tab'}
                    className="flex min-h-[520px] w-full min-w-0 flex-1 flex-col xl:h-full xl:w-[392px] xl:flex-none"
                  >
                    {sideWindow === 'results' ? (
                      <ResultsPanel
                        inference={fullInference}
                        primaryEndpointId={activeCaseMeta?.primaryEndpointId}
                        visibilityResult={visibilityResult}
                        selection={selection}
                        onSelectNode={(nodeId) => setSelection({ type: 'node', id: nodeId })}
                        onToggleNodeVisibility={handleToggleNodeVisibility}
                        onToggleIsolateBranch={handleToggleIsolateBranch}
                        onResetVisibility={handleResetVisibility}
                        graphVisibleNodeIds={
                          !visibilityResult.isFiltered && displaySettings.showFeedbackEdges
                            ? completeCompact.visibleNodeIds
                            : displayCompact.visibleNodeIds
                        }
                        hiddenCompactNodeIds={
                          !visibilityResult.isFiltered && displaySettings.showFeedbackEdges
                            ? [
                                ...completeCompact.hiddenNodeIds,
                                ...completeCompact.deckPairs.map((pair) => pair.lowerId),
                              ]
                            : [
                                ...displayCompact.hiddenNodeIds,
                                ...displayCompact.deckPairs.map((pair) => pair.lowerId),
                              ]
                        }
                      />
                    ) : (
                      <DdiPanel
                        inference={fullInference}
                        includeMetabolismInteractions={includeMetabolismInteractions}
                        onToggleInteractions={() => setIncludeMetabolismInteractions((value) => !value)}
                        onOpenFinding={(findingId) => {
                          setSelection(null);
                          setDdiDetailFindingId(findingId);
                        }}
                      />
                    )}
                  </div>
                )}
                <div
                  role="tablist"
                  aria-label="Workbench panels"
                  aria-orientation="vertical"
                  className="flex shrink-0 flex-row justify-end gap-1 overflow-visible pt-1 xl:w-12 xl:flex-col xl:justify-start xl:gap-2 xl:overflow-visible xl:pt-3"
                >
                  {(
                    [
                      { id: 'results', label: 'Results', tabId: 'workbench-results-tab', panelId: 'workbench-results-window', tall: 'xl:min-h-[104px]' },
                      { id: 'ddi', label: 'Metabolism & DDI', tabId: 'workbench-ddi-tab', panelId: 'workbench-ddi-window', tall: 'xl:min-h-[188px]' },
                    ] as const
                  ).map((tab) => {
                    const open = sideWindow === tab.id;
                    return (
                      <button
                        key={tab.id}
                        id={tab.tabId}
                        type="button"
                        role="tab"
                        aria-selected={open}
                        aria-controls={tab.panelId}
                        onClick={() => setSideWindow((current) => (current === tab.id ? null : tab.id))}
                        className={`inline-flex items-center justify-center rounded-t-[12px] border px-3 py-2 text-xs font-semibold xl:w-12 xl:rounded-l-[14px] xl:rounded-tr-none xl:px-1 xl:py-3 xl:text-[12px] xl:[writing-mode:vertical-rl] ${tab.tall} ${
                          open
                            ? 'border-[#D88C61] bg-[#FFFDF9] text-[#8A4420]'
                            : 'border-[#EBE3D8] bg-[#F9F5F0] text-[#6B5B4D] hover:bg-[#FDEEE4] hover:text-[#2B2118]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </main>
          </>
        )}

        {activePage === 'catalog' && (
          <CatalogView onFocusNodeInWorkbench={handleFocusNodeFromCatalog} />
        )}

        {activePage === 'verification' && (
          <VerificationView
            onLoadCaseInWorkbench={(caseId, useCompare) =>
              handleLoadPreset(caseId, useCompare)
            }
          />
        )}

        {activePage === 'sources' && <SourcesView />}
      </div>

      <footer className="shrink-0 border-t border-[#EBE3D8] bg-[#FFFDF9] px-4 py-2 text-[11px] text-[#6B5B4D] md:px-6">
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span>
            PhysioVec · This version shows qualitative direction relative to baseline only. It does not include dose dependence or real clinical values, and it is not a clinical prediction or treatment recommendation. A pathway that is not shown does not mean there is no risk.
          </span>
          <span>Local storage only · No account required</span>
        </div>
      </footer>

      <InspectorPopover
        selection={selection}
        nodeResult={selection?.type === 'node' ? fullInference.nodeResults[selection.id] : undefined}
        edgeResult={selection?.type === 'edge' ? fullInference.edgeResults[selection.id] : undefined}
        visibilityStatus={
          selection?.type === 'node'
            ? visibilityResult.nodeStatusMap[selection.id] ?? 'visible'
            : 'visible'
        }
        isIsolatedNode={
          selection?.type === 'node' &&
          visibilityResult.validIsolatedIds.includes(selection.id)
        }
        onToggleNodeVisibility={handleToggleNodeVisibility}
        onToggleIsolateBranch={handleToggleIsolateBranch}
        onClose={() => setSelection(null)}
      />

      <DdiDetailPopover detail={ddiDetail} onClose={() => setDdiDetailFindingId(null)} />

      <DrugPickerModal
        open={drugPickerOpen}
        selectedDrugIds={activeTab.drugIds}
        onToggleDrug={handleToggleDrug}
        onClose={() => setDrugPickerOpen(false)}
      />

      <ExportModal
        open={exportOpen}
        tab={activeTab}
        title={graphTitle}
        completeSubtitle={baseContextSubtitle}
        partialSubtitle={graphSubtitle}
        fullInference={fullInference}
        displayLayout={displayLayout}
        completeLayout={completeLayout}
        visibilityResult={visibilityResult}
        displaySettings={displaySettings}
        getDisplaySvgElement={() => svgRef.current}
        onClose={() => setExportOpen(false)}
        compactCards={completeCompact.compactCards}
        nodeNotes={completeCompact.nodeNotes}
        nodeColors={completeCompact.nodeColors}
      />
    </div>
  );
}
