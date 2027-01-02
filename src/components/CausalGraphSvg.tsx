import React from 'react';
import { Check, Crosshair, EyeOff } from 'lucide-react';
import {
  APP_PALETTE,
  TARGET_CLASS_COLORS,
  TARGET_CLASS_LEGEND,
  formatResultSymbol,
  getDerivedEvidenceLabelZh,
} from '../data/constants';
import {
  BOX_PADDING,
  BOX_PADDING_Y,
  NAME_LINE_HEIGHT,
  SECONDARY_LINE_HEIGHT,
  wrapNodeText,
} from '../engine/layout';
import { getEndpointIconMeta } from '../data/endpointIcons';
import {
  CausalEdge,
  CausalNode,
  DisplaySettings,
  InferenceOutput,
  LayoutGraph,
  QualitativeState,
} from '../types/pharma';
import { SelectionTarget } from './InspectorPopover';
import { CompactDrugCard, CompactNodeColor, CompactNodeNote } from '../engine/compactGraph';

export interface CausalGraphSvgProps {
  title: string;
  subtitle: string;
  layout: LayoutGraph;
  inference: InferenceOutput;
  displaySettings: DisplaySettings;
  zoom?: number;
  matchingNodeIds?: Set<string> | null;
  isolatedBranchIds?: Set<string>;
  isPartialView?: boolean;
  partialViewBadgeText?: string;
  hiddenNodeCount?: number;
  selection?: SelectionTarget;
  svgRef?: React.RefObject<SVGSVGElement | null>;
  interactive?: boolean;
  onSelect?: (target: SelectionTarget) => void;
  onHideNode?: (nodeId: string) => void;
  onToggleIsolateBranch?: (nodeId: string) => void;
  compactCards?: Record<string, CompactDrugCard>;
  nodeNotes?: Record<string, CompactNodeNote>;
  nodeColors?: Record<string, CompactNodeColor>;
  onOpenDdiDetail?: (findingId: string) => void;
}

function getStateDisplayColor(state: QualitativeState): string {
  if (state === '+') return '#15803D';
  if (state === '−') return '#B91C1C';
  if (state === 'undetermined') return '#8A5311';
  return '#6B5B4D';
}

function getStateBadgeFill(state: QualitativeState): string {
  if (state === '+') return '#EAF7EF';
  if (state === '−') return '#FCECEB';
  if (state === 'undetermined') return '#FDF3E3';
  return '#F3EEE7';
}

function getStateBadgeStroke(state: QualitativeState): string {
  if (state === '+') return '#A9D9BB';
  if (state === '−') return '#EAB6B2';
  if (state === 'undetermined') return '#E59A3C';
  return '#D9CFC2';
}

/**
 * Renders a licensed, locally bundled Lucide SVG icon for clinical endpoints.
 * No custom hand-drawn SVGs are used.
 */
function renderEndpointGlyph(node: CausalNode, x: number, y: number) {
  const meta = getEndpointIconMeta(node.id);
  const Icon = meta.icon;
  return (
    <g aria-label={`Endpoint icon: ${meta.iconName} (${meta.library}, ${meta.license})`}>
      <title>{`${meta.iconName} — ${meta.library} (${meta.license})`}</title>
      <Icon
        x={x}
        y={y}
        width={13.5}
        height={13.5}
        color="#6B5B4D"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </g>
  );
}

function edgeAppearance(edge: CausalEdge, prefix: string) {
  if (edge.limitsMagnitude) {
    return {
      strokeColor: APP_PALETTE.cautionText,
      markerEnd: `url(#${prefix}-dot-limit)`,
    };
  }
  const isPromote = edge.direction === 'promote';
  const isInhibit = edge.direction === 'inhibit';
  return {
    strokeColor: isPromote ? APP_PALETTE.promote : isInhibit ? APP_PALETTE.inhibit : '#6B5B4D',
    markerEnd: isPromote
      ? `url(#${prefix}-arrow-promote)`
      : isInhibit
        ? `url(#${prefix}-tbar-inhibit)`
        : `url(#${prefix}-dot-undet)`,
  };
}

/**
 * Top-right reserved status badge (+, 0, −, ?, +* / −* for a limited change).
 */
function renderTopRightStatus(
  state: QualitativeState,
  boxRightX: number,
  topY: number,
  limitedChange = false,
) {
  const symbol = formatResultSymbol(state, limitedChange);
  const badgeWidth = symbol.length > 2 ? 34 : symbol.length > 1 ? 28 : 22;
  const badgeHeight = 22;
  const bx = boxRightX - BOX_PADDING - badgeWidth;
  const by = topY;

  return (
    <g aria-label={`Status: ${symbol}`}>
      <rect
        x={bx}
        y={by}
        width={badgeWidth}
        height={badgeHeight}
        rx="6"
        ry="6"
        fill={getStateBadgeFill(state)}
        stroke={getStateBadgeStroke(state)}
        strokeWidth="1"
      />
      <text
        x={bx + badgeWidth / 2}
        y={by + badgeHeight / 2 + 4.5}
        textAnchor="middle"
        fontSize={symbol.length > 1 ? 11 : 12.5}
        fontWeight="700"
        fill={getStateDisplayColor(state)}
      >
        {symbol}
      </text>
    </g>
  );
}

export function CausalGraphSvg({
  title,
  subtitle,
  layout,
  inference,
  displaySettings,
  zoom = 1,
  matchingNodeIds = null,
  isolatedBranchIds = new Set<string>(),
  isPartialView = false,
  partialViewBadgeText = 'PARTIAL VIEW',
  hiddenNodeCount = 0,
  selection = null,
  svgRef,
  interactive = true,
  onSelect,
  onHideNode,
  onToggleIsolateBranch,
  compactCards = {},
  nodeNotes = {},
  nodeColors = {},
  onOpenDdiDetail,
}: CausalGraphSvgProps) {
  const badgeW = isPartialView ? 148 : 0;

  return (
    <svg
      ref={svgRef}
      data-testid={interactive ? 'causal-graph-svg' : 'causal-graph-export-svg'}
      role="img"
      aria-label={`Pharmacological causal graph for ${title}${isPartialView ? ' (partial view)' : ' (complete graph)'}`}
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      width={Math.round(layout.width * zoom)}
      height={Math.round(layout.height * zoom)}
      className="block"
      style={{
        fontFamily: '"IBM Plex Sans", "Noto Sans TC", sans-serif',
        backgroundColor: '#FFFDF9',
      }}
      onClick={(e) => {
        if (interactive && onSelect && e.target === e.currentTarget) onSelect(null);
      }}
    >
      <defs>
        {/* Green Promote Arrow */}
        <marker
          id={interactive ? 'pv-arrow-promote' : 'pv-exp-arrow-promote'}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 9 5 L 0 9 z" fill={APP_PALETTE.promote} />
        </marker>

        {/* Red Inhibit Flat Blunt End */}
        <marker
          id={interactive ? 'pv-tbar-inhibit' : 'pv-exp-tbar-inhibit'}
          viewBox="0 0 8 12"
          refX="7"
          refY="6"
          markerWidth="7"
          markerHeight="10"
          orient="auto"
        >
          <line
            x1="6.5"
            y1="1"
            x2="6.5"
            y2="11"
            stroke={APP_PALETTE.inhibit}
            strokeWidth="2.3"
            strokeLinecap="square"
          />
        </marker>

        {/* Magnitude-limit marker */}
        <marker
          id={interactive ? 'pv-dot-limit' : 'pv-exp-dot-limit'}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto"
        >
          <circle cx="5" cy="5" r="3.2" fill={APP_PALETTE.cautionText} />
        </marker>

        {/* Undetermined Hollow Dot */}
        <marker
          id={interactive ? 'pv-dot-undet' : 'pv-exp-dot-undet'}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto"
        >
          <circle cx="5" cy="5" r="3.2" fill="#FFFDF9" stroke="#6B5B4D" strokeWidth="1.6" />
        </marker>
      </defs>

      {/* Warm card background for PNG exports */}
      <rect x="0" y="0" width={layout.width} height={layout.height} fill="#FFFDF9" />

      {/* Header title inside SVG so exported PNG/SVG carries complete context */}
      <text x="52" y="30" fontSize="16" fontWeight="600" fill={APP_PALETTE.textPrimary}>
        {title}
      </text>
      <text x="52" y="50" fontSize="12" fill={isPartialView ? '#8A5311' : APP_PALETTE.textSecondary}>
        {subtitle}
      </text>

      {/* Explicit Partial View badge in SVG header (persists in exported PNG/SVG) */}
      {isPartialView && (
        <g>
          <rect
            x={layout.width - 52 - badgeW}
            y={18}
            width={badgeW}
            height={26}
            rx="13"
            fill="#FDF3E3"
            stroke="#E59A3C"
            strokeWidth="1.2"
          />
          <text
            x={layout.width - 52 - badgeW / 2}
            y={35}
            textAnchor="middle"
            fontSize="10.5"
            fontWeight="700"
            fill="#8A5311"
          >
            {partialViewBadgeText}
          </text>
        </g>
      )}

      {/* Subtle baseline divider below SVG header */}
      <line
        x1="52"
        y1="60"
        x2={layout.width - 52}
        y2="60"
        stroke={isPartialView ? '#E59A3C' : '#EBE3D8'}
        strokeWidth="1"
      />

      {/* Compact 5-column headers */}
      <g>
        {layout.layerHeaders.map((hdr) => (
          <g key={hdr.layer}>
            <rect
              x={hdr.x}
              y={layout.titleY}
              width={hdr.width}
              height={24}
              rx="6"
              fill="#F9F5F0"
              stroke="#EBE3D8"
              strokeWidth="1"
            />
            <text
              x={hdr.x + hdr.width / 2}
              y={layout.titleY + 15.5}
              textAnchor="middle"
              fontSize="11"
              fontWeight="600"
              fill={APP_PALETTE.textSecondary}
            >
              {hdr.label}
            </text>
          </g>
        ))}
      </g>

      {/* Orthogonal Causal Edges (rendered behind node boxes) */}
      <g>
        {layout.edges.map((ep) => {
          const { edge } = ep;
          const isSelected = interactive && selection?.type === 'edge' && selection.id === edge.id;
          const prefix = interactive ? 'pv' : 'pv-exp';
          const { strokeColor, markerEnd } = edgeAppearance(edge, prefix);
          const dimmed =
            matchingNodeIds !== null &&
            !matchingNodeIds.has(edge.from) &&
            !matchingNodeIds.has(edge.to);

          return (
            <g
              key={ep.edgeId}
              data-interactive={interactive ? 'true' : undefined}
              data-edge-id={ep.edgeId}
              className={interactive ? 'cursor-pointer' : undefined}
              opacity={dimmed ? 0.2 : 1}
              onClick={
                interactive && onSelect
                  ? (e) => {
                      e.stopPropagation();
                      onSelect({ type: 'edge', id: ep.edgeId });
                    }
                  : undefined
              }
            >
              {/* Generous invisible hit path */}
              {interactive && <path d={ep.pathD} fill="none" stroke="transparent" strokeWidth="14" />}
              {/* Visible orthogonal edge */}
              <path
                d={ep.pathD}
                fill="none"
                stroke={strokeColor}
                strokeWidth={isSelected ? 2.6 : 1.7}
                strokeDasharray={ep.isFeedback ? '6 4' : undefined}
                markerEnd={markerEnd}
                strokeLinejoin="round"
              />
            </g>
          );
        })}

        {/* Visible crossing line bridges (clear gap on crossed vertical wire + clean hop arc) */}
        <g pointerEvents="none">
          {layout.edges.map((ep) => {
            if (!ep.bridges || ep.bridges.length === 0) return null;
            const { edge } = ep;
            const isSelected = interactive && selection?.type === 'edge' && selection.id === edge.id;
            const { strokeColor } = edgeAppearance(edge, interactive ? 'pv' : 'pv-exp');
            const dimmed =
              matchingNodeIds !== null &&
              !matchingNodeIds.has(edge.from) &&
              !matchingNodeIds.has(edge.to);

            return (
              <g key={`bridges:${ep.edgeId}`} opacity={dimmed ? 0.2 : 1}>
                {ep.bridges.map((br, idx) => {
                  const arcD = `M ${br.x - 5} ${br.y} A 5 5 0 0 1 ${br.x + 5} ${br.y}`;
                  return (
                    <g key={idx} data-edge-bridge={ep.edgeId}>
                      <rect
                        x={br.x - 3}
                        y={br.y - 2.5}
                        width={6}
                        height={5}
                        fill="#FFFDF9"
                      />
                      <path
                        d={arcD}
                        fill="none"
                        stroke="#FFFDF9"
                        strokeWidth="4.2"
                        strokeLinecap="round"
                      />
                      <path
                        d={arcD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={isSelected ? 2.6 : 1.7}
                        strokeDasharray={ep.isFeedback ? '4 2' : undefined}
                        strokeLinecap="round"
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>

        {/* Edge verb labels rendered above strokes & bridges so labels are never bisected */}
        {displaySettings.showEdgeLabels && (
          <g>
            {layout.edges.map((ep) => {
              const { edge } = ep;
              const isSelected = interactive && selection?.type === 'edge' && selection.id === edge.id;
              const { strokeColor } = edgeAppearance(edge, interactive ? 'pv' : 'pv-exp');
              const dimmed =
                matchingNodeIds !== null &&
                !matchingNodeIds.has(edge.from) &&
                !matchingNodeIds.has(edge.to);
              const labelText = edge.displayLabel ?? edge.verb;
              const pillW = Math.max(40, labelText.length * 6.2 + 10);
              const pillH = 14;

              return (
                <g
                  key={`label:${ep.edgeId}`}
                  data-interactive={interactive ? 'true' : undefined}
                  data-edge-label={ep.edgeId}
                  className={interactive ? 'cursor-pointer' : undefined}
                  opacity={dimmed ? 0.2 : 1}
                  onClick={
                    interactive && onSelect
                      ? (e) => {
                          e.stopPropagation();
                          onSelect({ type: 'edge', id: ep.edgeId });
                        }
                      : undefined
                  }
                >
                  <rect
                    x={ep.labelPoint.x - pillW / 2}
                    y={ep.labelPoint.y - pillH / 2}
                    width={pillW}
                    height={pillH}
                    rx="4"
                    ry="4"
                    fill="#FFFDF9"
                    fillOpacity="0.96"
                    stroke={isSelected ? strokeColor : 'none'}
                    strokeWidth={isSelected ? 1 : 0}
                  />
                  <text
                    x={ep.labelPoint.x}
                    y={ep.labelPoint.y + 3.5}
                    textAnchor="middle"
                    fontSize="10.5"
                    fontWeight={isSelected ? '700' : '600'}
                    fill={strokeColor}
                  >
                    {labelText}
                  </text>
                </g>
              );
            })}
          </g>
        )}
      </g>

      {/* Compact Content-Fitted Rounded Nodes (220px wide, no forced 88px min, FULL 12% category fill) */}
      <g>
        {layout.boxes.map((box) => {
          if (!box.isGroup) {
            const member = box.members[0];
            const { node } = member;
            const result = inference.nodeResults[node.id];
            const state: QualitativeState = result?.state ?? '0';
            const limitedChange = Boolean(result?.limitedChange);
            const isDrug = node.nodeClass === 'drug';
            const classMeta = nodeColors[node.id]
              ? {
                  ...TARGET_CLASS_COLORS[node.nodeClass],
                  fillHex: nodeColors[node.id].fillHex,
                  borderHex: nodeColors[node.id].borderHex,
                }
              : TARGET_CLASS_COLORS[node.nodeClass];
            const isSelected = interactive && selection?.type === 'node' && selection.id === node.id;
            const isHideable = node.kind === 'physiology' || node.kind === 'endpoint';
            const isIsolatedNode = isHideable && isolatedBranchIds.has(node.id);
            const evidenceLabel = getDerivedEvidenceLabelZh(
              node.reviewStatus,
              Boolean(result?.hasUnverifiedInputDependency),
              Boolean(result?.hasInsufficientInputDependency),
            );
            const dimmed = matchingNodeIds !== null && !matchingNodeIds.has(node.id);

            // DRUG NODE: full drug name + drugClass · site (NO abbreviation, NO "drug", NO "input", NO status!)
            if (isDrug) {
              const nameLines = wrapNodeText(node.name, 24);
              const classLine = `${node.drugClass ?? 'Medication'} · ${node.site}`;
              const classLines = wrapNodeText(classLine, 28);
              const startY = box.y + BOX_PADDING_Y + 13;
              const compact = compactCards[node.id];
              const extraStartY =
                startY + (nameLines.length - 1) * NAME_LINE_HEIGHT + 17 + classLines.length * SECONDARY_LINE_HEIGHT;

              return (
                <g
                  key={box.id}
                  data-interactive={interactive ? 'true' : undefined}
                  data-node-id={node.id}
                  className={interactive ? 'cursor-pointer' : undefined}
                  opacity={dimmed ? 0.25 : 1}
                  onClick={
                    interactive && onSelect
                      ? (e) => {
                          e.stopPropagation();
                          onSelect({ type: 'node', id: node.id });
                        }
                      : undefined
                  }
                >
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    rx="10"
                    ry="10"
                    fill={classMeta.fillHex}
                    stroke={isSelected ? APP_PALETTE.textPrimary : classMeta.borderHex}
                    strokeWidth={isSelected ? 2.2 : 1.5}
                  />
                  <text
                    x={box.x + BOX_PADDING}
                    y={startY}
                    fontSize="14"
                    fontWeight="600"
                    fill={APP_PALETTE.textPrimary}
                  >
                    {nameLines.map((ln, idx) => (
                      <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : NAME_LINE_HEIGHT}>
                        {ln}
                      </tspan>
                    ))}
                  </text>
                  <text
                    x={box.x + BOX_PADDING}
                    y={startY + (nameLines.length - 1) * NAME_LINE_HEIGHT + 17}
                    fontSize="11.5"
                    fontWeight="400"
                    fill={APP_PALETTE.textSecondary}
                  >
                    {classLines.map((ln, idx) => (
                      <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : SECONDARY_LINE_HEIGHT}>
                        {ln}
                      </tspan>
                    ))}
                  </text>
                  {(() => {
                    let lineOffset = 0;
                    return compact?.extraLines.flatMap((line, idx) => {
                      const wrapped = wrapNodeText(line, 22);
                      const isDdi = Boolean(compact.ddiLabelZh && line === compact.ddiLabelZh);
                      const nodes = wrapped.map((ln, wrapIdx) => (
                        <text
                          key={`${node.id}-compact-${idx}-${wrapIdx}`}
                          x={box.x + BOX_PADDING}
                          y={extraStartY + (lineOffset + wrapIdx) * (SECONDARY_LINE_HEIGHT + 1)}
                          fontSize="10.5"
                          fontWeight={isDdi ? '700' : '500'}
                          fill={isDdi ? '#8A5311' : APP_PALETTE.textSecondary}
                          data-ddi-indicator={isDdi ? compact.ddiFindingId : undefined}
                          className={interactive && isDdi ? 'cursor-pointer' : undefined}
                          onClick={
                            interactive && isDdi && compact.ddiFindingId && onOpenDdiDetail
                              ? (e) => {
                                  e.stopPropagation();
                                  onOpenDdiDetail(compact.ddiFindingId!);
                                }
                              : undefined
                          }
                        >
                          {ln}
                        </text>
                      ));
                      lineOffset += wrapped.length;
                      return nodes;
                    });
                  })()}
                </g>
              );
            }

            // NON-DRUG NODE: full 12% category tint fill (NO top strip!), 1.5px border, TOP-RIGHT status (+, 0, −, ?)
            const isEndpoint = node.kind === 'endpoint';
            const nameLines = wrapNodeText(node.name, 20);
            const classLabel = classMeta?.label ?? node.nodeClass;
            const classLine = isEndpoint ? node.site : `${classLabel} · ${node.site}`;
            const classLines = wrapNodeText(classLine, isEndpoint ? 24 : 28);
            const nameBaseY = box.y + BOX_PADDING_Y + 13;
            const abbrY = nameBaseY + (nameLines.length - 1) * NAME_LINE_HEIGHT + 16;
            const classY = isEndpoint
              ? nameBaseY + (nameLines.length - 1) * NAME_LINE_HEIGHT + 17
              : abbrY + SECONDARY_LINE_HEIGHT;
            const unverifiedY = classY + classLines.length * SECONDARY_LINE_HEIGHT - 1;

            // Hover-revealed compact bottom-right action controls (Isolate branch + Hide node)
            const btnSize = 18;
            const hideX = box.x + box.width - BOX_PADDING - btnSize;
            const isolateX = hideX - btnSize - 4;
            const actionY = box.y + box.height - 5 - btnSize;

            return (
              <g
                key={box.id}
                data-interactive={interactive ? 'true' : undefined}
                data-node-id={node.id}
                data-isolated={isIsolatedNode ? 'true' : undefined}
                className={interactive ? 'cursor-pointer pv-node-group' : undefined}
                opacity={dimmed ? 0.25 : 1}
                onClick={
                  interactive
                    ? (e) => {
                        e.stopPropagation();
                        if ((e.shiftKey || e.metaKey || e.ctrlKey) && isHideable && onToggleIsolateBranch) {
                          onToggleIsolateBranch(node.id);
                          return;
                        }
                        if (onSelect) onSelect({ type: 'node', id: node.id });
                      }
                    : undefined
                }
              >
                {/* Warm outer highlight halo when selected via Isolate Branch */}
                {isIsolatedNode && (
                  <rect
                    x={box.x - 3}
                    y={box.y - 3}
                    width={box.width + 6}
                    height={box.height + 6}
                    rx="12.5"
                    ry="12.5"
                    fill="none"
                    stroke="#D88C61"
                    strokeWidth="2.6"
                  />
                )}

                <rect
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  rx="10"
                  ry="10"
                  fill={classMeta.fillHex}
                  stroke={isSelected ? APP_PALETTE.textPrimary : isIsolatedNode ? '#B65E2E' : classMeta.borderHex}
                  strokeWidth={isSelected || isIsolatedNode ? 2.2 : 1.5}
                />

                {/* Reserved TOP-RIGHT status (+, 0, −, or ?) */}
                {renderTopRightStatus(state, box.x + box.width, box.y + 8, limitedChange)}
                {inference.metabolism?.nodeMarkers[node.id] && (
                  <text
                    x={box.x + BOX_PADDING}
                    y={box.y + box.height - 6}
                    fontSize="10"
                    fontWeight="700"
                    fill={APP_PALETTE.textPrimary}
                    data-ddi-indicator={inference.metabolism.nodeMarkers[node.id].findingId}
                    className={interactive ? 'cursor-pointer' : undefined}
                    onClick={
                      interactive && onOpenDdiDetail
                        ? (e) => {
                            e.stopPropagation();
                            onOpenDdiDetail(inference.metabolism!.nodeMarkers[node.id].findingId);
                          }
                        : undefined
                    }
                  >
                    {inference.metabolism.nodeMarkers[node.id].labelZh}
                  </text>
                )}

                {/* Row 1: Full name (14px / 600 — NEVER truncated!) */}
                <text
                  x={box.x + BOX_PADDING}
                  y={nameBaseY}
                  fontSize="14"
                  fontWeight="600"
                  fill={APP_PALETTE.textPrimary}
                >
                  {nameLines.map((ln, idx) => (
                    <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : NAME_LINE_HEIGHT}>
                      {ln}
                    </tspan>
                  ))}
                </text>

                {/* Row 2: Abbreviation ('—' if none) - ONLY for non-endpoints */}
                {!isEndpoint && (
                  <text
                    x={box.x + BOX_PADDING}
                    y={abbrY}
                    fontSize="11.5"
                    fontWeight="400"
                    fill={APP_PALETTE.textSecondary}
                  >
                    {node.abbreviation ?? '—'}
                  </text>
                )}

                {/* Row 3 (or Row 2 for endpoints): Endpoint SVG icon + site, or class · site */}
                {isEndpoint &&
                  renderEndpointGlyph(node, box.x + BOX_PADDING, classY - 10.5)}
                <text
                  x={box.x + BOX_PADDING + (isEndpoint ? 18 : 0)}
                  y={classY}
                  fontSize="11.5"
                  fontWeight="400"
                  fill={APP_PALETTE.textSecondary}
                >
                  {classLines.map((ln, idx) => (
                    <tspan
                      key={idx}
                      x={box.x + BOX_PADDING + (isEndpoint ? 18 : 0)}
                      dy={idx === 0 ? 0 : SECONDARY_LINE_HEIGHT}
                    >
                      {ln}
                    </tspan>
                  ))}
                </text>

                {/* Optional definition vs derived-input evidence label */}
                {evidenceLabel && displaySettings.highlightUnverified && (
                  <text
                    x={box.x + BOX_PADDING}
                    y={unverifiedY}
                    fontSize="10.5"
                    fontWeight="500"
                    fill={
                      node.reviewStatus === 'insufficient' || result?.hasInsufficientInputDependency
                        ? '#52647A'
                        : APP_PALETTE.cautionText
                    }
                  >
                    {evidenceLabel}
                  </text>
                )}

                {(() => {
                  const notes = nodeNotes[node.id]?.extraLines ?? [];
                  if (notes.length === 0) return null;
                  const noteStartY =
                    (evidenceLabel && displaySettings.highlightUnverified ? unverifiedY : classY + classLines.length * SECONDARY_LINE_HEIGHT) +
                    14;
                  let lineOffset = 0;
                  return notes.flatMap((line, idx) => {
                    const wrapped = wrapNodeText(line, 22);
                    const nodes = wrapped.map((ln, wrapIdx) => (
                      <text
                        key={`${node.id}-note-${idx}-${wrapIdx}`}
                        x={box.x + BOX_PADDING}
                        y={noteStartY + (lineOffset + wrapIdx) * (SECONDARY_LINE_HEIGHT + 1)}
                        fontSize="10.5"
                        fontWeight="500"
                        fill={APP_PALETTE.textSecondary}
                      >
                        {ln}
                      </text>
                    ));
                    lineOffset += wrapped.length;
                    return nodes;
                  });
                })()}

                {/* Hover / keyboard-focus bottom-right actions (Hide EyeOff + Isolate Branch) */}
                {interactive && isHideable && (onHideNode || onToggleIsolateBranch) && (
                  <g className="pv-node-actions">
                    {/* Backing plate keeps hover buttons legible over wrapped subtext */}
                    <rect
                      x={isolateX - 3}
                      y={actionY - 2}
                      width={btnSize * 2 + 10}
                      height={btnSize + 4}
                      rx="6"
                      fill="#FFFDF9"
                      fillOpacity="0.96"
                      stroke="#E5DDD1"
                      strokeWidth="0.8"
                    />

                    {onToggleIsolateBranch && (
                      <g
                        role="button"
                        tabIndex={0}
                        aria-pressed={isIsolatedNode}
                        aria-label={
                          isIsolatedNode
                            ? `Remove branch isolation for ${node.name}`
                            : `Isolate pathway branch for ${node.name}`
                        }
                        data-interactive="true"
                        data-isolate-toggle={node.id}
                        className="cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleIsolateBranch(node.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onToggleIsolateBranch(node.id);
                          }
                        }}
                      >
                        <title>
                          {isIsolatedNode
                            ? `目前僅顯示此分支 — 點擊取消（${node.name}）`
                            : `僅顯示此分支：清掉其他無關分支（${node.name}）`}
                        </title>
                        <rect
                          x={isolateX}
                          y={actionY}
                          width={btnSize}
                          height={btnSize}
                          rx="4.5"
                          fill={isIsolatedNode ? '#B65E2E' : '#F9F5F0'}
                          stroke={isIsolatedNode ? '#8A4420' : '#D5C8B8'}
                          strokeWidth="1"
                        />
                        {isIsolatedNode ? (
                          <Check
                            x={isolateX + 3.5}
                            y={actionY + 3.5}
                            width={11}
                            height={11}
                            color="#FFFDF9"
                            strokeWidth={2.4}
                            aria-hidden="true"
                          />
                        ) : (
                          <Crosshair
                            x={isolateX + 3.5}
                            y={actionY + 3.5}
                            width={11}
                            height={11}
                            color="#6B5B4D"
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        )}
                      </g>
                    )}

                    {onHideNode && (
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={`Hide ${node.name}`}
                        data-interactive="true"
                        data-hide-toggle={node.id}
                        className="cursor-pointer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onHideNode(node.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            onHideNode(node.id);
                          }
                        }}
                      >
                        <title>{`隱藏此節點（僅影響下游，保留第 2–3 欄）：${node.name}`}</title>
                        <rect
                          x={hideX}
                          y={actionY}
                          width={btnSize}
                          height={btnSize}
                          rx="4.5"
                          fill="#F9F5F0"
                          stroke="#D5C8B8"
                          strokeWidth="1"
                        />
                        <EyeOff
                          x={hideX + 3.5}
                          y={actionY + 3.5}
                          width={11}
                          height={11}
                          color="#6B5B4D"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                      </g>
                    )}
                  </g>
                )}
              </g>
            );
          }

          // === SAME DRUG IDENTITY IN TWO COLUMN 1 LOCATIONS ===
          const drugMember = box.members.find((member) => member.node.nodeClass === 'drug');
          if (drugMember) {
            const drugNode = drugMember.node;
            const classMeta = TARGET_CLASS_COLORS.drug;
            const compact = compactCards[drugNode.id];
            const titleLines = wrapNodeText(box.title, 24);
            const classLine = `${drugNode.drugClass ?? 'Medication'} · ${drugNode.site}`;
            const classLines = wrapNodeText(classLine, 28);
            const headerTitleY = box.y + BOX_PADDING_Y + 13;
            const classY = headerTitleY + (titleLines.length - 1) * NAME_LINE_HEIGHT + 17;
            const extraStartY = classY + classLines.length * SECONDARY_LINE_HEIGHT;
            const anySelected =
              interactive &&
              box.members.some((member) => selection?.type === 'node' && selection.id === member.nodeId);
            const groupDimmed =
              matchingNodeIds !== null &&
              !box.members.some((member) => matchingNodeIds.has(member.nodeId));

            return (
              <g key={box.id} opacity={groupDimmed ? 0.25 : 1}>
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.width}
                  height={box.height}
                  rx="10"
                  ry="10"
                  fill={classMeta.fillHex}
                  stroke={anySelected ? APP_PALETTE.textPrimary : classMeta.borderHex}
                  strokeWidth={anySelected ? 2.2 : 1.5}
                />
                <text
                  x={box.x + BOX_PADDING}
                  y={headerTitleY}
                  fontSize="14"
                  fontWeight="600"
                  fill={APP_PALETTE.textPrimary}
                >
                  {titleLines.map((ln, idx) => (
                    <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : NAME_LINE_HEIGHT}>
                      {ln}
                    </tspan>
                  ))}
                </text>
                <text
                  x={box.x + BOX_PADDING}
                  y={classY}
                  fontSize="11.5"
                  fontWeight="400"
                  fill={APP_PALETTE.textSecondary}
                >
                  {classLines.map((ln, idx) => (
                    <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : SECONDARY_LINE_HEIGHT}>
                      {ln}
                    </tspan>
                  ))}
                </text>
                {(() => {
                  let lineOffset = 0;
                  return (compact?.extraLines ?? []).flatMap((line, idx) => {
                    const wrapped = wrapNodeText(line, 22);
                    const isDdi = Boolean(compact?.ddiLabelZh && line === compact.ddiLabelZh);
                    const nodes = wrapped.map((ln, wrapIdx) => (
                      <text
                        key={`${drugNode.id}-compact-${idx}-${wrapIdx}`}
                        x={box.x + BOX_PADDING}
                        y={extraStartY + (lineOffset + wrapIdx) * (SECONDARY_LINE_HEIGHT + 1)}
                        fontSize="10.5"
                        fontWeight={isDdi ? '700' : '500'}
                        fill={isDdi ? '#8A5311' : APP_PALETTE.textSecondary}
                        data-ddi-indicator={isDdi ? compact?.ddiFindingId : undefined}
                        className={interactive && isDdi ? 'cursor-pointer' : undefined}
                        onClick={
                          interactive && isDdi && compact?.ddiFindingId && onOpenDdiDetail
                            ? (e) => {
                                e.stopPropagation();
                                onOpenDdiDetail(compact.ddiFindingId!);
                              }
                            : undefined
                        }
                      >
                        {ln}
                      </text>
                    ));
                    lineOffset += wrapped.length;
                    return nodes;
                  });
                })()}
                {box.members.map((member, idx) => {
                  const isMemberSelected =
                    interactive && selection?.type === 'node' && selection.id === member.nodeId;
                  const my = box.y + member.yOffset;
                  const sectionLines = wrapNodeText(member.sectionLabel ?? member.node.name, 22);
                  const isLast = idx === box.members.length - 1;
                  return (
                    <g
                      key={member.nodeId}
                      data-interactive={interactive ? 'true' : undefined}
                      data-node-id={member.nodeId}
                      className={interactive ? 'cursor-pointer' : undefined}
                      onClick={
                        interactive && onSelect
                          ? (e) => {
                              e.stopPropagation();
                              onSelect({ type: 'node', id: member.nodeId });
                            }
                          : undefined
                      }
                    >
                      <line
                        x1={box.x + 1}
                        y1={my}
                        x2={box.x + box.width - 1}
                        y2={my}
                        stroke={classMeta.borderHex}
                        strokeOpacity="0.45"
                        strokeWidth="1"
                      />
                      {isMemberSelected && (
                        <rect
                          x={box.x + 1.5}
                          y={my + 1}
                          width={box.width - 3}
                          height={member.height - 2.5}
                          rx={isLast ? '8' : '0'}
                          fill="#F2A679"
                          fillOpacity="0.22"
                        />
                      )}
                      <text
                        x={box.x + BOX_PADDING}
                        y={my + 20}
                        fontSize="11.5"
                        fontWeight="500"
                        fill={APP_PALETTE.textPrimary}
                      >
                        {sectionLines.map((ln, li) => (
                          <tspan key={li} x={box.x + BOX_PADDING} dy={li === 0 ? 0 : SECONDARY_LINE_HEIGHT}>
                            {ln}
                          </tspan>
                        ))}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          }

          // === MULTI-TISSUE PARTITIONED TARGET BOX ===
          const firstMember = box.members[0].node;
          const classMeta = TARGET_CLASS_COLORS[firstMember.nodeClass];
          const anySelected =
            interactive &&
            box.members.some((m) => selection?.type === 'node' && selection.id === m.nodeId);
          const groupDimmed =
            matchingNodeIds !== null &&
            !box.members.some((m) => matchingNodeIds.has(m.nodeId));
          const titleLines = wrapNodeText(box.title, 24);
          const headerTitleY = box.y + BOX_PADDING_Y + 13;
          const headerAbbrY = headerTitleY + (titleLines.length - 1) * NAME_LINE_HEIGHT + 16;

          return (
            <g key={box.id} opacity={groupDimmed ? 0.25 : 1}>
              {/* Outer shared box with FULL 12% category tint & category border */}
              <rect
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                rx="10"
                ry="10"
                fill={classMeta.fillHex}
                stroke={anySelected ? APP_PALETTE.textPrimary : classMeta.borderHex}
                strokeWidth={anySelected ? 2.4 : 1.5}
              />

              {/* Shared Full Name + Abbreviation (NO combined overall state!) */}
              <text
                x={box.x + BOX_PADDING}
                y={headerTitleY}
                fontSize="14"
                fontWeight="600"
                fill={APP_PALETTE.textPrimary}
              >
                {titleLines.map((ln, idx) => (
                  <tspan key={idx} x={box.x + BOX_PADDING} dy={idx === 0 ? 0 : NAME_LINE_HEIGHT}>
                    {ln}
                  </tspan>
                ))}
              </text>
              <text
                x={box.x + BOX_PADDING}
                y={headerAbbrY}
                fontSize="11.5"
                fontWeight="400"
                fill={APP_PALETTE.textSecondary}
              >
                {box.abbreviation ?? '—'}
              </text>

              {/* Independent tissue sections */}
              {box.members.map((m, idx) => {
                const res = inference.nodeResults[m.nodeId];
                const state: QualitativeState = res?.state ?? '0';
                const limitedChange = Boolean(res?.limitedChange);
                const isMemberSelected =
                  interactive && selection?.type === 'node' && selection.id === m.nodeId;
                const my = box.y + m.yOffset;
                const memberEvidenceLabel = getDerivedEvidenceLabelZh(
                  m.node.reviewStatus,
                  Boolean(res?.hasUnverifiedInputDependency),
                  Boolean(res?.hasInsufficientInputDependency),
                );
                const memberClassLabel = TARGET_CLASS_COLORS[m.node.nodeClass]?.label ?? m.node.nodeClass;
                const classLines = wrapNodeText(`${memberClassLabel} · ${m.node.site}`, 22);
                const isLast = idx === box.members.length - 1;

                return (
                  <g
                    key={m.nodeId}
                    data-interactive={interactive ? 'true' : undefined}
                    data-node-id={m.nodeId}
                    className={interactive ? 'cursor-pointer' : undefined}
                    onClick={
                      interactive && onSelect
                        ? (e) => {
                            e.stopPropagation();
                            onSelect({ type: 'node', id: m.nodeId });
                          }
                        : undefined
                    }
                  >
                    <line
                      x1={box.x + 1}
                      y1={my}
                      x2={box.x + box.width - 1}
                      y2={my}
                      stroke={classMeta.borderHex}
                      strokeOpacity="0.45"
                      strokeWidth="1"
                    />
                    {isMemberSelected && (
                      <rect
                        x={box.x + 1.5}
                        y={my + 1}
                        width={box.width - 3}
                        height={m.height - 2.5}
                        rx={isLast ? '8' : '0'}
                        fill="#F2A679"
                        fillOpacity="0.22"
                      />
                    )}
                    {/* Tissue section top-right status (+, 0, −, or ?) */}
                    {renderTopRightStatus(state, box.x + box.width, my + 8, limitedChange)}

                    <text
                      x={box.x + BOX_PADDING}
                      y={my + 20}
                      fontSize="11.5"
                      fontWeight="400"
                      fill={APP_PALETTE.textPrimary}
                    >
                      {classLines.map((ln, li) => (
                        <tspan key={li} x={box.x + BOX_PADDING} dy={li === 0 ? 0 : SECONDARY_LINE_HEIGHT}>
                          {ln}
                        </tspan>
                      ))}
                    </text>
                    {memberEvidenceLabel && displaySettings.highlightUnverified && (
                      <text
                        x={box.x + BOX_PADDING}
                        y={my + 20 + classLines.length * SECONDARY_LINE_HEIGHT - 1}
                        fontSize="10.5"
                        fontWeight="500"
                        fill={
                          m.node.reviewStatus === 'insufficient' || res?.hasInsufficientInputDependency
                            ? '#52647A'
                            : APP_PALETTE.cautionText
                        }
                      >
                        {memberEvidenceLabel}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </g>

      {/* Embedded Complete Legend inside SVG (warm surface, never clipped on export!) */}
      <g transform={`translate(52, ${layout.legendY})`}>
        <rect
          x="0"
          y="0"
          width={Math.max(856, layout.width - 104)}
          height="142"
          rx="12"
          fill="#F9F5F0"
          stroke={isPartialView ? '#E59A3C' : '#EBE3D8'}
          strokeWidth="1.2"
        />
        {/* Edges row */}
        <text x="16" y="21" fontSize="11.5" fontWeight="600" fill={APP_PALETTE.textPrimary}>
          Relationships:
        </text>
        <line
          x1="108"
          y1="17"
          x2="146"
          y2="17"
          stroke={APP_PALETTE.promote}
          strokeWidth="2"
          markerEnd={`url(#${interactive ? 'pv' : 'pv-exp'}-arrow-promote)`}
        />
        <text x="154" y="21" fontSize="11" fill={APP_PALETTE.textSecondary}>
          Promote (促進)
        </text>

        <line
          x1="258"
          y1="17"
          x2="296"
          y2="17"
          stroke={APP_PALETTE.inhibit}
          strokeWidth="2"
          markerEnd={`url(#${interactive ? 'pv' : 'pv-exp'}-tbar-inhibit)`}
        />
        <text x="304" y="21" fontSize="11" fill={APP_PALETTE.textSecondary}>
          Inhibit (抑制)
        </text>

        <line
          x1="400"
          y1="17"
          x2="438"
          y2="17"
          stroke="#6B5B4D"
          strokeWidth="2"
          strokeDasharray="6 4"
        />
        <text x="446" y="21" fontSize="11" fill={APP_PALETTE.textSecondary}>
          Feedback (外側虛線回饋；線色仍表促進／抑制，非風險警報)
        </text>
        <circle cx="808" cy="17" r="3.2" fill={APP_PALETTE.cautionText} />
        <text x="818" y="21" fontSize="11" fill={APP_PALETTE.textSecondary}>
          Limit (限制幅度)
        </text>

        {/* States row */}
        <text x="16" y="43" fontSize="11.5" fontWeight="600" fill={APP_PALETTE.textPrimary}>
          Top-right status:
        </text>
        <text x="122" y="43" fontSize="11.5" fill="#15803D" fontWeight="700">+</text>
        <text x="135" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>上升</text>
        <text x="174" y="43" fontSize="11.5" fill="#6B5B4D" fontWeight="700">0</text>
        <text x="187" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>無明顯改變</text>
        <text x="256" y="43" fontSize="11.5" fill="#B91C1C" fontWeight="700">−</text>
        <text x="269" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>下降</text>
        <text x="310" y="43" fontSize="11.5" fill="#8A5311" fontWeight="700">?</text>
        <text x="323" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>
          未能判定（可能因相反輸入、回饋或計算未收斂；不等於 0）
        </text>
        <text x="700" y="43" fontSize="11.5" fill="#15803D" fontWeight="700">+*</text>
        <text x="722" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>升幅受限</text>
        <text x="790" y="43" fontSize="11.5" fill="#15803D" fontWeight="700">+↩</text>
        <text x="816" y="43" fontSize="11" fill={APP_PALETTE.textSecondary}>逆轉</text>
        <text x="16" y="108" fontSize="11" fontWeight="600" fill={APP_PALETTE.textPrimary}>
          DDI:
        </text>
        <text x="48" y="108" fontSize="11" fill={APP_PALETTE.textSecondary}>
          文字標記 DDI 較強／較弱／相近／未知，是相對不含作用藥的比較，不是主圖 +／−，也不是逆轉。點擊 DDI 標記可看詳細機制。第 0 欄只畫酶或作用部位名稱，過程寫在該節點內。
        </text>

        {/* Target class tint + border swatches row */}
        <text x="16" y="66" fontSize="11" fontWeight="600" fill={APP_PALETTE.textPrimary}>
          Target fill (12%):
        </text>
        {TARGET_CLASS_LEGEND.slice(0, 8).map((item, idx) => (
          <g key={item.label} transform={`translate(${122 + idx * 92}, 56)`}>
            <rect
              x="0"
              y="0"
              width="12"
              height="12"
              rx="3"
              fill={item.fillHex}
              stroke={item.hex}
              strokeWidth="1.2"
            />
            <text x="16" y="10" fontSize="9.5" fill={APP_PALETTE.textSecondary}>
              {item.label.split(' ')[0]}
            </text>
          </g>
        ))}
        <text
          x="16"
          y="124"
          fontSize="10"
          fill={isPartialView ? '#8A5311' : APP_PALETTE.textSecondary}
          fontWeight={isPartialView ? '600' : '400'}
        >
          {isPartialView
            ? `PARTIAL VIEW: ${hiddenNodeCount} active node(s) hidden — unshown pathways do NOT imply absence of risk · Endpoint icons: lucide-react v0.546.0 (ISC)`
            : 'Endpoint icons: lucide-react v0.546.0 (ISC license, bundled offline) · No drug abbreviations shown on arrows'}
        </text>
      </g>
    </svg>
  );
}
