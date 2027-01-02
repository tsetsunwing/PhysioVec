import {
  CausalEdge,
  CausalNode,
  LayoutEdgeBridge,
  LayoutEdgePath,
  LayoutGraph,
  LayoutNodeBox,
  LayoutPoint,
} from '../types/pharma';
import { TARGET_CLASS_COLORS } from '../data/constants';

export const BOX_WIDTH = 220;
export const BOX_PADDING = 11; // Horizontal padding
export const BOX_PADDING_Y = 9; // Compact vertical padding (no enforced 88px minimum!)
export const NAME_LINE_HEIGHT = 18; // 14px font, weight 600, crisp compact line-height
export const SECONDARY_LINE_HEIGHT = 15; // 11.5–12px font, weight 400
export const STATUS_SLOT_WIDTH = 28; // Reserves >= 24px top-right corner slot
const GROUP_MEMBER_MIN_HEIGHT = 40;
const BOX_GAP_Y = 32; // Clean vertical clearance for centered verbs on direct stacked arrows
const CANVAS_PAD_X = 52;
const TITLE_HEIGHT = 98;
const COLUMN_HEADER_HEIGHT = 28;
const FEEDBACK_LANE_GAP = 22;
const LANE_SPACING_X = 10;
const GUTTER_CLEAR_OFFSET_X = 48;
const MIN_PORT_SPACING = 14;
const BRIDGE_RADIUS = 5;

type NodeSide = 'left' | 'right' | 'top' | 'bottom';

export const FIVE_COLUMN_HEADERS: Array<{ layer: number; label: string }> = [
  { layer: 0, label: '1 · Drugs' },
  { layer: 1, label: '2 · Targets' },
  { layer: 2, label: '3 · Mediators & Receptors' },
  { layer: 3, label: '4 · Physiology' },
  { layer: 4, label: '5 · Clinical Endpoints' },
];

/**
 * Strict 5-column role assignment (zero hardcoded node IDs):
 *   0: Drugs
 *   1: Targets (enzymes, transporters, channels, primary GPCRs)
 *   2: Mediators & Receptors (mediators, cytokines/ligands, or nodes explicitly tagged columnRole: 'mediator_receptor' incl. AT1/MR)
 *   3: Physiology (including all physiological variables & processes, e.g. Sympathetic tone & Airway sensory nerve activity)
 *   4: Clinical Endpoints
 */
export function assignFiveColumnIndex(node: CausalNode): number {
  if (node.nodeClass === 'drug' || node.columnRole === 'drug') return 0;
  if (
    node.kind === 'endpoint' ||
    node.nodeClass === 'endpoint' ||
    node.columnRole === 'endpoint'
  ) {
    return 4;
  }
  // Explicit column roles win over generic nodeClass so a metabolism step
  // tagged mediator_receptor can sit in column 3 even when nodeClass is process.
  if (node.columnRole === 'mediator_receptor') return 2;
  if (node.columnRole === 'physiology') return 3;
  if (
    node.nodeClass === 'variable' ||
    node.nodeClass === 'process' ||
    node.nodeClass === 'downstream' ||
    node.kind === 'physiology' ||
    node.nodeClass === 'physiology'
  ) {
    return 3;
  }
  if (
    node.nodeClass === 'mediator' ||
    node.nodeClass === 'cytokine/ligand'
  ) {
    return 2;
  }
  return 1;
}

export interface LayoutOptions {
  nodes: CausalNode[];
  edges: CausalEdge[];
  title?: string;
  /** Optional primary clinical endpoint ID; when present in nodes, its connected pathways center vertically. */
  primaryEndpointId?: string;
  /** Optional node IDs that display a derived-evidence badge even when their own definition is verified. */
  extraBadgeNodeIds?: Set<string>;
  /** Extra compact summary lines drawn inside a drug card on the main graph. */
  extraLineCounts?: Record<string, number>;
  /** Optional display-only column index. Used when Column 0 metabolism nodes sit left of drugs. */
  displayLayerByNodeId?: Record<string, number>;
  /** Prodrug upper deck stacked above its active-metabolite lower deck in Column 1. */
  deckPairs?: Array<{ upperId: string; lowerId: string }>;
  /** Display edges that leave Column 1 toward Column 0. */
  leftwardEdgeIds?: string[];
  /**
   * Display-only grouping. Used so one drug identity can appear in two Column 1
   * locations, the same way one receptor identity appears in several tissues.
   */
  displayGroups?: Record<
    string,
    {
      groupKey: string;
      groupName: string;
      groupAbbreviation?: string;
      groupOrder: number;
      sectionLabel: string;
    }
  >;
}

/**
 * Pure word-wrapping utility shared between layout height calculation and SVG rendering.
 * Never truncates with ellipses — long names wrap cleanly and the box grows vertically.
 */
/** Drug class and site stay on separate lines so neither phrase is split across the card. */
export function drugCardDetailLines(drugClass: string | undefined, site: string): string[] {
  const lines = wrapNodeText(drugClass?.trim() || 'Medication', 28);
  if (site.trim()) lines.push(site.trim());
  return lines;
}

export function wrapNodeText(text: string, maxCharsPerLine: number): string[] {
  const clean = text.trim();
  if (!clean) return [''];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const rawWord of words) {
    if (rawWord.length > maxCharsPerLine && rawWord.includes('-')) {
      const parts = rawWord.split(/(?<=-)/);
      for (const part of parts) {
        if (!current) {
          current = part;
        } else if (current.length + part.length <= maxCharsPerLine) {
          current += part;
        } else {
          lines.push(current);
          current = part;
        }
      }
      continue;
    }

    if (!current) {
      current = rawWord;
    } else if (current.length + 1 + rawWord.length <= maxCharsPerLine) {
      current = `${current} ${rawWord}`;
    } else {
      lines.push(current);
      current = rawWord;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Content-fitted height calculator — NO artificial 88px minimum height!
 * Boxes shrink cleanly to wrap their readable text and grow whenever text wraps.
 */
export function computeSingleNodeHeight(
  node: CausalNode,
  forceEvidenceBadge = false,
  extraLineCount = 0,
  nameOnly = false,
): number {
  const isDrug = node.nodeClass === 'drug';
  const isEndpoint = node.kind === 'endpoint' || node.nodeClass === 'endpoint';
  const nameMaxChars = isDrug ? 24 : 20;
  const subMaxChars = 28;
  const nameLines = wrapNodeText(node.name, nameMaxChars);

  if (isDrug) {
    const classLines = drugCardDetailLines(node.drugClass, node.site);
    return (
      BOX_PADDING_Y * 2 +
      nameLines.length * NAME_LINE_HEIGHT +
      2 +
      classLines.length * SECONDARY_LINE_HEIGHT +
      extraLineCount * (SECONDARY_LINE_HEIGHT + 1) +
      (extraLineCount > 0 ? 4 : 0)
    );
  }

  const unverifiedExtra = node.reviewStatus !== 'verified' || forceEvidenceBadge ? 14 : 0;
  const extraLinesHeight = extraLineCount > 0 ? 4 + extraLineCount * (SECONDARY_LINE_HEIGHT + 1) : 0;

  if (nameOnly) {
    return BOX_PADDING_Y * 2 + nameLines.length * NAME_LINE_HEIGHT + extraLinesHeight;
  }

  // Clinical endpoints: site only, NO abbreviation row!
  if (isEndpoint) {
    const classLines = wrapNodeText(node.site, 24);
    return (
      BOX_PADDING_Y * 2 +
      nameLines.length * NAME_LINE_HEIGHT +
      2 +
      classLines.length * SECONDARY_LINE_HEIGHT +
      unverifiedExtra +
      extraLinesHeight
    );
  }

  const classLabel = TARGET_CLASS_COLORS[node.nodeClass]?.label ?? node.nodeClass;
  const classLine = `${classLabel} · ${node.site}`;
  const classLines = wrapNodeText(classLine, subMaxChars);

  return (
    BOX_PADDING_Y * 2 +
    nameLines.length * NAME_LINE_HEIGHT +
    2 +
    SECONDARY_LINE_HEIGHT + // abbreviation ('—' if none)
    1 +
    classLines.length * SECONDARY_LINE_HEIGHT +
    unverifiedExtra +
    extraLinesHeight
  );
}

/**
 * Compact multi-tissue group box header height.
 */
export function computeGroupHeaderHeight(title: string): number {
  const titleLines = wrapNodeText(title, 24);
  return BOX_PADDING_Y + titleLines.length * NAME_LINE_HEIGHT + 2 + SECONDARY_LINE_HEIGHT + 5;
}

/**
 * Shared header for one drug identity shown in more than one Column 1 location.
 * Keeps the drug-card title, class line, and compact extra lines above the first section.
 */
export function computeDrugIdentityGroupHeaderHeight(
  title: string,
  drug: CausalNode,
  extraLineCount = 0,
): number {
  const headerH =
    BOX_PADDING_Y +
    wrapNodeText(title, 24).length * NAME_LINE_HEIGHT +
    2 +
    drugCardDetailLines(drug.drugClass, drug.site).length * SECONDARY_LINE_HEIGHT +
    5;
  const headerExtraH = extraLineCount > 0 ? 4 + extraLineCount * (SECONDARY_LINE_HEIGHT + 1) : 0;
  return headerH + headerExtraH;
}

/**
 * Compact individual tissue section height inside a multi-tissue group box.
 */
export function computeGroupMemberHeight(
  node: CausalNode,
  forceEvidenceBadge = false,
  sectionLabel?: string,
): number {
  const classLabel = TARGET_CLASS_COLORS[node.nodeClass]?.label ?? node.nodeClass;
  const classLine = sectionLabel ?? `${classLabel} · ${node.site}`;
  const classLines = wrapNodeText(classLine, 22);
  const unverifiedExtra = sectionLabel
    ? 0
    : node.reviewStatus !== 'verified' || forceEvidenceBadge
      ? 14
      : 0;
  return Math.max(
    GROUP_MEMBER_MIN_HEIGHT,
    7 + classLines.length * SECONDARY_LINE_HEIGHT + unverifiedExtra + 7,
  );
}

/**
 * Evenly distributes N connection points along a usable boundary span:
 *   - 1 edge: exact centre (1/2)
 *   - 2 edges: ~1/3 and 2/3 of usable boundary
 *   - 3 edges: ~1/4, 1/2, 3/4 of usable boundary
 */
function distributePortsAlongSide(count: number, start: number, span: number): number[] {
  if (count <= 0) return [];
  if (count === 1) return [start + span / 2];
  const cornerPad = Math.min(8, Math.max(4, span * 0.08));
  const usable = Math.max(8, span - cornerPad * 2);
  return Array.from(
    { length: count },
    (_, i) => start + cornerPad + ((i + 1) / (count + 1)) * usable,
  );
}

function requiredSpanForPortCount(count: number, cornerPad = 6, spacing = MIN_PORT_SPACING): number {
  if (count <= 1) return 0;
  return cornerPad * 2 + (count + 1) * spacing;
}

function roundCoord(v: number): number {
  return Math.round(v * 10) / 10;
}

function pointsToSvgPath(points: LayoutPoint[], bridges: LayoutEdgeBridge[] = []): string {
  if (points.length === 0) return '';
  if (bridges.length === 0) {
    return points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${roundCoord(p.x)} ${roundCoord(p.y)}`)
      .join(' ');
  }

  const cmds: string[] = [`M ${roundCoord(points[0].x)} ${roundCoord(points[0].y)}`];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (Math.abs(a.y - b.y) < 0.5) {
      const movingRight = b.x >= a.x;
      const minX = Math.min(a.x, b.x);
      const maxX = Math.max(a.x, b.x);
      const segBridges = bridges
        .filter((br) => Math.abs(br.y - a.y) < 0.6 && br.x > minX + 2 && br.x < maxX - 2)
        .sort((u, v) => (movingRight ? u.x - v.x : v.x - u.x));

      let cursorX = a.x;
      for (const br of segBridges) {
        const r = BRIDGE_RADIUS;
        if (movingRight) {
          const enterX = Math.max(cursorX + 0.5, br.x - r);
          const exitX = Math.min(b.x - 0.5, br.x + r);
          const actualR = Math.min(r, (exitX - enterX) / 2);
          if (actualR >= 2.2) {
            cmds.push(`L ${roundCoord(br.x - actualR)} ${roundCoord(a.y)}`);
            cmds.push(
              `A ${roundCoord(actualR)} ${roundCoord(actualR)} 0 0 1 ${roundCoord(br.x + actualR)} ${roundCoord(a.y)}`,
            );
            cursorX = br.x + actualR;
          }
        } else {
          const enterX = Math.min(cursorX - 0.5, br.x + r);
          const exitX = Math.max(b.x + 0.5, br.x - r);
          const actualR = Math.min(r, (enterX - exitX) / 2);
          if (actualR >= 2.2) {
            cmds.push(`L ${roundCoord(br.x + actualR)} ${roundCoord(a.y)}`);
            cmds.push(
              `A ${roundCoord(actualR)} ${roundCoord(actualR)} 0 0 0 ${roundCoord(br.x - actualR)} ${roundCoord(a.y)}`,
            );
            cursorX = br.x - actualR;
          }
        }
      }
    }
    cmds.push(`L ${roundCoord(b.x)} ${roundCoord(b.y)}`);
  }
  return cmds.join(' ');
}

function segmentIntersectsRect(
  p1: LayoutPoint,
  p2: LayoutPoint,
  rect: { x: number; y: number; width: number; height: number },
  pad = 1,
): boolean {
  const rx1 = rect.x - pad;
  const rx2 = rect.x + rect.width + pad;
  const ry1 = rect.y - pad;
  const ry2 = rect.y + rect.height + pad;

  if (Math.abs(p1.y - p2.y) < 0.5) {
    const y = p1.y;
    const minX = Math.min(p1.x, p2.x);
    const maxX = Math.max(p1.x, p2.x);
    return y > ry1 && y < ry2 && maxX > rx1 && minX < rx2;
  }
  if (Math.abs(p1.x - p2.x) < 0.5) {
    const x = p1.x;
    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);
    return x > rx1 && x < rx2 && maxY > ry1 && minY < ry2;
  }
  return false;
}

function pathHitsAnyOtherBox(
  points: LayoutPoint[],
  allBoxes: LayoutNodeBox[],
  excludeA: string,
  excludeB: string,
): boolean {
  for (let i = 0; i < points.length - 1; i++) {
    for (const rect of allBoxes) {
      if (rect.id === excludeA || rect.id === excludeB) continue;
      if (segmentIntersectsRect(points[i], points[i + 1], rect, 2)) {
        return true;
      }
    }
  }
  return false;
}

function simplifyCollinearPoints(pts: LayoutPoint[]): LayoutPoint[] {
  if (pts.length <= 2) return pts;
  const out: LayoutPoint[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    const curr = pts[i];
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) < 0.25) continue;
    if (out.length >= 2) {
      const p2 = out[out.length - 2];
      const sameX = Math.abs(p2.x - prev.x) < 0.3 && Math.abs(prev.x - curr.x) < 0.3;
      const sameY = Math.abs(p2.y - prev.y) < 0.3 && Math.abs(prev.y - curr.y) < 0.3;
      if (sameX || sameY) {
        out[out.length - 1] = curr;
        continue;
      }
    }
    out.push(curr);
  }
  return out;
}

function segmentsShareStroke(
  a1: LayoutPoint,
  a2: LayoutPoint,
  b1: LayoutPoint,
  b2: LayoutPoint,
  tolerance = 2.5,
): boolean {
  const aHoriz = Math.abs(a1.y - a2.y) < 0.5;
  const bHoriz = Math.abs(b1.y - b2.y) < 0.5;
  if (aHoriz && bHoriz) {
    if (Math.abs(a1.y - b1.y) >= tolerance) return false;
    const minA = Math.min(a1.x, a2.x);
    const maxA = Math.max(a1.x, a2.x);
    const minB = Math.min(b1.x, b2.x);
    const maxB = Math.max(b1.x, b2.x);
    return Math.min(maxA, maxB) - Math.max(minA, minB) > 2;
  }
  const aVert = Math.abs(a1.x - a2.x) < 0.5;
  const bVert = Math.abs(b1.x - b2.x) < 0.5;
  if (aVert && bVert) {
    if (Math.abs(a1.x - b1.x) >= tolerance) return false;
    const minA = Math.min(a1.y, a2.y);
    const maxA = Math.max(a1.y, a2.y);
    const minB = Math.min(b1.y, b2.y);
    const maxB = Math.max(b1.y, b2.y);
    return Math.min(maxA, maxB) - Math.max(minA, minB) > 2;
  }
  return false;
}

/**
 * Topologically orders boxes inside a single column so stacked causal chains
 * (e.g. Ang I -> Ang II -> AT1 -> Aldosterone -> MR, Natriuresis -> UO -> ECFV -> GFR)
 * flow naturally top-to-bottom while keeping barycenter proximity to left neighbors.
 */
function topoSortColumn(
  colBoxes: LayoutNodeBox[],
  intraEdges: CausalEdge[],
  nodeToBoxId: Map<string, string>,
  preferredY: Map<string, number>,
  bandMap?: Map<string, number>,
): LayoutNodeBox[] {
  const boxIds = new Set(colBoxes.map((b) => b.id));
  const boxById = new Map(colBoxes.map((b) => [b.id, b]));
  const inDeg = new Map<string, number>();
  const outAdj = new Map<string, string[]>();
  const inAdj = new Map<string, Set<string>>();

  colBoxes.forEach((b) => {
    inDeg.set(b.id, 0);
    outAdj.set(b.id, []);
    inAdj.set(b.id, new Set());
  });

  const seenPair = new Set<string>();
  intraEdges.forEach((e) => {
    const fb = nodeToBoxId.get(e.from);
    const tb = nodeToBoxId.get(e.to);
    if (!fb || !tb || fb === tb || !boxIds.has(fb) || !boxIds.has(tb)) return;
    const key = `${fb}->${tb}`;
    if (seenPair.has(key)) return;
    seenPair.add(key);
    outAdj.get(fb)!.push(tb);
    inAdj.get(tb)!.add(fb);
    inDeg.set(tb, (inDeg.get(tb) ?? 0) + 1);
  });

  // Enforce band compatibility with intra-column causal ordering when primary clustering is active
  const effectiveBand = new Map<string, number>();
  if (bandMap) {
    const primaryHere = new Set(colBoxes.filter((b) => bandMap.get(b.id) === 0).map((b) => b.id));
    // Ancestors of primary boxes cannot sit below primary; descendants of primary boxes cannot sit above primary
    const hasPrimaryDescendant = new Set<string>();
    const hasPrimaryAncestor = new Set<string>();

    const walkDown = (startId: string) => {
      const q = [...(outAdj.get(startId) ?? [])];
      while (q.length > 0) {
        const cur = q.shift()!;
        if (hasPrimaryAncestor.has(cur)) continue;
        hasPrimaryAncestor.add(cur);
        for (const nxt of outAdj.get(cur) ?? []) q.push(nxt);
      }
    };
    const walkUp = (startId: string) => {
      const q = Array.from(inAdj.get(startId) ?? []);
      while (q.length > 0) {
        const cur = q.shift()!;
        if (hasPrimaryDescendant.has(cur)) continue;
        hasPrimaryDescendant.add(cur);
        for (const prv of inAdj.get(cur) ?? []) q.push(prv);
      }
    };
    primaryHere.forEach((pid) => {
      walkDown(pid);
      walkUp(pid);
    });

    // Group remaining non-primary boxes into undirected intra-column components
    // so secondary chains (e.g. airway_sensory_nerve -> cough_reflex, vascular_tone -> svr -> bp)
    // are never torn apart across the -1 and +1 bands.
    const compBand = new Map<string, number>();
    const rawBand = new Map<string, number>();
    colBoxes.forEach((b) => {
      let band = bandMap.get(b.id) ?? 0;
      if (primaryHere.has(b.id)) {
        band = 0;
      } else if (hasPrimaryAncestor.has(b.id) && !hasPrimaryDescendant.has(b.id)) {
        band = Math.max(0, band === -1 ? 1 : band);
      } else if (hasPrimaryDescendant.has(b.id) && !hasPrimaryAncestor.has(b.id)) {
        band = Math.min(0, band === 1 ? -1 : band);
      }
      rawBand.set(b.id, band);
    });

    const visitedComp = new Set<string>();
    colBoxes.forEach((startBox) => {
      if (primaryHere.has(startBox.id) || visitedComp.has(startBox.id)) return;
      const comp: LayoutNodeBox[] = [];
      const q = [startBox.id];
      visitedComp.add(startBox.id);
      while (q.length > 0) {
        const cur = q.shift()!;
        const cb = boxById.get(cur);
        if (cb) comp.push(cb);
        const neighbors = [
          ...(outAdj.get(cur) ?? []),
          ...Array.from(inAdj.get(cur) ?? []),
        ];
        for (const nb of neighbors) {
          if (!primaryHere.has(nb) && !visitedComp.has(nb)) {
            visitedComp.add(nb);
            q.push(nb);
          }
        }
      }
      if (comp.length === 1) {
        compBand.set(comp[0].id, rawBand.get(comp[0].id) ?? 0);
        return;
      }
      const anyMustBelow = comp.some(
        (m) => hasPrimaryAncestor.has(m.id) && !hasPrimaryDescendant.has(m.id),
      );
      const anyMustAbove = comp.some(
        (m) => hasPrimaryDescendant.has(m.id) && !hasPrimaryAncestor.has(m.id),
      );
      if (anyMustBelow && !anyMustAbove) {
        comp.forEach((m) => compBand.set(m.id, 1));
      } else if (anyMustAbove && !anyMustBelow) {
        comp.forEach((m) => compBand.set(m.id, -1));
      } else if (!anyMustAbove && !anyMustBelow) {
        const sumB = comp.reduce((s, m) => s + (rawBand.get(m.id) ?? 0), 0);
        const chosen = sumB < 0 ? -1 : 1;
        comp.forEach((m) => compBand.set(m.id, chosen));
      } else {
        comp.forEach((m) => compBand.set(m.id, rawBand.get(m.id) ?? 0));
      }
    });

    colBoxes.forEach((b) => {
      effectiveBand.set(b.id, primaryHere.has(b.id) ? 0 : compBand.get(b.id) ?? rawBand.get(b.id) ?? 0);
    });
  }

  const ready: LayoutNodeBox[] = colBoxes.filter((b) => (inDeg.get(b.id) ?? 0) === 0);
  const ordered: LayoutNodeBox[] = [];
  const used = new Set<string>();
  let lastPlacedId: string | null = null;

  const effectivePref = (b: LayoutNodeBox): number => {
    const base = preferredY.get(b.id) ?? 0;
    const bandOffset = (effectiveBand.get(b.id) ?? 0) * 25000;
    const chainBonus = lastPlacedId && inAdj.get(b.id)?.has(lastPlacedId) ? -450 : 0;
    return bandOffset + base + chainBonus;
  };

  const cmp = (a: LayoutNodeBox, b: LayoutNodeBox) => {
    const pa = effectivePref(a);
    const pb = effectivePref(b);
    if (Math.abs(pa - pb) > 1) return pa - pb;
    return a.title.localeCompare(b.title);
  };

  while (ready.length > 0) {
    ready.sort(cmp);
    const next = ready.shift()!;
    used.add(next.id);
    ordered.push(next);
    lastPlacedId = next.id;
    for (const vId of outAdj.get(next.id) ?? []) {
      const rem = (inDeg.get(vId) ?? 1) - 1;
      inDeg.set(vId, rem);
      if (rem === 0) {
        const vb = boxById.get(vId);
        if (vb && !used.has(vb.id)) ready.push(vb);
      }
    }
  }

  if (ordered.length < colBoxes.length) {
    const rest = colBoxes.filter((b) => !used.has(b.id)).sort(cmp);
    ordered.push(...rest);
  }
  return ordered;
}

export function buildOrthogonalLayout(options: LayoutOptions): LayoutGraph {
  const { nodes, edges } = options;
  if (nodes.length === 0) {
    return {
      width: 900,
      height: 360,
      titleY: 28,
      contentTopY: TITLE_HEIGHT,
      legendY: 240,
      boxes: [],
      edges: [],
      nodeToBox: {},
      layerHeaders: [],
      error: null,
      validationIssues: [],
    };
  }

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const nodeRanks = new Map<string, number>();
  nodes.forEach((n) => {
    const displayLayer = options.displayLayerByNodeId?.[n.id];
    nodeRanks.set(n.id, displayLayer ?? assignFiveColumnIndex(n));
  });
  const usesColumnZero = nodes.some(
    (n) => options.displayLayerByNodeId?.[n.id] === 0 && n.nodeClass !== 'drug',
  );
  const columnCount = usesColumnZero ? 6 : 5;
  const lastLayer = columnCount - 1;
  const leftwardIds = new Set(options.leftwardEdgeIds ?? []);
  const deckPairs = options.deckPairs ?? [];

  // 1. Build compact single boxes & partitioned multi-tissue group boxes
  const boxMap = new Map<string, LayoutNodeBox>();
  const nodeToBoxId = new Map<string, string>();
  const groupedByKey = new Map<string, CausalNode[]>();
  const singles: CausalNode[] = [];
  const groupMetaByNodeId = new Map<
    string,
    { groupKey: string; groupName: string; groupAbbreviation?: string; groupOrder: number; sectionLabel?: string }
  >();

  nodes.forEach((n) => {
    const displayGroup = options.displayGroups?.[n.id];
    const groupKey = displayGroup?.groupKey ?? n.groupKey;
    if (displayGroup) groupMetaByNodeId.set(n.id, displayGroup);
    if (groupKey) {
      const list = groupedByKey.get(groupKey) ?? [];
      list.push(n);
      groupedByKey.set(groupKey, list);
    } else {
      singles.push(n);
    }
  });

  singles.forEach((n) => {
    const h = computeSingleNodeHeight(
      n,
      Boolean(options.extraBadgeNodeIds?.has(n.id)),
      options.extraLineCounts?.[n.id] ?? 0,
      (nodeRanks.get(n.id) ?? 1) === 0 && n.nodeClass !== 'drug',
    );
    const box: LayoutNodeBox = {
      id: `box:${n.id}`,
      isGroup: false,
      title: n.name,
      abbreviation: n.abbreviation,
      x: 0,
      y: 0,
      width: BOX_WIDTH,
      height: h,
      layer: nodeRanks.get(n.id) ?? 1,
      members: [{ nodeId: n.id, node: n, yOffset: 0, height: h }],
    };
    boxMap.set(box.id, box);
    nodeToBoxId.set(n.id, box.id);
  });

  groupedByKey.forEach((members, groupKey) => {
    if (members.length === 1) {
      const n = members[0];
      const h = computeSingleNodeHeight(
        n,
        Boolean(options.extraBadgeNodeIds?.has(n.id)),
        options.extraLineCounts?.[n.id] ?? 0,
        (nodeRanks.get(n.id) ?? 1) === 0 && n.nodeClass !== 'drug',
      );
      const box: LayoutNodeBox = {
        id: `box:${n.id}`,
        isGroup: false,
        groupKey,
        title: n.name,
        abbreviation: n.abbreviation,
        x: 0,
        y: 0,
        width: BOX_WIDTH,
        height: h,
        layer: nodeRanks.get(n.id) ?? 1,
        members: [{ nodeId: n.id, node: n, yOffset: 0, height: h }],
      };
      boxMap.set(box.id, box);
      nodeToBoxId.set(n.id, box.id);
      return;
    }

    const sorted = [...members].sort((a, b) => {
      const orderA = groupMetaByNodeId.get(a.id)?.groupOrder ?? a.groupOrder ?? 0;
      const orderB = groupMetaByNodeId.get(b.id)?.groupOrder ?? b.groupOrder ?? 0;
      return orderA - orderB;
    });
    const layer = sorted[0] ? (nodeRanks.get(sorted[0].id) ?? assignFiveColumnIndex(sorted[0])) : 1;
    const title =
      groupMetaByNodeId.get(sorted[0].id)?.groupName ?? sorted[0].groupName ?? sorted[0].name;
    const drugMember = sorted.find((member) => member.nodeClass === 'drug');
    const headerH = drugMember
      ? computeDrugIdentityGroupHeaderHeight(
          title,
          drugMember,
          options.extraLineCounts?.[drugMember.id] ?? 0,
        )
      : computeGroupHeaderHeight(title);

    let yOffset = headerH;
    const builtMembers = sorted.map((m) => {
      const sectionLabel = groupMetaByNodeId.get(m.id)?.sectionLabel;
      const mh = computeGroupMemberHeight(
        m,
        Boolean(options.extraBadgeNodeIds?.has(m.id)),
        sectionLabel,
      );
      const entry = { nodeId: m.id, node: m, yOffset, height: mh, sectionLabel };
      yOffset += mh;
      return entry;
    });

    const boxId = `group:${groupKey}`;
    const box: LayoutNodeBox = {
      id: boxId,
      isGroup: true,
      groupKey,
      title,
      abbreviation:
        groupMetaByNodeId.get(sorted[0].id)?.groupAbbreviation ??
        sorted[0].groupAbbreviation ??
        sorted[0].abbreviation,
      x: 0,
      y: 0,
      width: BOX_WIDTH,
      height: yOffset,
      layer,
      members: builtMembers,
    };
    boxMap.set(boxId, box);
    sorted.forEach((m) => nodeToBoxId.set(m.id, boxId));
  });

  // 2. Partition into display columns. Five columns by default; Column 0 adds a sixth.
  const boxesByLayer = new Map<number, LayoutNodeBox[]>();
  for (let l = 0; l < columnCount; l++) boxesByLayer.set(l, []);
  boxMap.forEach((box) => {
    const col = Math.min(lastLayer, Math.max(0, box.layer));
    box.layer = col;
    boxesByLayer.get(col)!.push(box);
  });

  const validEdges = edges.filter((e) => nodeMap.has(e.from) && nodeMap.has(e.to));
  const forwardEdges = validEdges.filter((e) => !e.isFeedback);
  const feedbackEdges = validEdges.filter((e) => e.isFeedback);

  // 2b. Trace upstream pathways from Primary Endpoint (cycle-safe; never hardcodes drugs/nodes)
  const hasValidPrimary = Boolean(
    options.primaryEndpointId && nodeMap.has(options.primaryEndpointId),
  );
  const primaryNodeIds = new Set<string>();
  const primaryBoxIds = new Set<string>();

  if (hasValidPrimary && options.primaryEndpointId) {
    const pid = options.primaryEndpointId;
    const fwdVisited = new Set<string>([pid]);
    const fwdQueue: string[] = [pid];
    while (fwdQueue.length > 0) {
      const cur = fwdQueue.shift()!;
      for (const e of validEdges) {
        if (e.isFeedback || e.to !== cur) continue;
        if (!fwdVisited.has(e.from)) {
          fwdVisited.add(e.from);
          fwdQueue.push(e.from);
        }
      }
    }
    const fwdReachesDrug = Array.from(fwdVisited).some(
      (id) => nodeMap.get(id)?.nodeClass === 'drug',
    );
    if (fwdReachesDrug) {
      fwdVisited.forEach((id) => primaryNodeIds.add(id));
    } else {
      // Include feedback cycles cleanly (e.g. baroreflex-mediated primary endpoints) with visited guard
      const allVisited = new Set<string>([pid]);
      const allQueue: string[] = [pid];
      while (allQueue.length > 0) {
        const cur = allQueue.shift()!;
        for (const e of validEdges) {
          if (e.to !== cur) continue;
          if (!allVisited.has(e.from)) {
            allVisited.add(e.from);
            allQueue.push(e.from);
          }
        }
      }
      allVisited.forEach((id) => primaryNodeIds.add(id));
    }

    boxMap.forEach((box) => {
      if (box.members.some((m) => primaryNodeIds.has(m.nodeId))) {
        primaryBoxIds.add(box.id);
      }
    });
  }

  const crossColForward: CausalEdge[] = [];
  const crossColLeftward: CausalEdge[] = [];
  const sameColForward: CausalEdge[] = [];
  const reverseForward: CausalEdge[] = [];

  forwardEdges.forEach((e) => {
    const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
    const isLeftward =
      leftwardIds.has(e.id) || (fBox.layer === tBox.layer + 1 && tBox.layer === 0 && fBox.layer === 1);
    if (isLeftward && fBox.layer > tBox.layer) crossColLeftward.push(e);
    else if (fBox.layer < tBox.layer) crossColForward.push(e);
    else if (fBox.layer === tBox.layer) sameColForward.push(e);
    else reverseForward.push(e);
  });

  const pathwayNodeCount = nodes.filter((n) => Boolean(n.pathwayGroup)).length;
  const pathwayGrouped =
    deckPairs.length === 0 &&
    leftwardIds.size === 0 &&
    pathwayNodeCount >= 8 &&
    pathwayNodeCount >= nodes.length * 0.5;
  const laneSpacingX = pathwayGrouped ? 40 : LANE_SPACING_X;
  const pathwayTrackGap = 56;

  const sameColFeedbackEdges: CausalEdge[] = [];
  const crossColFeedbackEdges: CausalEdge[] = [];
  feedbackEdges.forEach((e) => {
    const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
    if (fBox.layer === tBox.layer) sameColFeedbackEdges.push(e);
    else crossColFeedbackEdges.push(e);
  });

  // Order boxes vertically inside each column before side assignment, centering, & port sizing
  const columnHeaderY = TITLE_HEIGHT + 8;
  const draftSingleColumnY = (l: number, topY = columnHeaderY + COLUMN_HEADER_HEIGHT + 40) => {
    const list = boxesByLayer.get(l) ?? [];
    let y = topY;
    list.forEach((box) => {
      box.y = y;
      y += box.height + BOX_GAP_Y;
    });
  };

  const draftLayoutColumnYs = () => {
    for (let l = 0; l < columnCount; l++) draftSingleColumnY(l);
  };

  const approxMemberCenterY = (nodeId: string): number => {
    const boxId = nodeToBoxId.get(nodeId);
    const box = boxId ? boxMap.get(boxId) : undefined;
    if (!box) return 0;
    const member = box.members.find((m) => m.nodeId === nodeId);
    if (!member) return box.y + box.height / 2;
    return box.y + member.yOffset + member.height / 2;
  };

  const computePreferredY = (
    b: LayoutNodeBox,
    dir: 'left' | 'right' | 'both',
    rightWeight = 0.65,
  ): number => {
    const leftNeighbors = [
      ...crossColForward.filter((e) => nodeToBoxId.get(e.to) === b.id),
      ...crossColLeftward.filter((e) => nodeToBoxId.get(e.from) === b.id),
    ];
    const rightNeighbors = [
      ...crossColForward.filter((e) => nodeToBoxId.get(e.from) === b.id),
      ...crossColLeftward.filter((e) => nodeToBoxId.get(e.to) === b.id),
    ];

    // Use member-level Y offsets so multi-tissue targets pull branches to their actual tissue section
    const meanCross = (list: CausalEdge[], useFrom: boolean): number | null => {
      if (list.length === 0) return null;
      const values = list.map((e) => {
        const otherY = approxMemberCenterY(useFrom ? e.from : e.to);
        const selfId = useFrom ? e.to : e.from;
        const selfMember = b.members.find((m) => m.nodeId === selfId);
        const selfOffset = selfMember ? selfMember.yOffset + selfMember.height / 2 - b.height / 2 : 0;
        return otherY - selfOffset;
      });
      return values.reduce((sum, y) => sum + y, 0) / values.length;
    };

    const reverseNeighborY = (): number | null => {
      const ys: number[] = [];
      reverseForward.forEach((e) => {
        const fromBox = nodeToBoxId.get(e.from);
        const toBox = nodeToBoxId.get(e.to);
        if (fromBox === b.id) ys.push(approxMemberCenterY(e.to));
        else if (toBox === b.id) ys.push(approxMemberCenterY(e.from));
      });
      if (ys.length === 0) return null;
      return ys.reduce((sum, y) => sum + y, 0) / ys.length;
    };
    const blendReverse = (base: number | null): number | null => {
      const reverseY = pathwayGrouped ? reverseNeighborY() : null;
      if (base === null) return reverseY;
      if (reverseY === null) return base;
      return base * 0.62 + reverseY * 0.38;
    };

    if (dir === 'both') {
      const lm = meanCross(leftNeighbors, true);
      const rm = meanCross(rightNeighbors, false);
      if (lm !== null && rm !== null) return blendReverse(lm * (1 - rightWeight) + rm * rightWeight) ?? lm;
      if (rm !== null) return blendReverse(rm) ?? rm;
      if (lm !== null) return blendReverse(lm) ?? lm;
    } else {
      const neighbors = dir === 'left' ? leftNeighbors : rightNeighbors;
      const m = meanCross(neighbors, dir === 'left');
      if (m !== null) return blendReverse(m) ?? m;
    }
    const reverseOnly = pathwayGrouped ? reverseNeighborY() : null;
    if (reverseOnly !== null) return reverseOnly;

    const sameNeighbors =
      dir === 'left'
        ? sameColForward.filter((e) => nodeToBoxId.get(e.to) === b.id)
        : sameColForward.filter((e) => nodeToBoxId.get(e.from) === b.id);
    if (sameNeighbors.length > 0) {
      const sum = sameNeighbors.reduce((acc, e) => {
        const otherId = dir === 'left' ? e.from : e.to;
        return acc + approxMemberCenterY(otherId);
      }, 0);
      return sum / sameNeighbors.length;
    }
    const fbNeighbors = feedbackEdges.filter(
      (e) => nodeToBoxId.get(e.from) === b.id || nodeToBoxId.get(e.to) === b.id,
    );
    if (fbNeighbors.length > 0) {
      const sum = fbNeighbors.reduce((acc, e) => {
        const fbId = nodeToBoxId.get(e.from)!;
        const otherId = fbId === b.id ? e.to : e.from;
        return acc + approxMemberCenterY(otherId);
      }, 0);
      return sum / fbNeighbors.length;
    }
    return b.y + b.height / 2;
  };

  const buildBandMapForColumn = (
    list: LayoutNodeBox[],
    pref: Map<string, number>,
  ): Map<string, number> | undefined => {
    if (primaryBoxIds.size === 0) return undefined;
    const primaryInCol = list.filter((b) => primaryBoxIds.has(b.id));
    if (primaryInCol.length === 0) return undefined;
    const primaryMeanPref =
      primaryInCol.reduce((s, b) => s + (pref.get(b.id) ?? b.y + b.height / 2), 0) /
      primaryInCol.length;
    const map = new Map<string, number>();
    list.forEach((b) => {
      if (primaryBoxIds.has(b.id)) {
        map.set(b.id, 0);
      } else {
        const py = pref.get(b.id) ?? b.y + b.height / 2;
        map.set(b.id, py < primaryMeanPref - 1 ? -1 : 1);
      }
    });
    return map;
  };

  for (let l = 0; l < columnCount; l++) {
    (boxesByLayer.get(l) ?? []).sort((a, b) => {
      const ap = primaryBoxIds.has(a.id) ? 0 : 1;
      const bp = primaryBoxIds.has(b.id) ? 0 : 1;
      if (ap !== bp) return ap - bp;
      return a.title.localeCompare(b.title);
    });
  }
  draftLayoutColumnYs();

  for (let sweep = 0; sweep < 6; sweep++) {
    const isLeftToRight = sweep % 2 === 0;
    const dir: 'left' | 'right' = isLeftToRight ? 'left' : 'right';
    const startL = isLeftToRight ? 0 : lastLayer;
    const endL = isLeftToRight ? columnCount : -1;
    const stepL = isLeftToRight ? 1 : -1;

    for (let l = startL; l !== endL; l += stepL) {
      const list = boxesByLayer.get(l) ?? [];
      const pref = new Map<string, number>();
      const bandPref = new Map<string, number>();
      list.forEach((b) => {
        pref.set(b.id, computePreferredY(b, dir));
        bandPref.set(b.id, computePreferredY(b, 'both', 0.5));
      });
      const bandMap = buildBandMapForColumn(list, bandPref);
      boxesByLayer.set(l, topoSortColumn(list, sameColForward, nodeToBoxId, pref, bandMap));
      draftSingleColumnY(l);
    }
  }

  // Final left-to-right pass so downstream columns (especially Col 5 Endpoints) align cleanly to final parents
  for (let l = 0; l < columnCount; l++) {
    const list = boxesByLayer.get(l) ?? [];
    const pref = new Map<string, number>();
    const bandPref = new Map<string, number>();
    list.forEach((b) => {
      pref.set(b.id, computePreferredY(b, 'left'));
      bandPref.set(b.id, computePreferredY(b, 'both', 0.5));
    });
    const bandMap = buildBandMapForColumn(list, bandPref);
    boxesByLayer.set(l, topoSortColumn(list, sameColForward, nodeToBoxId, pref, bandMap));
    draftSingleColumnY(l);
  }

  if (deckPairs.length > 0) {
    boxesByLayer.forEach((list, layer) => {
      const next = [...list];
      deckPairs.forEach((pair) => {
        const upperBoxId = nodeToBoxId.get(pair.upperId);
        const lowerBoxId = nodeToBoxId.get(pair.lowerId);
        if (!upperBoxId || !lowerBoxId) return;
        const upperIdx = next.findIndex((box) => box.id === upperBoxId);
        const lowerIdx = next.findIndex((box) => box.id === lowerBoxId);
        if (upperIdx < 0 || lowerIdx < 0) return;
        const [lowerBox] = next.splice(lowerIdx, 1);
        const insertAt = next.findIndex((box) => box.id === upperBoxId) + 1;
        next.splice(insertAt, 0, lowerBox);
      });
      boxesByLayer.set(layer, next);
      draftSingleColumnY(layer);
    });

    // Deck order changes Column 1 neighbours, so later columns must be sorted again.
    // Otherwise a lower-deck target can stay above an upper drug's Column 2 target.
    for (let pass = 0; pass < 2; pass++) {
      for (let l = 2; l < columnCount; l++) {
        const list = boxesByLayer.get(l) ?? [];
        const pref = new Map<string, number>();
        const bandPref = new Map<string, number>();
        list.forEach((b) => {
          pref.set(b.id, computePreferredY(b, 'left'));
          bandPref.set(b.id, computePreferredY(b, 'both', 0.5));
        });
        const bandMap = buildBandMapForColumn(list, bandPref);
        boxesByLayer.set(l, topoSortColumn(list, sameColForward, nodeToBoxId, pref, bandMap));
        draftSingleColumnY(l);
      }
    }
  }

  const reorderPathwayColumns = (): boolean => {
    if (!pathwayGrouped) return false;
    let changed = false;
    for (let l = 0; l < columnCount; l++) {
      const list = boxesByLayer.get(l) ?? [];
      const before = list.map((b) => b.id).join('|');
      const pref = new Map<string, number>();
      const bandPref = new Map<string, number>();
      list.forEach((b) => {
        const preferred = computePreferredY(b, 'both', 0.5);
        pref.set(b.id, preferred);
        bandPref.set(b.id, preferred);
      });
      const bandMap = buildBandMapForColumn(list, bandPref);
      const next = topoSortColumn(list, sameColForward, nodeToBoxId, pref, bandMap);
      if (next.map((b) => b.id).join('|') !== before) changed = true;
      boxesByLayer.set(l, next);
    }
    return changed;
  };
  const boxRowIdx = new Map<string, number>();
  for (let l = 0; l < columnCount; l++) {
    (boxesByLayer.get(l) ?? []).forEach((b, idx) => boxRowIdx.set(b.id, idx));
  }

  // Dynamically assign cross-column feedback edges to shorter outer bus (top vs bottom)
  // using normalized vertical position inside columns to avoid long U-turns across the graph!
  const topFeedbackEdges: CausalEdge[] = [];
  const bottomFeedbackEdges: CausalEdge[] = [];
  crossColFeedbackEdges.forEach((e) => {
    const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
    const fLen = Math.max(1, (boxesByLayer.get(fBox.layer)?.length ?? 1) - 1);
    const tLen = Math.max(1, (boxesByLayer.get(tBox.layer)?.length ?? 1) - 1);
    const normAvg =
      ((boxRowIdx.get(fBox.id) ?? 0) / fLen + (boxRowIdx.get(tBox.id) ?? 0) / tLen) / 2;
    if (normAvg <= 0.55) {
      topFeedbackEdges.push(e);
    } else {
      bottomFeedbackEdges.push(e);
    }
  });
  if (!pathwayGrouped) reverseForward.forEach((e) => bottomFeedbackEdges.push(e));

  const topBusReserve =
    topFeedbackEdges.length > 0 ? topFeedbackEdges.length * FEEDBACK_LANE_GAP + 28 : 16;
  const bottomBusReserve =
    bottomFeedbackEdges.length > 0 ? bottomFeedbackEdges.length * FEEDBACK_LANE_GAP + 30 : 22;
  const nodeStartY = columnHeaderY + COLUMN_HEADER_HEIGHT + topBusReserve + 8;

  // 3. Classify same-column edges and assign consistent (fromSide, toSide) per Requirement 3:
  //    Left = incoming from preceding col; Right = outgoing to later col;
  //    Top = incoming from node above in same col; Bottom = outgoing to node below in same col.
  const directStackEdges: CausalEdge[] = [];
  const sameColBottomTopSkipEdges: CausalEdge[] = [];
  const fallbackSideSameColEdges: CausalEdge[] = [];
  const routingExceptions: string[] = [];

  // Reverse non-feedback edges, such as a column-4 product acting on a column-2 target,
  // leave the left side and enter the right side, then travel a lane beside those cards.


  sameColForward.forEach((e) => {
    const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
    const fRow = boxRowIdx.get(fBox.id) ?? -1;
    const tRow = boxRowIdx.get(tBox.id) ?? -1;
    const fBottomValid = !fBox.isGroup || fBox.members[fBox.members.length - 1].nodeId === e.from;
    const tTopValid = !tBox.isGroup || tBox.members[0].nodeId === e.to;

    if (fBox.id !== tBox.id && fRow >= 0 && tRow > fRow && fBottomValid && tTopValid) {
      if (tRow === fRow + 1) {
        directStackEdges.push(e);
      } else {
        sameColBottomTopSkipEdges.push(e);
      }
    } else {
      fallbackSideSameColEdges.push(e);
      routingExceptions.push(`Same-column connection ${e.id} is restricted by multi-tissue blocks or sequence, unable to use top-out bottom-in`);
    }
  });

  const edgeSides = new Map<string, { fromSide: NodeSide; toSide: NodeSide }>();
  const nodeSideCounts = new Map<string, Record<NodeSide, number>>();
  const incSide = (nodeId: string, side: NodeSide) => {
    let rec = nodeSideCounts.get(nodeId);
    if (!rec) {
      rec = { left: 0, right: 0, top: 0, bottom: 0 };
      nodeSideCounts.set(nodeId, rec);
    }
    rec[side] += 1;
  };
  const getSideCount = (nodeId: string, side: NodeSide): number =>
    nodeSideCounts.get(nodeId)?.[side] ?? 0;

  // 3a. Cross-column forward edges: right -> left
  crossColForward.forEach((e) => {
    edgeSides.set(e.id, { fromSide: 'right', toSide: 'left' });
    incSide(e.from, 'right');
    incSide(e.to, 'left');
  });

  // 3a-left. Metabolism edges from Column 1 leftward to Column 0: left -> right
  crossColLeftward.forEach((e) => {
    edgeSides.set(e.id, { fromSide: 'left', toSide: 'right' });
    incSide(e.from, 'left');
    incSide(e.to, 'right');
  });

  if (pathwayGrouped) {
    reverseForward.forEach((e) => {
      edgeSides.set(e.id, { fromSide: 'left', toSide: 'right' });
      incSide(e.from, 'left');
      incSide(e.to, 'right');
    });
  }

  // 3b. Adjacent stacked same-column edges: bottom -> top
  directStackEdges.forEach((e) => {
    edgeSides.set(e.id, { fromSide: 'bottom', toSide: 'top' });
    incSide(e.from, 'bottom');
    incSide(e.to, 'top');
  });

  // 3c. Non-adjacent same-column forward edges ALSO use bottom -> top ports, while choosing
  //     a balanced left/right vertical corridor rail between columns!
  const leftGutterEdgesByLayer = new Map<number, CausalEdge[]>();
  const rightGutterEdgesByLayer = new Map<number, CausalEdge[]>();
  const gutterSideByEdgeId = new Map<string, 'left' | 'right'>();

  const allLocalCorridorEdges = [
    ...sameColBottomTopSkipEdges,
    ...fallbackSideSameColEdges,
    ...sameColFeedbackEdges,
  ];
  const refreshLocalCorridorEdges = () => {
    allLocalCorridorEdges.splice(
      0,
      allLocalCorridorEdges.length,
      ...sameColBottomTopSkipEdges,
      ...fallbackSideSameColEdges,
      ...sameColFeedbackEdges,
    );
  };
  const sortedCorridorForAssignment = [...allLocalCorridorEdges].sort((a, b) => {
    const fa = boxRowIdx.get(nodeToBoxId.get(a.from)!) ?? 0;
    const ta = boxRowIdx.get(nodeToBoxId.get(a.to)!) ?? 0;
    const fb = boxRowIdx.get(nodeToBoxId.get(b.from)!) ?? 0;
    const tb = boxRowIdx.get(nodeToBoxId.get(b.to)!) ?? 0;
    const spanA = Math.abs(ta - fa);
    const spanB = Math.abs(tb - fb);
    if (spanA !== spanB) return spanB - spanA;
    return a.id.localeCompare(b.id);
  });

  const isBottomTopSkipSet = new Set(sameColBottomTopSkipEdges.map((e) => e.id));

  sortedCorridorForAssignment.forEach((e) => {
    const layer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
    const leftLoad = (leftGutterEdgesByLayer.get(layer) ?? []).length;
    const rightLoad = (rightGutterEdgesByLayer.get(layer) ?? []).length;

    const usesSidePort = !isBottomTopSkipSet.has(e.id);
    const leftPortConflict = usesSidePort
      ? getSideCount(e.from, 'left') * 2.5 + getSideCount(e.to, 'left') * 3.0
      : 0;
    const rightPortConflict = usesSidePort
      ? getSideCount(e.from, 'right') * 2.5 + getSideCount(e.to, 'right') * 3.0
      : 0;

    const leftScore = leftLoad * 2.2 + leftPortConflict + (layer === 0 ? 4 : 0);
    const rightScore = rightLoad * 2.2 + rightPortConflict;

    const chosen: 'left' | 'right' =
      pathwayGrouped && isBottomTopSkipSet.has(e.id)
        ? ((rightGutterEdgesByLayer.get(layer)?.length ?? 0) <= (leftGutterEdgesByLayer.get(layer)?.length ?? 0) ? 'right' : 'left')
        : leftScore < rightScore ? 'left' : 'right';
    gutterSideByEdgeId.set(e.id, chosen);
    if (chosen === 'left') {
      const list = leftGutterEdgesByLayer.get(layer) ?? [];
      list.push(e);
      leftGutterEdgesByLayer.set(layer, list);
    } else {
      const list = rightGutterEdgesByLayer.get(layer) ?? [];
      list.push(e);
      rightGutterEdgesByLayer.set(layer, list);
    }

    if (isBottomTopSkipSet.has(e.id)) {
      edgeSides.set(e.id, { fromSide: 'bottom', toSide: 'top' });
      incSide(e.from, 'bottom');
      incSide(e.to, 'top');
    } else {
      edgeSides.set(e.id, { fromSide: chosen, toSide: chosen });
      incSide(e.from, chosen);
      incSide(e.to, chosen);
    }
  });

  // 3d. Cross-column feedback & reverse edges: register in exact same unified side counters!
  const bypassEdges = [...topFeedbackEdges, ...bottomFeedbackEdges];
  bypassEdges.forEach((e) => {
    const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
    const tColList = boxesByLayer.get(tBox.layer) ?? [];
    const tRow = boxRowIdx.get(tBox.id) ?? -1;
    const isBottomMostTarget = !tBox.isGroup && tRow === tColList.length - 1;
    const isTopMostTarget = !tBox.isGroup && tRow === 0;
    const isBottomLane = bottomFeedbackEdges.includes(e);

    let fromSide: NodeSide;
    if (fBox.layer > tBox.layer) {
      const leftCost = getSideCount(e.from, 'left') * 2;
      const rightCost = getSideCount(e.from, 'right') * 2 + 0.5;
      fromSide = leftCost <= rightCost ? 'left' : 'right';
    } else {
      fromSide = getSideCount(e.from, 'right') <= getSideCount(e.from, 'left') ? 'right' : 'left';
    }

    let toSide: NodeSide;
    if (!tBox.isGroup && isBottomLane && isBottomMostTarget && getSideCount(e.to, 'bottom') === 0) {
      toSide = 'bottom';
    } else if (!tBox.isGroup && !isBottomLane && isTopMostTarget && getSideCount(e.to, 'top') === 0) {
      toSide = 'top';
    } else if (fBox.layer > tBox.layer) {
      const leftCost = getSideCount(e.to, 'left') * 2;
      const rightCost = getSideCount(e.to, 'right') * 2 + 0.5;
      toSide = leftCost <= rightCost ? 'left' : 'right';
    } else {
      toSide = getSideCount(e.to, 'left') <= getSideCount(e.to, 'right') ? 'left' : 'right';
    }

    edgeSides.set(e.id, { fromSide, toSide });
    incSide(e.from, fromSide);
    incSide(e.to, toSide);
  });

  // 4. Expand single boxes or individual multi-tissue sections if needed for clean port separation
  boxMap.forEach((box) => {
    if (!box.isGroup) {
      const m = box.members[0];
      const counts = nodeSideCounts.get(m.nodeId);
      const maxLR = counts ? Math.max(counts.left, counts.right) : 0;
      const leftwardPorts = crossColLeftward.some((edge) => edge.from === m.nodeId || edge.to === m.nodeId);
      const spacing = leftwardPorts && maxLR >= 2 ? 22 : MIN_PORT_SPACING;
      const expandedH = Math.max(box.height, requiredSpanForPortCount(maxLR, 8, spacing));
      box.height = expandedH;
      m.height = expandedH;
    } else {
      const drugMember = box.members.find((member) => member.node.nodeClass === 'drug');
      const headerH = drugMember
        ? computeDrugIdentityGroupHeaderHeight(
            box.title,
            drugMember.node,
            options.extraLineCounts?.[drugMember.nodeId] ?? 0,
          )
        : computeGroupHeaderHeight(box.title);
      let yOff = headerH;
      box.members.forEach((m) => {
        const counts = nodeSideCounts.get(m.nodeId);
        const maxLR = counts ? Math.max(counts.left, counts.right) : 0;
        const leftwardPorts = crossColLeftward.some((edge) => edge.from === m.nodeId || edge.to === m.nodeId);
        const spacing = leftwardPorts && maxLR >= 2 ? 22 : MIN_PORT_SPACING;
        m.height = Math.max(m.height, requiredSpanForPortCount(maxLR, 8, spacing));
        m.yOffset = yOff;
        yOff += m.height;
      });
      box.height = yOff;
    }
  });

  // 5. Compute column X positions with DISJOINT corridors:
  //    [Col l] -> [Right Gutter l + Right FB Risers l] -> [Cross Lanes l->l+1] -> [Left Gutter l+1 + Left FB Risers l+1] -> [Col l+1]
  const crossCountByGap = new Map<number, number>();
  crossColForward.forEach((e) => {
    const fLayer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
    const tLayer = boxMap.get(nodeToBoxId.get(e.to)!)!.layer;
    crossCountByGap.set(fLayer, (crossCountByGap.get(fLayer) ?? 0) + 1);
    if (tLayer - fLayer > 1) {
      crossCountByGap.set(tLayer - 1, (crossCountByGap.get(tLayer - 1) ?? 0) + 1);
    }
  });

  const leftFbCountByLayer = new Map<number, number>();
  const rightFbCountByLayer = new Map<number, number>();
  bypassEdges.forEach((e) => {
    const sides = edgeSides.get(e.id)!;
    const fLayer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
    const tLayer = boxMap.get(nodeToBoxId.get(e.to)!)!.layer;
    if (sides.fromSide === 'left') {
      leftFbCountByLayer.set(fLayer, (leftFbCountByLayer.get(fLayer) ?? 0) + 1);
    } else if (sides.fromSide === 'right') {
      rightFbCountByLayer.set(fLayer, (rightFbCountByLayer.get(fLayer) ?? 0) + 1);
    }
    if (sides.toSide === 'left') {
      leftFbCountByLayer.set(tLayer, (leftFbCountByLayer.get(tLayer) ?? 0) + 1);
    } else if (sides.toSide === 'right') {
      rightFbCountByLayer.set(tLayer, (rightFbCountByLayer.get(tLayer) ?? 0) + 1);
    }
  });

  const rightGutterWidth: number[] = [];
  const leftGutterWidth: number[] = [];
  const gapCrossStartX: number[] = [];
  const gapCrossEndX: number[] = [];
  const reverseLaneStartX: number[] = [];
  const colXs: number[] = [];

  const layoutColumns = () => {
    const leftMarginReserve =
      (leftGutterEdgesByLayer.get(0)?.length ?? 0) + (leftFbCountByLayer.get(0) ?? 0) > 0
        ? GUTTER_CLEAR_OFFSET_X +
          ((leftGutterEdgesByLayer.get(0)?.length ?? 0) + (leftFbCountByLayer.get(0) ?? 0)) *
            laneSpacingX
        : 0;
    let cursorX = CANVAS_PAD_X + leftMarginReserve;

    for (let l = 0; l < columnCount; l++) {
      colXs[l] = cursorX;
      const rGutterCount =
        (rightGutterEdgesByLayer.get(l)?.length ?? 0) + (rightFbCountByLayer.get(l) ?? 0);
      const rW = rGutterCount > 0 ? GUTTER_CLEAR_OFFSET_X + rGutterCount * laneSpacingX + 12 : 0;
      rightGutterWidth[l] = rW;

      if (l < lastLayer) {
        const nextLGutterCount =
          (leftGutterEdgesByLayer.get(l + 1)?.length ?? 0) + (leftFbCountByLayer.get(l + 1) ?? 0);
        const nextLW =
          nextLGutterCount > 0
            ? GUTTER_CLEAR_OFFSET_X + nextLGutterCount * laneSpacingX + 12
            : 0;
        leftGutterWidth[l + 1] = nextLW;

        const leftwardInGap = crossColLeftward.filter((e) => {
          const tLayer = boxMap.get(nodeToBoxId.get(e.to)!)!.layer;
          return tLayer === l;
        });
        const reverseInGap = pathwayGrouped
          ? reverseForward.filter((e) => {
              const fLayer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
              const tLayer = boxMap.get(nodeToBoxId.get(e.to)!)!.layer;
              return tLayer <= l && fLayer > l;
            }).length
          : 0;
        const crossCount = (crossCountByGap.get(l) ?? 0) + leftwardInGap.length;
        const leftwardLabelW = leftwardInGap.reduce((max, edge) => {
          const label = edge.displayLabel ?? edge.verb;
          return Math.max(max, label.length * 6.2 + 18);
        }, 0);
        const leftwardLaneSpan = Math.max(0, leftwardInGap.length - 1) * laneSpacingX;
        const baseCrossW =
          leftwardInGap.length > 0
            ? Math.max(leftwardLabelW + leftwardLaneSpan + 56, crossCount * laneSpacingX + 44, 148)
            : Math.max(136, crossCount * laneSpacingX + 52);
        const riserReserve = pathwayGrouped ? Math.min(Math.max(crossCount, 4), 10) * pathwayTrackGap + 64 : 0;
        const crossW = Math.max(baseCrossW, riserReserve);
        const reverseReserve = reverseInGap > 0 ? 28 + reverseInGap * pathwayTrackGap : 0;
        gapCrossStartX[l] = colXs[l] + BOX_WIDTH + rW + 20;
        gapCrossEndX[l] = colXs[l] + BOX_WIDTH + rW + crossW - 20;
        reverseLaneStartX[l] = gapCrossEndX[l] + 14;
        cursorX += BOX_WIDTH + rW + crossW + reverseReserve + nextLW;
      } else {
        leftGutterWidth[0] = leftMarginReserve;
      }
    }
  };
  layoutColumns();

  // Compute required vertical gap between consecutive boxes inside each column
  // (expanded slightly when multiple bottom->top skip edges exit or enter a shared gap)
  const bottomSkipCountByBox = new Map<string, number>();
  const topSkipCountByBox = new Map<string, number>();
  sameColBottomTopSkipEdges.forEach((e) => {
    const fb = nodeToBoxId.get(e.from)!;
    const tb = nodeToBoxId.get(e.to)!;
    bottomSkipCountByBox.set(fb, (bottomSkipCountByBox.get(fb) ?? 0) + 1);
    topSkipCountByBox.set(tb, (topSkipCountByBox.get(tb) ?? 0) + 1);
  });

  const directStackPairs = new Set<string>();
  directStackEdges.forEach((e) => {
    directStackPairs.add(`${nodeToBoxId.get(e.from)}->${nodeToBoxId.get(e.to)}`);
  });
  deckPairs.forEach((pair) => {
    const upperBoxId = nodeToBoxId.get(pair.upperId);
    const lowerBoxId = nodeToBoxId.get(pair.lowerId);
    if (upperBoxId && lowerBoxId && upperBoxId !== lowerBoxId) {
      directStackPairs.add(`${upperBoxId}->${lowerBoxId}`);
    }
  });

  const minGapBetweenBoxes = (upper: LayoutNodeBox, lower: LayoutNodeBox): number => {
    const kOut = bottomSkipCountByBox.get(upper.id) ?? 0;
    const kIn = topSkipCountByBox.get(lower.id) ?? 0;
    if (kOut === 0 && kIn === 0) return BOX_GAP_Y;
    const hasStack = directStackPairs.has(`${upper.id}->${lower.id}`);
    const skipStep = pathwayGrouped ? 18 : 10;
    const outReserve = kOut > 0 ? 16 + kOut * skipStep : 0;
    const inReserve = kIn > 0 ? 16 + kIn * skipStep : 0;
    return Math.max(BOX_GAP_Y, outReserve + inReserve + (hasStack ? 26 : 12));
  };

  // 5b. Primary-Cluster & Pathway-Centered Y Positioning (Requirements 1 & 4)
  interface ChainBlock {
    boxes: LayoutNodeBox[];
    offsets: number[];
    height: number;
    topY: number;
    isPrimary: boolean;
  }

  const colBlocks: ChainBlock[][] = [];
  for (let l = 0; l < columnCount; l++) {
    const list = boxesByLayer.get(l) ?? [];
    const blocks: ChainBlock[] = [];
    let current: LayoutNodeBox[] = [];
    list.forEach((b, idx) => {
      b.x = colXs[l];
      if (idx === 0) {
        current = [b];
      } else {
        const prev = list[idx - 1];
        if (directStackPairs.has(`${prev.id}->${b.id}`)) {
          current.push(b);
        } else {
          blocks.push({
            boxes: current,
            offsets: [],
            height: 0,
            topY: 0,
            isPrimary: current.some((x) => primaryBoxIds.has(x.id)),
          });
          current = [b];
        }
      }
    });
    if (current.length > 0) {
      blocks.push({
        boxes: current,
        offsets: [],
        height: 0,
        topY: 0,
        isPrimary: current.some((x) => primaryBoxIds.has(x.id)),
      });
    }
    let y = nodeStartY;
    blocks.forEach((blk, bi) => {
      let off = 0;
      blk.boxes.forEach((b, idx) => {
        blk.offsets[idx] = off;
        b.y = y + off;
        if (idx < blk.boxes.length - 1) {
          off += b.height + minGapBetweenBoxes(b, blk.boxes[idx + 1]);
        } else {
          off += b.height;
        }
      });
      blk.height = off;
      blk.topY = y;
      if (bi < blocks.length - 1) {
        const nextBlk = blocks[bi + 1];
        y += blk.height + minGapBetweenBoxes(blk.boxes[blk.boxes.length - 1], nextBlk.boxes[0]);
      } else {
        y += blk.height;
      }
    });
    colBlocks[l] = blocks;
  }

  const applyBlockYs = (blk: ChainBlock) => {
    blk.boxes.forEach((b, bi) => {
      b.y = blk.topY + blk.offsets[bi];
    });
  };

  let tallestColSpan = 0;
  for (let l = 0; l < columnCount; l++) {
    const blks = colBlocks[l];
    if (blks.length > 0) {
      const last = blks[blks.length - 1];
      tallestColSpan = Math.max(tallestColSpan, last.topY + last.height - nodeStartY);
    }
  }
  let maxAllowedBottom = nodeStartY + tallestColSpan;
  const globalPrimaryCenterY = nodeStartY + tallestColSpan * 0.48;

  const packBlocksAroundIdeal = (blocks: ChainBlock[], idealTops: number[]) => {
    if (blocks.length === 0) return;
    for (let i = 0; i < blocks.length; i++) {
      let t = Math.max(nodeStartY, idealTops[i]);
      if (i > 0) {
        const gap = minGapBetweenBoxes(
          blocks[i - 1].boxes[blocks[i - 1].boxes.length - 1],
          blocks[i].boxes[0],
        );
        t = Math.max(t, blocks[i - 1].topY + blocks[i - 1].height + gap);
      }
      blocks[i].topY = t;
    }
    const last = blocks[blocks.length - 1];
    if (last.topY + last.height > maxAllowedBottom) {
      last.topY = Math.max(nodeStartY, maxAllowedBottom - last.height);
      for (let i = blocks.length - 2; i >= 0; i--) {
        const gap = minGapBetweenBoxes(
          blocks[i].boxes[blocks[i].boxes.length - 1],
          blocks[i + 1].boxes[0],
        );
        const nextLimit = blocks[i + 1].topY - gap - blocks[i].height;
        blocks[i].topY = Math.min(blocks[i].topY, nextLimit);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      for (let i = blocks.length - 1; i >= 0; i--) {
        const minTop =
          i > 0
            ? blocks[i - 1].topY +
              blocks[i - 1].height +
              minGapBetweenBoxes(
                blocks[i - 1].boxes[blocks[i - 1].boxes.length - 1],
                blocks[i].boxes[0],
              )
            : nodeStartY;
        const maxTop =
          i < blocks.length - 1
            ? blocks[i + 1].topY -
              minGapBetweenBoxes(
                blocks[i].boxes[blocks[i].boxes.length - 1],
                blocks[i + 1].boxes[0],
              ) -
              blocks[i].height
            : maxAllowedBottom - blocks[i].height;
        const clamped = Math.max(minTop, Math.min(maxTop, idealTops[i]));
        blocks[i].topY = clamped;
      }
    }
    blocks.forEach(applyBlockYs);
  };

  const deckLowerIds = new Set(deckPairs.map((pair) => pair.lowerId));

  for (let iter = 0; iter < 12; iter++) {
    const sweepOrder = iter % 2 === 0
      ? Array.from({ length: columnCount }, (_, i) => lastLayer - i)
      : Array.from({ length: columnCount }, (_, i) => i);
    for (const l of sweepOrder) {
      const blocks = colBlocks[l];
      if (blocks.length === 0) continue;
      const idealTops = blocks.map((blk) => {
        const memberSet = new Set(blk.boxes.map((b) => b.id));
        let weightSum = 0;
        let topSum = 0;
        blk.boxes.forEach((b, bi) => {
          const selfBaseInBlk = blk.offsets[bi];
          const alignCrossColumn = (edges: CausalEdge[], sourceWeight: number, targetWeight: number) => {
            edges.forEach((e) => {
              const fb = nodeToBoxId.get(e.from)!;
              const tb = nodeToBoxId.get(e.to)!;
              const isPrimaryEdge = primaryNodeIds.has(e.from) && primaryNodeIds.has(e.to);
              const deckBoost = deckLowerIds.has(e.from) || deckLowerIds.has(e.to) ? 3.2 : 1;
              const wBoost = (isPrimaryEdge ? 1.5 : 1) * deckBoost;
              if (fb === b.id && !memberSet.has(tb)) {
                const selfM = b.members.find((m) => m.nodeId === e.from)!;
                const selfOff = selfBaseInBlk + selfM.yOffset + selfM.height / 2;
                const desiredTop = approxMemberCenterY(e.to) - selfOff;
                topSum += desiredTop * sourceWeight * wBoost;
                weightSum += sourceWeight * wBoost;
              } else if (tb === b.id && !memberSet.has(fb)) {
                const selfM = b.members.find((m) => m.nodeId === e.to)!;
                const selfOff = selfBaseInBlk + selfM.yOffset + selfM.height / 2;
                const desiredTop = approxMemberCenterY(e.from) - selfOff;
                topSum += desiredTop * targetWeight * wBoost;
                weightSum += targetWeight * wBoost;
              }
            });
          };
          alignCrossColumn(crossColForward, 1, 1.15);
          alignCrossColumn(crossColLeftward, 1.15, 1.35);
          if (pathwayGrouped) alignCrossColumn(reverseForward, 1.05, 1.2);
          allLocalCorridorEdges.forEach((e) => {
            const fb = nodeToBoxId.get(e.from)!;
            const tb = nodeToBoxId.get(e.to)!;
            if (fb === b.id && !memberSet.has(tb)) {
              const selfOff = selfBaseInBlk + b.height / 2;
              topSum += (approxMemberCenterY(e.to) - selfOff) * 0.25;
              weightSum += 0.25;
            } else if (tb === b.id && !memberSet.has(fb)) {
              const selfOff = selfBaseInBlk + b.height / 2;
              topSum += (approxMemberCenterY(e.from) - selfOff) * 0.25;
              weightSum += 0.25;
            }
          });
        });

        // Gently anchor the primary endpoint & its cluster near the vertical center of the graph
        if (hasValidPrimary && blk.isPrimary) {
          const containsPrimaryEp = blk.boxes.some((b) =>
            b.members.some((m) => m.nodeId === options.primaryEndpointId),
          );
          const anchorWeight = containsPrimaryEp ? 0.65 : 0.2;
          const anchorTop = globalPrimaryCenterY - blk.height / 2;
          topSum += anchorTop * anchorWeight;
          weightSum += anchorWeight;
        }

        if (weightSum === 0) {
          return nodeStartY + Math.max(0, (tallestColSpan - blk.height) / 2);
        }
        return topSum / weightSum;
      });
      packBlocksAroundIdeal(blocks, idealTops);
    }
  }

  if (deckLowerIds.size > 0) {
    const desiredCenterByBox = new Map<string, number>();
    crossColForward.forEach((edge) => {
      if (!deckLowerIds.has(edge.from)) return;
      const sourceBoxId = nodeToBoxId.get(edge.from);
      const targetBoxId = nodeToBoxId.get(edge.to);
      if (!sourceBoxId || !targetBoxId || sourceBoxId === targetBoxId) return;
      const sourceBox = boxMap.get(sourceBoxId)!;
      const targetBox = boxMap.get(targetBoxId)!;
      if (targetBox.layer !== sourceBox.layer + 1) return;
      desiredCenterByBox.set(targetBox.id, approxMemberCenterY(edge.from));
    });
    const touchedLayers = new Set<number>();
    desiredCenterByBox.forEach((_center, boxId) => {
      touchedLayers.add(boxMap.get(boxId)!.layer);
    });
    touchedLayers.forEach((layer) => {
      const blocks = colBlocks[layer] ?? [];
      const idealTops = blocks.map((blk) => {
        const hits = blk.boxes
          .map((box, idx) => {
            const center = desiredCenterByBox.get(box.id);
            if (center == null) return null;
            return center - (blk.offsets[idx] + box.height / 2);
          })
          .filter((value): value is number => value != null);
        if (hits.length === 0) return blk.topY;
        return hits.reduce((sum, value) => sum + value, 0) / hits.length;
      });
      packBlocksAroundIdeal(blocks, idealTops);
    });
    tallestColSpan = 0;
    for (let l = 0; l < columnCount; l++) {
      const blks = colBlocks[l];
      if (blks.length > 0) {
        const last = blks[blks.length - 1];
        tallestColSpan = Math.max(tallestColSpan, last.topY + last.height - nodeStartY);
      }
    }
    maxAllowedBottom = nodeStartY + tallestColSpan;
  }

  // 6. Unified Side Port Allocation (Requirements 3 & 4)
  //    Counts incoming + outgoing edges together per (nodeId, side) so NO two edges share a port.
  interface SideAttachment {
    edge: CausalEdge;
    isSource: boolean;
    sortKey: number;
    tieKey: number;
  }
  const sideAttachments = new Map<string, SideAttachment[]>();
  const getAttachmentList = (nodeId: string, side: NodeSide) => {
    const key = `${nodeId}::${side}`;
    let list = sideAttachments.get(key);
    if (!list) {
      list = [];
      sideAttachments.set(key, list);
    }
    return list;
  };

  const getNodeCenter = (nodeId: string): LayoutPoint => {
    const box = boxMap.get(nodeToBoxId.get(nodeId)!)!;
    const member = box.members.find((m) => m.nodeId === nodeId)!;
    return { x: box.x + box.width / 2, y: box.y + member.yOffset + member.height / 2 };
  };

  const skipSpanOf = (e: CausalEdge): number =>
    Math.abs((boxRowIdx.get(nodeToBoxId.get(e.to)!) ?? 0) - (boxRowIdx.get(nodeToBoxId.get(e.from)!) ?? 0));

  validEdges.forEach((edge) => {
    const sides = edgeSides.get(edge.id)!;
    const isTopFb = topFeedbackEdges.includes(edge);
    const isBottomFb = bottomFeedbackEdges.includes(edge);
    const fromCenter = getNodeCenter(edge.from);
    const toCenter = getNodeCenter(edge.to);

    let fromSortKey: number;
    if (sides.fromSide === 'left' || sides.fromSide === 'right') {
      fromSortKey = isTopFb ? -10000 - toCenter.x : isBottomFb ? 100000 + toCenter.x : toCenter.y;
    } else if (sides.fromSide === 'bottom' && isBottomTopSkipSet.has(edge.id)) {
      const gSide = gutterSideByEdgeId.get(edge.id) ?? 'right';
      const span = skipSpanOf(edge);
      // Longer spans use outer rails -> placed at outermost bottom ports (so wires never cross!)
      fromSortKey = gSide === 'left' ? -10000 - span : 10000 + span;
    } else {
      fromSortKey = 0; // directStack centered between left-corridor and right-corridor skip ports
    }

    let toSortKey: number;
    if (sides.toSide === 'left' || sides.toSide === 'right') {
      toSortKey = isTopFb ? -10000 - fromCenter.x : isBottomFb ? 100000 + fromCenter.x : fromCenter.y;
    } else if (sides.toSide === 'top' && isBottomTopSkipSet.has(edge.id)) {
      const gSide = gutterSideByEdgeId.get(edge.id) ?? 'right';
      const span = skipSpanOf(edge);
      toSortKey = gSide === 'left' ? -10000 - span : 10000 + span;
    } else {
      toSortKey = 0;
    }

    getAttachmentList(edge.from, sides.fromSide).push({
      edge,
      isSource: true,
      sortKey: fromSortKey,
      tieKey: toCenter.x,
    });
    getAttachmentList(edge.to, sides.toSide).push({
      edge,
      isSource: false,
      sortKey: toSortKey,
      tieKey: fromCenter.x,
    });
  });

  // Compute exact port offsets relative to each box's top-left (portOffsetY / portX),
  // then run Step 5c Port-Exact Straightening BEFORE generating routed paths!
  const fromPortOffsetY = new Map<string, number>();
  const toPortOffsetY = new Map<string, number>();
  const fromPortX = new Map<string, number>();
  const toPortX = new Map<string, number>();
  const sidePortTotalCount = new Map<string, number>();
  const sidePortIndex = new Map<string, number>();

  sideAttachments.forEach((list, key) => {
    const [nodeId, side] = key.split('::') as [string, NodeSide];
    list.sort((a, b) => {
      if (Math.abs(a.sortKey - b.sortKey) > 0.5) return a.sortKey - b.sortKey;
      if (Math.abs(a.tieKey - b.tieKey) > 0.5) return a.tieKey - b.tieKey;
      return a.edge.id.localeCompare(b.edge.id);
    });
    const box = boxMap.get(nodeToBoxId.get(nodeId)!)!;
    const member = box.members.find((m) => m.nodeId === nodeId)!;

    if (side === 'left' || side === 'right') {
      const x = side === 'left' ? box.x : box.x + box.width;
      const relYs = distributePortsAlongSide(list.length, member.yOffset, member.height);
      list.forEach((item, idx) => {
        sidePortTotalCount.set(`${item.edge.id}::${item.isSource ? 'from' : 'to'}`, list.length);
        sidePortIndex.set(`${item.edge.id}::${item.isSource ? 'from' : 'to'}`, idx);
        if (item.isSource) {
          fromPortX.set(item.edge.id, x);
          fromPortOffsetY.set(item.edge.id, relYs[idx]);
        } else {
          toPortX.set(item.edge.id, x);
          toPortOffsetY.set(item.edge.id, relYs[idx]);
        }
      });
    } else {
      const relY = side === 'top' ? 0 : box.height;
      const xs = distributePortsAlongSide(list.length, box.x, box.width);
      list.forEach((item, idx) => {
        sidePortTotalCount.set(`${item.edge.id}::${item.isSource ? 'from' : 'to'}`, list.length);
        sidePortIndex.set(`${item.edge.id}::${item.isSource ? 'from' : 'to'}`, idx);
        if (item.isSource) {
          fromPortX.set(item.edge.id, xs[idx]);
          fromPortOffsetY.set(item.edge.id, relY);
        } else {
          toPortX.set(item.edge.id, xs[idx]);
          toPortOffsetY.set(item.edge.id, relY);
        }
      });
    }
  });

  // 5c. Port-Exact Straightening Pass (Requirement 4):
  //     Aligns single outgoing/incoming edges (e.g. Lisinopril->ACE, Furosemide->NKCC2, GFR->AKI)
  //     AND the middle edge of odd-numbered fan-outs (e.g. Ibuprofen -> COX GI) to 0-bend straightness!
  const flattenChainBoxesForExactSlack = () => {
    // Allow independent boxes within columns to slide cleanly within non-overlapping bounds
    for (let pass = 0; pass < 8; pass++) {
      const colOrder = pass % 2 === 0
        ? Array.from({ length: columnCount }, (_, i) => lastLayer - i)
        : Array.from({ length: columnCount }, (_, i) => i);
      for (const l of colOrder) {
        const list = boxesByLayer.get(l) ?? [];
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const minY =
            i === 0 ? nodeStartY : list[i - 1].y + list[i - 1].height + minGapBetweenBoxes(list[i - 1], b);
          const maxY =
            i === list.length - 1
              ? Math.max(b.y, maxAllowedBottom - b.height) + 80
              : list[i + 1].y - minGapBetweenBoxes(b, list[i + 1]) - b.height;
          if (maxY < minY) continue;

          // Collect cross-column horizontal straightening targets
          const rightCross = crossColForward.filter((e) => nodeToBoxId.get(e.from) === b.id);
          const leftCross = crossColForward.filter((e) => nodeToBoxId.get(e.to) === b.id);

          let desiredY: number | null = null;

          // Case 1: Single cross-column outgoing edge (and no left-side cross constraint, e.g. Drugs)
          if (rightCross.length === 1 && leftCross.length === 0) {
            const e = rightCross[0];
            const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
            desiredY = tBox.y + (toPortOffsetY.get(e.id) ?? 0) - (fromPortOffsetY.get(e.id) ?? 0);
          }
          // Case 2: Odd number >= 3 outgoing edges from a single box's right side (e.g. Ibuprofen -> COX x3)
          else if (
            !b.isGroup &&
            rightCross.length >= 3 &&
            rightCross.length % 2 === 1 &&
            leftCross.length === 0
          ) {
            const sortedOut = [...rightCross].sort(
              (a, c) =>
                (fromPortOffsetY.get(a.id) ?? 0) - (fromPortOffsetY.get(c.id) ?? 0),
            );
            const midEdge = sortedOut[Math.floor(sortedOut.length / 2)];
            const tBox = boxMap.get(nodeToBoxId.get(midEdge.to)!)!;
            desiredY =
              tBox.y +
              (toPortOffsetY.get(midEdge.id) ?? 0) -
              (fromPortOffsetY.get(midEdge.id) ?? 0);
          }
          // Case 3: Single cross-column incoming edge (and no right-side cross constraint, e.g. Endpoints)
          else if (leftCross.length === 1 && rightCross.length === 0) {
            const e = leftCross[0];
            const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
            desiredY = fBox.y + (fromPortOffsetY.get(e.id) ?? 0) - (toPortOffsetY.get(e.id) ?? 0);
          }
          // Case 4: General node with 1 horizontal parent/child or small alignment opportunity
          else if (rightCross.length + leftCross.length > 0) {
            // Check for an already-close edge (<= 26px) we can snap straight without hurting causal flow
            let sumDesired = 0;
            let wTotal = 0;
            let bestSnap: { y: number; dist: number; prio: number } | null = null;
            for (const e of rightCross) {
              const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
              const cand =
                tBox.y + (toPortOffsetY.get(e.id) ?? 0) - (fromPortOffsetY.get(e.id) ?? 0);
              const w = primaryNodeIds.has(e.from) && primaryNodeIds.has(e.to) ? 1.5 : 1;
              sumDesired += cand * w;
              wTotal += w;
              const d = Math.abs(cand - b.y);
              if (cand >= minY && cand <= maxY && d <= 26 && (!bestSnap || d < bestSnap.dist)) {
                bestSnap = { y: cand, dist: d, prio: w };
              }
            }
            for (const e of leftCross) {
              const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
              const cand =
                fBox.y + (fromPortOffsetY.get(e.id) ?? 0) - (toPortOffsetY.get(e.id) ?? 0);
              const w = (primaryNodeIds.has(e.from) && primaryNodeIds.has(e.to) ? 1.5 : 1) * 1.1;
              sumDesired += cand * w;
              wTotal += w;
              const d = Math.abs(cand - b.y);
              if (cand >= minY && cand <= maxY && d <= 26 && (!bestSnap || d < bestSnap.dist)) {
                bestSnap = { y: cand, dist: d, prio: w };
              }
            }
            // Don't stretch direct-stacked vertical chains far apart just to straighten a single side wire
            const hasDirectStackConn =
              (i > 0 && directStackPairs.has(`${list[i - 1].id}->${b.id}`)) ||
              (i < list.length - 1 && directStackPairs.has(`${b.id}->${list[i + 1].id}`));
            if (!hasDirectStackConn) {
              desiredY = bestSnap ? bestSnap.y : wTotal > 0 ? sumDesired / wTotal : null;
            } else if (bestSnap && bestSnap.dist <= 18) {
              desiredY = bestSnap.y;
            }
          }

          if (desiredY !== null) {
            b.y = Math.max(minY, Math.min(maxY, desiredY));
          }
        }
      }
    }
  };

  flattenChainBoxesForExactSlack();

  // A recorded pathway can be pulled apart by the stacked draft order. After cards
  // have real heights, reorder each column beside its neighbours and align again.
  if (pathwayGrouped) {
    const reclassifyPathwayStacks = () => {
      for (let l = 0; l < columnCount; l++) {
        (boxesByLayer.get(l) ?? []).forEach((b, idx) => boxRowIdx.set(b.id, idx));
      }
      directStackEdges.length = 0;
      sameColBottomTopSkipEdges.length = 0;
      fallbackSideSameColEdges.length = 0;
      sameColForward.forEach((e) => {
        const fBox = boxMap.get(nodeToBoxId.get(e.from)!)!;
        const tBox = boxMap.get(nodeToBoxId.get(e.to)!)!;
        const fRow = boxRowIdx.get(fBox.id) ?? -1;
        const tRow = boxRowIdx.get(tBox.id) ?? -1;
        const fBottomValid = !fBox.isGroup || fBox.members[fBox.members.length - 1].nodeId === e.from;
        const tTopValid = !tBox.isGroup || tBox.members[0].nodeId === e.to;
        if (fBox.id !== tBox.id && fRow >= 0 && tRow > fRow && fBottomValid && tTopValid) {
          if (tRow === fRow + 1) directStackEdges.push(e);
          else sameColBottomTopSkipEdges.push(e);
        } else {
          fallbackSideSameColEdges.push(e);
        }
      });
      isBottomTopSkipSet.clear();
      sameColBottomTopSkipEdges.forEach((e) => isBottomTopSkipSet.add(e.id));
      const skipSideCount = new Map<number, number>();
      sameColBottomTopSkipEdges.forEach((e) => {
        const layer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
        const idx = skipSideCount.get(layer) ?? 0;
        skipSideCount.set(layer, idx + 1);
        gutterSideByEdgeId.set(e.id, idx % 2 === 0 ? 'right' : 'left');
      });
      bottomSkipCountByBox.clear();
      topSkipCountByBox.clear();
      sameColBottomTopSkipEdges.forEach((e) => {
        const fb = nodeToBoxId.get(e.from)!;
        const tb = nodeToBoxId.get(e.to)!;
        bottomSkipCountByBox.set(fb, (bottomSkipCountByBox.get(fb) ?? 0) + 1);
        topSkipCountByBox.set(tb, (topSkipCountByBox.get(tb) ?? 0) + 1);
      });
      directStackPairs.clear();
      directStackEdges.forEach((e) => {
        directStackPairs.add(`${nodeToBoxId.get(e.from)}->${nodeToBoxId.get(e.to)}`);
      });
    };
    const rebuildPathwayBlocks = () => {
      for (let l = 0; l < columnCount; l++) {
        const list = boxesByLayer.get(l) ?? [];
        const blocks: ChainBlock[] = [];
        let current: LayoutNodeBox[] = [];
        list.forEach((b, idx) => {
          if (idx === 0) current = [b];
          else if (directStackPairs.has(`${list[idx - 1].id}->${b.id}`)) current.push(b);
          else {
            blocks.push({
              boxes: current,
              offsets: [],
              height: 0,
              topY: 0,
              isPrimary: current.some((x) => primaryBoxIds.has(x.id)),
            });
            current = [b];
          }
        });
        if (current.length > 0) {
          blocks.push({
            boxes: current,
            offsets: [],
            height: 0,
            topY: 0,
            isPrimary: current.some((x) => primaryBoxIds.has(x.id)),
          });
        }
        let y = nodeStartY;
        blocks.forEach((blk, bi) => {
          let off = 0;
          blk.boxes.forEach((b, idx) => {
            blk.offsets[idx] = off;
            b.y = y + off;
            off += idx < blk.boxes.length - 1 ? b.height + minGapBetweenBoxes(b, blk.boxes[idx + 1]) : b.height;
          });
          blk.height = off;
          blk.topY = y;
          if (bi < blocks.length - 1) {
            y += blk.height + minGapBetweenBoxes(blk.boxes[blk.boxes.length - 1], blocks[bi + 1].boxes[0]);
          }
        });
        colBlocks[l] = blocks;
      }
    };
    const realignPathwayBlocks = () => {
      for (let iter = 0; iter < 8; iter++) {
        const sweepOrder =
          iter % 2 === 0
            ? Array.from({ length: columnCount }, (_, i) => lastLayer - i)
            : Array.from({ length: columnCount }, (_, i) => i);
        for (const l of sweepOrder) {
          const blocks = colBlocks[l];
          if (!blocks || blocks.length === 0) continue;
          const idealTops = blocks.map((blk) => {
            const memberSet = new Set(blk.boxes.map((b) => b.id));
            let weightSum = 0;
            let topSum = 0;
            blk.boxes.forEach((b, bi) => {
              const selfBaseInBlk = blk.offsets[bi];
              const consider = (edges: CausalEdge[], sourceWeight: number, targetWeight: number) => {
                edges.forEach((e) => {
                  const fb = nodeToBoxId.get(e.from)!;
                  const tb = nodeToBoxId.get(e.to)!;
                  if (fb === b.id && !memberSet.has(tb)) {
                    const selfM = b.members.find((m) => m.nodeId === e.from)!;
                    const selfOff = selfBaseInBlk + selfM.yOffset + selfM.height / 2;
                    topSum += (approxMemberCenterY(e.to) - selfOff) * sourceWeight;
                    weightSum += sourceWeight;
                  } else if (tb === b.id && !memberSet.has(fb)) {
                    const selfM = b.members.find((m) => m.nodeId === e.to)!;
                    const selfOff = selfBaseInBlk + selfM.yOffset + selfM.height / 2;
                    topSum += (approxMemberCenterY(e.from) - selfOff) * targetWeight;
                    weightSum += targetWeight;
                  }
                });
              };
              consider(crossColForward, 1, 1.15);
              consider(crossColLeftward, 1.15, 1.35);
              consider(reverseForward, 1.05, 1.2);
            });
            if (weightSum === 0) return blk.topY;
            return topSum / weightSum;
          });
          packBlocksAroundIdeal(blocks, idealTops);
        }
      }
    };
    for (let pass = 0; pass < 3; pass++) {
      const changed = reorderPathwayColumns();
      reclassifyPathwayStacks();
      rebuildPathwayBlocks();
      realignPathwayBlocks();
      flattenChainBoxesForExactSlack();
      if (!changed && pass > 0) break;
    }
    reclassifyPathwayStacks();
    refreshLocalCorridorEdges();
    leftGutterEdgesByLayer.clear();
    rightGutterEdgesByLayer.clear();
    [...sameColBottomTopSkipEdges, ...fallbackSideSameColEdges, ...sameColFeedbackEdges].forEach((e) => {
      const layer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
      const side = gutterSideByEdgeId.get(e.id) ?? 'right';
      gutterSideByEdgeId.set(e.id, side);
      const bucket = side === 'left' ? leftGutterEdgesByLayer : rightGutterEdgesByLayer;
      const list = bucket.get(layer) ?? [];
      list.push(e);
      bucket.set(layer, list);
    });
    const previousColXs = colXs.slice();
    layoutColumns();
    for (let l = 0; l < columnCount; l++) {
      const dx = (colXs[l] ?? 0) - (previousColXs[l] ?? 0);
      (boxesByLayer.get(l) ?? []).forEach((b) => {
        b.x += dx;
      });
      if (Math.abs(dx) < 0.1) continue;
      validEdges.forEach((edge) => {
        const fromLayer = boxMap.get(nodeToBoxId.get(edge.from)!)!.layer;
        const toLayer = boxMap.get(nodeToBoxId.get(edge.to)!)!.layer;
        if (fromLayer === l && fromPortX.has(edge.id)) fromPortX.set(edge.id, fromPortX.get(edge.id)! + dx);
        if (toLayer === l && toPortX.has(edge.id)) toPortX.set(edge.id, toPortX.get(edge.id)! + dx);
      });
    }

    // Straighten one cross-column edge per card so the gutter is not a ladder of turns.
    // A stacked cascade moves as one block, and a straightened partner moves with it.
    const refreshPathwayPorts = () => {
      sideAttachments.forEach((list) => {
        list.forEach((item) => {
          const sides = edgeSides.get(item.edge.id)!;
          const isTopFb = topFeedbackEdges.includes(item.edge);
          const isBottomFb = bottomFeedbackEdges.includes(item.edge);
          const fromCenter = getNodeCenter(item.edge.from);
          const toCenter = getNodeCenter(item.edge.to);
          if (item.isSource) {
            if (sides.fromSide === 'left' || sides.fromSide === 'right') {
              item.sortKey = isTopFb ? -10000 - toCenter.x : isBottomFb ? 100000 + toCenter.x : toCenter.y;
            } else if (sides.fromSide === 'bottom' && isBottomTopSkipSet.has(item.edge.id)) {
              const gSide = gutterSideByEdgeId.get(item.edge.id) ?? 'right';
              const span = skipSpanOf(item.edge);
              item.sortKey = gSide === 'left' ? -10000 - span : 10000 + span;
            } else {
              item.sortKey = 0;
            }
            item.tieKey = toCenter.x;
          } else if (sides.toSide === 'left' || sides.toSide === 'right') {
            item.sortKey = isTopFb ? -10000 - fromCenter.x : isBottomFb ? 100000 + fromCenter.x : fromCenter.y;
            item.tieKey = fromCenter.x;
          } else if (sides.toSide === 'top' && isBottomTopSkipSet.has(item.edge.id)) {
            const gSide = gutterSideByEdgeId.get(item.edge.id) ?? 'right';
            const span = skipSpanOf(item.edge);
            item.sortKey = gSide === 'left' ? -10000 - span : 10000 + span;
            item.tieKey = fromCenter.x;
          } else {
            item.sortKey = 0;
            item.tieKey = fromCenter.x;
          }
        });
      });
      sideAttachments.forEach((list, key) => {
        const [nodeId, side] = key.split('::') as [string, NodeSide];
        list.sort((a, b) => {
          if (Math.abs(a.sortKey - b.sortKey) > 0.5) return a.sortKey - b.sortKey;
          if (Math.abs(a.tieKey - b.tieKey) > 0.5) return a.tieKey - b.tieKey;
          return a.edge.id.localeCompare(b.edge.id);
        });
        const box = boxMap.get(nodeToBoxId.get(nodeId)!)!;
        const member = box.members.find((m) => m.nodeId === nodeId)!;
        if (side === 'left' || side === 'right') {
          const x = side === 'left' ? box.x : box.x + box.width;
          const relYs = distributePortsAlongSide(list.length, member.yOffset, member.height);
          list.forEach((item, idx) => {
            if (item.isSource) {
              fromPortX.set(item.edge.id, x);
              fromPortOffsetY.set(item.edge.id, relYs[idx]);
            } else {
              toPortX.set(item.edge.id, x);
              toPortOffsetY.set(item.edge.id, relYs[idx]);
            }
          });
        } else {
          const relY = side === 'top' ? 0 : box.height;
          const xs = distributePortsAlongSide(list.length, box.x, box.width);
          list.forEach((item, idx) => {
            if (item.isSource) {
              fromPortX.set(item.edge.id, xs[idx]);
              fromPortOffsetY.set(item.edge.id, relY);
            } else {
              toPortX.set(item.edge.id, xs[idx]);
              toPortOffsetY.set(item.edge.id, relY);
            }
          });
        }
      });
    };
    const rigidGroups: LayoutNodeBox[][] = [];
    const rigidOf = new Map<string, LayoutNodeBox[]>();
    const freezeRigidGroups = () => {
      rigidGroups.length = 0;
      rigidOf.clear();
      for (let l = 0; l < columnCount; l++) {
        const column = (boxesByLayer.get(l) ?? []).slice().sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
        let current: LayoutNodeBox[] = [];
        const flush = () => {
          if (current.length === 0) return;
          rigidGroups.push(current);
          current.forEach((member) => rigidOf.set(member.id, current));
          current = [];
        };
        column.forEach((box, idx) => {
          if (idx > 0 && !directStackPairs.has(`${column[idx - 1].id}->${box.id}`)) flush();
          current.push(box);
        });
        flush();
      }
    };
    const blockOf = (box: LayoutNodeBox): LayoutNodeBox[] => rigidOf.get(box.id) ?? [box];
    const restackRigidGroups = () => {
      rigidGroups.forEach((group) => {
        let y = group[0].y;
        group.forEach((box, idx) => {
          box.y = y;
          if (idx < group.length - 1) y += box.height + minGapBetweenBoxes(box, group[idx + 1]);
        });
      });
    };
    const partners = new Map<string, Set<string>>();
    const linkPartners = (a: string, b: string) => {
      const left = partners.get(a) ?? new Set<string>();
      const right = partners.get(b) ?? new Set<string>();
      left.add(b);
      right.add(a);
      partners.set(a, left);
      partners.set(b, right);
    };
    const moveWithPartners = (box: LayoutNodeBox, dy: number) => {
      if (Math.abs(dy) < 0.05) return;
      const queue = [box.id];
      const seen = new Set<string>();
      const moving: LayoutNodeBox[] = [];
      while (queue.length > 0) {
        const id = queue.pop()!;
        if (seen.has(id)) continue;
        const current = boxMap.get(id)!;
        blockOf(current).forEach((member) => {
          if (seen.has(member.id)) return;
          seen.add(member.id);
          moving.push(member);
          (partners.get(member.id) ?? []).forEach((partnerId) => queue.push(partnerId));
        });
      }
      moving.forEach((member) => {
        member.y += dy;
      });
    };
    const sortColumns = () => {
      for (let l = 0; l < columnCount; l++) {
        const column = (boxesByLayer.get(l) ?? []).slice().sort((a, b) => a.y - b.y || a.id.localeCompare(b.id));
        boxesByLayer.set(l, column);
        column.forEach((box, idx) => boxRowIdx.set(box.id, idx));
      }
    };
    const resolvePathwayGaps = () => {
      restackRigidGroups();
      for (let iter = 0; iter < 16; iter++) {
        let moved = false;
        for (let l = 0; l < columnCount; l++) {
          const groups = rigidGroups
            .filter((group) => group[0].layer === l)
            .sort((a, b) => a[0].y - b[0].y || a[0].id.localeCompare(b[0].id));
          for (let i = 1; i < groups.length; i++) {
            const prev = groups[i - 1];
            const group = groups[i];
            const prevBox = prev[prev.length - 1];
            const minY = prevBox.y + prevBox.height + minGapBetweenBoxes(prevBox, group[0]);
            if (group[0].y >= minY - 0.2) continue;
            const dy = minY - group[0].y;
            for (let g = i; g < groups.length; g++) {
              groups[g].forEach((member) => {
                member.y += dy;
              });
            }
            for (let g = i; g < groups.length; g++) {
              groups[g].forEach((member) => {
                (partners.get(member.id) ?? []).forEach((partnerId) => {
                  const partner = boxMap.get(partnerId)!;
                  if (partner.layer === l) return;
                  blockOf(partner).forEach((item) => {
                    item.y += dy;
                  });
                });
              });
            }
            moved = true;
          }
        }
        restackRigidGroups();
        if (!moved) break;
      }
      sortColumns();
    };
    const portDy = (edge: CausalEdge) => {
      const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
      const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
      const fromY = fBox.y + (fromPortOffsetY.get(edge.id) ?? fBox.height / 2);
      const toY = tBox.y + (toPortOffsetY.get(edge.id) ?? tBox.height / 2);
      return fromY - toY;
    };
    const alignedEdges: CausalEdge[] = [];
    const usedSource = new Set<string>();
    const usedTarget = new Set<string>();
    const straighten = (edge: CausalEdge) => {
      const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
      const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
      if (usedSource.has(fBox.id) || usedTarget.has(tBox.id)) return false;
      const sourceLocked = blockOf(fBox).some((member) => usedSource.has(member.id) || usedTarget.has(member.id));
      const targetLocked = blockOf(tBox).some((member) => usedSource.has(member.id) || usedTarget.has(member.id));
      if (sourceLocked && targetLocked) return false;
      const dy = portDy(edge);
      if (Math.abs(dy) >= 0.8) {
        if (!targetLocked) moveWithPartners(tBox, dy);
        else moveWithPartners(fBox, -dy);
      }
      linkPartners(fBox.id, tBox.id);
      usedSource.add(fBox.id);
      usedTarget.add(tBox.id);
      alignedEdges.push(edge);
      return true;
    };
    sortColumns();
    reclassifyPathwayStacks();
    freezeRigidGroups();
    refreshPathwayPorts();
    const layerOf = (nodeId: string) => boxMap.get(nodeToBoxId.get(nodeId)!)!.layer;
    const alignCandidates = [...crossColForward].sort((a, b) => {
      const rank = (edge: CausalEdge) => {
        const fromLayer = layerOf(edge.from);
        const toLayer = layerOf(edge.to);
        if (fromLayer >= 2 && toLayer === 3) return 0;
        if (fromLayer === 3 && toLayer === 4) return 1;
        return 2;
      };
      const gap = rank(a) - rank(b) || Math.abs(portDy(a)) - Math.abs(portDy(b));
      return gap || a.id.localeCompare(b.id);
    });
    alignCandidates.forEach((edge) => {
      straighten(edge);
    });
    resolvePathwayGaps();
    const nudgeAligned = () => {
      alignedEdges.forEach((edge) => {
        const dy = portDy(edge);
        if (Math.abs(dy) < 0.6) return;
        const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
        blockOf(tBox).forEach((member) => {
          member.y += dy;
        });
      });
    };
    nudgeAligned();
    resolvePathwayGaps();
    reclassifyPathwayStacks();
    refreshPathwayPorts();
    nudgeAligned();
    resolvePathwayGaps();
    reclassifyPathwayStacks();
    refreshLocalCorridorEdges();
    leftGutterEdgesByLayer.clear();
    rightGutterEdgesByLayer.clear();
    [...sameColBottomTopSkipEdges, ...fallbackSideSameColEdges, ...sameColFeedbackEdges].forEach((e) => {
      const layer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
      const side = gutterSideByEdgeId.get(e.id) ?? 'right';
      gutterSideByEdgeId.set(e.id, side);
      const bucket = side === 'left' ? leftGutterEdgesByLayer : rightGutterEdgesByLayer;
      const list = bucket.get(layer) ?? [];
      list.push(e);
      bucket.set(layer, list);
    });
    const alignedColXs = colXs.slice();
    layoutColumns();
    for (let l = 0; l < columnCount; l++) {
      const dx = (colXs[l] ?? 0) - (alignedColXs[l] ?? 0);
      (boxesByLayer.get(l) ?? []).forEach((b) => {
        b.x += dx;
      });
      if (Math.abs(dx) < 0.1) continue;
      validEdges.forEach((edge) => {
        const fromLayer = boxMap.get(nodeToBoxId.get(edge.from)!)!.layer;
        const toLayer = boxMap.get(nodeToBoxId.get(edge.to)!)!.layer;
        if (fromLayer === l && fromPortX.has(edge.id)) fromPortX.set(edge.id, fromPortX.get(edge.id)! + dx);
        if (toLayer === l && toPortX.has(edge.id)) toPortX.set(edge.id, toPortX.get(edge.id)! + dx);
      });
    }
    refreshPathwayPorts();
    nudgeAligned();
    resolvePathwayGaps();
    const groupAligned = (box: LayoutNodeBox) =>
      blockOf(box).some((member) => usedSource.has(member.id) || usedTarget.has(member.id));
    alignCandidates.forEach((edge) => {
      const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
      const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
      if (usedSource.has(fBox.id) || usedTarget.has(tBox.id)) return;
      if (Math.abs(portDy(edge)) < 0.8) return;
      const dy = portDy(edge);
      if (!groupAligned(tBox)) {
        blockOf(tBox).forEach((member) => {
          member.y += dy;
        });
      } else if (!groupAligned(fBox)) {
        blockOf(fBox).forEach((member) => {
          member.y -= dy;
        });
      } else {
        return;
      }
      linkPartners(fBox.id, tBox.id);
      usedSource.add(fBox.id);
      usedTarget.add(tBox.id);
      alignedEdges.push(edge);
    });
    resolvePathwayGaps();
    refreshPathwayPorts();
    nudgeAligned();
    resolvePathwayGaps();
    refreshPathwayPorts();
    nudgeAligned();
    resolvePathwayGaps();
    refreshPathwayPorts();
    nudgeAligned();
    resolvePathwayGaps();
    sortColumns();
    reclassifyPathwayStacks();
    refreshLocalCorridorEdges();
    leftGutterEdgesByLayer.clear();
    rightGutterEdgesByLayer.clear();
    [...sameColBottomTopSkipEdges, ...fallbackSideSameColEdges, ...sameColFeedbackEdges].forEach((e) => {
      const layer = boxMap.get(nodeToBoxId.get(e.from)!)!.layer;
      const side = gutterSideByEdgeId.get(e.id) ?? 'right';
      gutterSideByEdgeId.set(e.id, side);
      const bucket = side === 'left' ? leftGutterEdgesByLayer : rightGutterEdgesByLayer;
      const list = bucket.get(layer) ?? [];
      list.push(e);
      bucket.set(layer, list);
    });
    const settledColXs = colXs.slice();
    layoutColumns();
    for (let l = 0; l < columnCount; l++) {
      const dx = (colXs[l] ?? 0) - (settledColXs[l] ?? 0);
      (boxesByLayer.get(l) ?? []).forEach((b) => {
        b.x += dx;
      });
      if (Math.abs(dx) < 0.1) continue;
      validEdges.forEach((edge) => {
        const fromLayer = boxMap.get(nodeToBoxId.get(edge.from)!)!.layer;
        const toLayer = boxMap.get(nodeToBoxId.get(edge.to)!)!.layer;
        if (fromLayer === l && fromPortX.has(edge.id)) fromPortX.set(edge.id, fromPortX.get(edge.id)! + dx);
        if (toLayer === l && toPortX.has(edge.id)) toPortX.set(edge.id, toPortX.get(edge.id)! + dx);
      });
    }
    resolvePathwayGaps();
    refreshPathwayPorts();
  }

  // Normalize top-most box cleanly to nodeStartY with zero dead upper gap
  let minAllBoxY = Infinity;
  boxMap.forEach((b) => {
    minAllBoxY = Math.min(minAllBoxY, b.y);
  });
  if (Number.isFinite(minAllBoxY) && minAllBoxY > nodeStartY + 1) {
    const dy = minAllBoxY - nodeStartY;
    boxMap.forEach((b) => {
      b.y -= dy;
    });
  }

  let maxContentBottom = nodeStartY;
  boxMap.forEach((b) => {
    maxContentBottom = Math.max(maxContentBottom, b.y + b.height);
  });

  const nodeToBox: LayoutGraph['nodeToBox'] = {};
  boxMap.forEach((box) => {
    box.members.forEach((m) => {
      nodeToBox[m.nodeId] = {
        boxId: box.id,
        memberY: box.y + m.yOffset,
        memberHeight: m.height,
      };
    });
  });

  const allBoxRects = Array.from(boxMap.values());

  // Compute final exact (fromPorts, toPorts) using final box.y + portOffsetY
  const fromPorts = new Map<string, LayoutPoint>();
  const toPorts = new Map<string, LayoutPoint>();
  validEdges.forEach((edge) => {
    const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
    fromPorts.set(edge.id, {
      x: fromPortX.get(edge.id) ?? fBox.x + fBox.width,
      y: fBox.y + (fromPortOffsetY.get(edge.id) ?? fBox.height / 2),
    });
    toPorts.set(edge.id, {
      x: toPortX.get(edge.id) ?? tBox.x,
      y: tBox.y + (toPortOffsetY.get(edge.id) ?? tBox.height / 2),
    });
  });

  // 7. Route all edges with crossing-minimized channel assignment & zero shared strokes
  const edgePaths: LayoutEdgePath[] = [];

  // Track horizontal bus Ys for multi-col skip edges so no two skip edges share a horizontal stroke
  const usedSkipCorridorYs: number[] = [];
  const overlapsCrossHorizY = (cy: number, fLayer: number, tLayer: number): boolean =>
    crossColForward.some((ce) => {
      const cf = boxMap.get(nodeToBoxId.get(ce.from)!)!.layer;
      const ct = boxMap.get(nodeToBoxId.get(ce.to)!)!.layer;
      if (ct <= fLayer || cf >= tLayer) return false;
      const cfy = fromPorts.get(ce.id)!.y;
      const cty = toPorts.get(ce.id)!.y;
      return Math.abs(cy - cfy) < 10 || Math.abs(cy - cty) < 10;
    });
  const claimUniqueCorridorY = (desiredY: number, fLayer = 0, tLayer = 4): number => {
    let y = desiredY;
    for (let step = 0; step < 16; step++) {
      const collides =
        usedSkipCorridorYs.some((uy) => Math.abs(uy - y) < 12) ||
        overlapsCrossHorizY(y, fLayer, tLayer);
      if (!collides) break;
      const offset = Math.ceil((step + 1) / 2) * 12;
      y = step % 2 === 0 ? desiredY - offset : desiredY + offset;
    }
    usedSkipCorridorYs.push(y);
    return y;
  };

  let topCorridorCount = 0;
  let bottomCorridorCount = 0;

  // Pre-assign exitY / enterY clearances and direct-stack midY bands BEFORE multi-column routing
  // so skip-corridor horizontal lanes never overlap same-column exit/enter turns or stack jogs.
  const exitDepthRank = new Map<string, number>();
  const enterDepthRank = new Map<string, number>();
  const skipSortedForDepth = [...sameColBottomTopSkipEdges].sort((a, b) => skipSpanOf(b) - skipSpanOf(a));
  const boxExitCounter = new Map<string, number>();
  const boxEnterCounter = new Map<string, number>();
  skipSortedForDepth.forEach((e) => {
    const fb = nodeToBoxId.get(e.from)!;
    const tb = nodeToBoxId.get(e.to)!;
    const exKey = fb;
    const enKey = tb;
    const exIdx = boxExitCounter.get(exKey) ?? 0;
    const enIdx = boxEnterCounter.get(enKey) ?? 0;
    boxExitCounter.set(exKey, exIdx + 1);
    boxEnterCounter.set(enKey, enIdx + 1);
    exitDepthRank.set(e.id, exIdx);
    enterDepthRank.set(e.id, enIdx);
  });

  const skipExitYByEdgeId = new Map<string, number>();
  const skipEnterYByEdgeId = new Map<string, number>();
  sameColBottomTopSkipEdges.forEach((edge) => {
    const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
    const skipPad = pathwayGrouped ? 16 : 10;
    const skipStep = pathwayGrouped ? 18 : 10;
    let exitY = fBox.y + fBox.height + skipPad + (exitDepthRank.get(edge.id) ?? 0) * skipStep;
    let enterY = tBox.y - skipPad - (enterDepthRank.get(edge.id) ?? 0) * skipStep;
    if (pathwayGrouped) {
      const column = (boxesByLayer.get(fBox.layer) ?? []).slice().sort((a, b) => a.y - b.y);
      const fIdx = column.findIndex((b) => b.id === fBox.id);
      const tIdx = column.findIndex((b) => b.id === tBox.id);
      const below = fIdx >= 0 ? column[fIdx + 1] : undefined;
      const above = tIdx > 0 ? column[tIdx - 1] : undefined;
      if (below) exitY = Math.min(exitY, below.y - 6);
      exitY = Math.max(exitY, fBox.y + fBox.height + 6);
      if (above) enterY = Math.max(enterY, above.y + above.height + 6);
      enterY = Math.min(enterY, tBox.y - 6);
    }
    skipExitYByEdgeId.set(edge.id, exitY);
    skipEnterYByEdgeId.set(edge.id, enterY);
    usedSkipCorridorYs.push(exitY, enterY);
  });

  const directStackMidYByEdgeId = new Map<string, number>();
  const occupiedVerticalGaps = new Set<string>();
  const occupiedGapYRangesByCol = new Map<number, Array<{ y1: number; y2: number }>>();
  directStackEdges.forEach((de) => {
    const fb = nodeToBoxId.get(de.from);
    const tb = nodeToBoxId.get(de.to);
    if (fb && tb) {
      occupiedVerticalGaps.add(`${fb}->${tb}`);
      const fBox = boxMap.get(fb)!;
      const tBox = boxMap.get(tb)!;
      const kOut = bottomSkipCountByBox.get(fb) ?? 0;
      const kIn = topSkipCountByBox.get(tb) ?? 0;
      const bandTop = fBox.y + fBox.height + (kOut > 0 ? 12 + kOut * 10 : 8);
      const bandBot = tBox.y - (kIn > 0 ? 12 + kIn * 10 : 8);
      const midY = (bandTop + bandBot) / 2;
      directStackMidYByEdgeId.set(de.id, midY);
      usedSkipCorridorYs.push(midY);
      const list = occupiedGapYRangesByCol.get(fBox.layer) ?? [];
      list.push({ y1: fBox.y + fBox.height - 6, y2: tBox.y + 6 });
      occupiedGapYRangesByCol.set(fBox.layer, list);
    }
  });

  const crossesOccupiedStackGap = (cy: number, fromLayer: number, toLayer: number): boolean => {
    for (let l = fromLayer + 1; l < toLayer; l++) {
      const ranges = occupiedGapYRangesByCol.get(l) ?? [];
      if (ranges.some((r) => cy >= r.y1 && cy <= r.y2)) return true;
    }
    return false;
  };

  interface CrossSkeleton {
    edge: CausalEdge;
    fBox: LayoutNodeBox;
    tBox: LayoutNodeBox;
    fromPort: LayoutPoint;
    toPort: LayoutPoint;
    mode: 'flat' | 'single' | 'skip-direct' | 'skip-corridor';
    corridorY?: number;
    exitLaneX: number;
    enterLaneX: number;
  }

  interface GapRiser {
    gapIdx: number;
    kind: 'exit' | 'single' | 'enter';
    yStart: number;
    yEnd: number;
    assign: (x: number) => void;
  }

  const skeletons: CrossSkeleton[] = [];
  const gapRisers: GapRiser[][] = Array.from({ length: Math.max(1, columnCount - 1) }, () => []);

  // Process shorter/topmost multi-col edges cleanly before bottom edges
  const crossOrderedForCorridor = [...crossColForward].sort((a, b) => {
    const fa = fromPorts.get(a.id)!.y;
    const fb = fromPorts.get(b.id)!.y;
    const ta = toPorts.get(a.id)!.y;
    const tb = toPorts.get(b.id)!.y;
    return (fa + ta) / 2 - (fb + tb) / 2;
  });

  crossOrderedForCorridor.forEach((edge) => {
    const fInfo = nodeToBox[edge.from];
    const tInfo = nodeToBox[edge.to];
    const fBox = boxMap.get(fInfo.boxId)!;
    const tBox = boxMap.get(tInfo.boxId)!;
    const fromPort = fromPorts.get(edge.id)!;
    const toPort = toPorts.get(edge.id)!;
    const spansMultipleCols = tBox.layer - fBox.layer > 1;
    const midGapX = (gapCrossStartX[fBox.layer] + gapCrossEndX[fBox.layer]) / 2;
    const midEnterX = (gapCrossStartX[tBox.layer - 1] + gapCrossEndX[tBox.layer - 1]) / 2;

    const skel: CrossSkeleton = {
      edge,
      fBox,
      tBox,
      fromPort,
      toPort,
      mode: 'single',
      exitLaneX: midGapX,
      enterLaneX: midEnterX,
    };

    if (!spansMultipleCols) {
      if (Math.abs(fromPort.y - toPort.y) < (pathwayGrouped ? 2.2 : 0.9)) {
        skel.mode = 'flat';
      } else {
        skel.mode = 'single';
        gapRisers[fBox.layer].push({
          gapIdx: fBox.layer,
          kind: 'single',
          yStart: fromPort.y,
          yEnd: toPort.y,
          assign: (x) => {
            skel.exitLaneX = x;
          },
        });
      }
    } else {
      const flatMultiColCandidate: LayoutPoint[] = [fromPort, toPort];
      const directCandidate: LayoutPoint[] = [
        fromPort,
        { x: midGapX, y: fromPort.y },
        { x: midGapX, y: toPort.y },
        toPort,
      ];
      if (
        Math.abs(fromPort.y - toPort.y) < 0.9 &&
        !pathHitsAnyOtherBox(flatMultiColCandidate, allBoxRects, fBox.id, tBox.id) &&
        !crossesOccupiedStackGap(fromPort.y, fBox.layer, tBox.layer)
      ) {
        skel.mode = 'flat';
      } else if (
        !pathHitsAnyOtherBox(directCandidate, allBoxRects, fBox.id, tBox.id) &&
        !crossesOccupiedStackGap(toPort.y, fBox.layer, tBox.layer)
      ) {
        skel.mode = 'skip-direct';
        gapRisers[fBox.layer].push({
          gapIdx: fBox.layer,
          kind: 'single',
          yStart: fromPort.y,
          yEnd: toPort.y,
          assign: (x) => {
            skel.exitLaneX = x;
          },
        });
      } else {
        const targetMidY = (fromPort.y + toPort.y) / 2;
        const candidateYs: number[] = [];

        for (let l = fBox.layer + 1; l < tBox.layer; l++) {
          const list = boxesByLayer.get(l) ?? [];
          for (let i = 0; i < list.length - 1; i++) {
            if (occupiedVerticalGaps.has(`${list[i].id}->${list[i + 1].id}`)) continue;
            const gapTop = list[i].y + list[i].height;
            const gapBot = list[i + 1].y;
            if (gapBot - gapTop < 24) continue;
            const gapMid = (gapTop + gapBot) / 2;
            const cands = [gapMid, gapMid - 10, gapMid + 10].filter(
              (cy) => cy >= gapTop + 12 && cy <= gapBot - 12,
            );
            candidateYs.push(...cands);
          }
        }
        candidateYs.sort((a, b) => Math.abs(a - targetMidY) - Math.abs(b - targetMidY));

        const topRailHint = Math.max(
          columnHeaderY + COLUMN_HEADER_HEIGHT + 10,
          nodeStartY - 16 - topCorridorCount * 15,
        );
        const bottomRailHint = maxContentBottom + 16 + bottomCorridorCount * 16;
        const outerHint =
          Math.abs(targetMidY - topRailHint) <= Math.abs(targetMidY - bottomRailHint)
            ? topRailHint
            : bottomRailHint;

        let foundClearY: number | null = null;
        for (const cy of candidateYs) {
          if (
            Math.abs(cy - outerHint) > 120 &&
            Math.abs(cy - targetMidY) > Math.abs(outerHint - targetMidY) + 40
          ) {
            break;
          }
          if (crossesOccupiedStackGap(cy, fBox.layer, tBox.layer)) continue;
          if (overlapsCrossHorizY(cy, fBox.layer, tBox.layer)) continue;
          if (Math.abs(cy - fromPort.y) < 14 || Math.abs(cy - toPort.y) < 14) continue;
          if (usedSkipCorridorYs.some((uy) => Math.abs(uy - cy) < 12)) continue;
          const testPts: LayoutPoint[] = [
            fromPort,
            { x: midGapX, y: fromPort.y },
            { x: midGapX, y: cy },
            { x: midEnterX, y: cy },
            { x: midEnterX, y: toPort.y },
            toPort,
          ];
          if (!pathHitsAnyOtherBox(testPts, allBoxRects, fBox.id, tBox.id)) {
            foundClearY = cy;
            usedSkipCorridorYs.push(cy);
            break;
          }
        }

        let railY: number;
        if (foundClearY !== null) {
          railY = foundClearY;
        } else {
          const useBottom = targetMidY > (nodeStartY + maxContentBottom) / 2;
          if (useBottom) {
            railY = claimUniqueCorridorY(
              maxContentBottom + 16 + bottomCorridorCount * 16,
              fBox.layer,
              tBox.layer,
            );
            bottomCorridorCount += 1;
          } else {
            railY = claimUniqueCorridorY(
              Math.max(
                columnHeaderY + COLUMN_HEADER_HEIGHT + 10,
                nodeStartY - 16 - topCorridorCount * 15,
              ),
              fBox.layer,
              tBox.layer,
            );
            topCorridorCount += 1;
          }
        }

        skel.mode = 'skip-corridor';
        skel.corridorY = railY;
        gapRisers[fBox.layer].push({
          gapIdx: fBox.layer,
          kind: 'exit',
          yStart: fromPort.y,
          yEnd: railY,
          assign: (x) => {
            skel.exitLaneX = x;
          },
        });
        gapRisers[tBox.layer - 1].push({
          gapIdx: tBox.layer - 1,
          kind: 'enter',
          yStart: railY,
          yEnd: toPort.y,
          assign: (x) => {
            skel.enterLaneX = x;
          },
        });
      }
    }
    skeletons.push(skel);
  });

  // Phase 2: Directional Yoshimura-Kuh lane ordering inside each gap
  for (let g = 0; g < columnCount - 1; g++) {
    const risers = gapRisers[g];
    if (risers.length === 0) continue;
    const startX = gapCrossStartX[g];
    const endX = gapCrossEndX[g];
    const usable = Math.max(16, endX - startX);

    const riserSortTuple = (r: GapRiser): [number, number] => {
      if (r.kind === 'enter') {
        // Rightmost enter lanes go to topmost yEnd when arriving from above (yStart < yEnd)
        return r.yStart < r.yEnd ? [3, -r.yEnd] : [2, r.yEnd];
      }
      // Exit / single risers: UP-going sorted ascending yStart, DOWN-going sorted descending yStart
      return r.yEnd < r.yStart ? [0, r.yStart] : [1, -r.yStart];
    };

    risers.sort((a, b) => {
      const [ba, ka] = riserSortTuple(a);
      const [bb, kb] = riserSortTuple(b);
      if (ba !== bb) return ba - bb;
      return ka - kb;
    });

    // Local crossing-safety & crossing-count refinement:
    // For two risers in the same gap, check whether crossing occurs dangerously close (<10px)
    // to a bend or port, or adds unnecessary crossings when swapping lanes fixes it.
    const pairPenalty = (left: GapRiser, right: GapRiser): number => {
      const lMinY = Math.min(left.yStart, left.yEnd);
      const lMaxY = Math.max(left.yStart, left.yEnd);
      const rMinY = Math.min(right.yStart, right.yEnd);
      const rMaxY = Math.max(right.yStart, right.yEnd);

      let pen = 0;
      // Right riser's left-side horizontal (yStart) crosses left riser's vertical [lMinY, lMaxY]
      if (right.yStart > lMinY + 0.5 && right.yStart < lMaxY - 0.5) {
        const clearance = Math.min(right.yStart - lMinY, lMaxY - right.yStart);
        pen += clearance < 10 ? 1000 + (10 - clearance) : 1;
      }
      // Left riser's right-side horizontal (yEnd) crosses right riser's vertical [rMinY, rMaxY]
      if (left.yEnd > rMinY + 0.5 && left.yEnd < rMaxY - 0.5) {
        const clearance = Math.min(left.yEnd - rMinY, rMaxY - left.yEnd);
        pen += clearance < 10 ? 1000 + (10 - clearance) : 1;
      }
      return pen;
    };

    for (let pass = 0; pass < risers.length; pass++) {
      let swapped = false;
      for (let i = 0; i < risers.length - 1; i++) {
        const a = risers[i];
        const b = risers[i + 1];
        if (pairPenalty(b, a) + 0.01 < pairPenalty(a, b)) {
          risers[i] = b;
          risers[i + 1] = a;
          swapped = true;
        }
      }
      if (!swapped) break;
    }

    risers.forEach((r, idx) => {
      if (pathwayGrouped) {
        const spacing =
          risers.length <= 1
            ? usable
            : Math.max(pathwayTrackGap, usable / (risers.length + 1));
        const x =
          risers.length === 1
            ? startX + usable / 2
            : startX + spacing * (idx + 1);
        r.assign(Math.max(startX + 12, Math.min(endX - 12, x)));
        return;
      }
      const x =
        risers.length === 1
          ? startX + usable / 2
          : startX + (usable / risers.length) * (idx + 0.5);
      r.assign(x);
    });
  }

  // A pathway turn stays on its own lane across the gap. Clustering every turn
  // beside the target column leaves a stack of parallel tracks that cannot be followed.
  if (pathwayGrouped) {
    const placed: Array<{ x: number; y0: number; y1: number }> = [];
    const laneClear = (x: number, y0: number, y1: number) =>
      !placed.some(
        (lane) =>
          Math.abs(lane.x - x) < pathwayTrackGap &&
          Math.min(lane.y1, Math.max(y0, y1)) - Math.max(lane.y0, Math.min(y0, y1)) > -48,
      );
    const keepOrShift = (skel: CrossSkeleton, preferred: number, y0: number, y1: number) => {
      const minX = skel.fBox.x + skel.fBox.width + 28;
      const maxX = Math.max(minX + 16, skel.tBox.x - 32);
      const pathClear = (x: number) => {
        const pts: LayoutPoint[] = [
          skel.fromPort,
          { x, y: y0 },
          { x, y: y1 },
          { x: skel.toPort.x, y: y1 },
        ];
        return !pathHitsAnyOtherBox(pts, allBoxRects, skel.fBox.id, skel.tBox.id);
      };
      const candidates: number[] = [];
      const start = Math.max(minX, Math.min(maxX, preferred));
      candidates.push(start);
      for (let step = 1; step <= 40; step++) {
        candidates.push(start + step * 8, start - step * 8);
      }
      const chosen =
        candidates.find((x) => x >= minX && x <= maxX && laneClear(x, y0, y1) && pathClear(x)) ??
        candidates.find((x) => x >= minX && x <= maxX && pathClear(x));
      const x = chosen ?? start;
      placed.push({ x, y0: Math.min(y0, y1), y1: Math.max(y0, y1) });
      return x;
    };
    skeletons.forEach((skel) => {
      if (skel.mode === 'single' || skel.mode === 'skip-direct') {
        const x = keepOrShift(skel, skel.exitLaneX, skel.fromPort.y, skel.toPort.y);
        skel.exitLaneX = x;
        skel.enterLaneX = x;
        return;
      }
      if (skel.mode === 'skip-corridor' && skel.corridorY != null) {
        skel.exitLaneX = keepOrShift(skel, skel.exitLaneX, skel.fromPort.y, skel.corridorY);
        skel.enterLaneX = keepOrShift(skel, skel.enterLaneX, skel.corridorY, skel.toPort.y);
      }
    });
  }

  skeletons.forEach((skel) => {
    const { edge, fBox, tBox, fromPort, toPort, mode, corridorY, exitLaneX, enterLaneX } = skel;
    let points: LayoutPoint[];
    if (mode === 'flat') {
      points = [fromPort, toPort];
    } else if (mode === 'single' || mode === 'skip-direct') {
      points = [
        fromPort,
        { x: exitLaneX, y: fromPort.y },
        { x: exitLaneX, y: toPort.y },
        toPort,
      ];
    } else {
      const cy = corridorY!;
      points = [
        fromPort,
        { x: exitLaneX, y: fromPort.y },
        { x: exitLaneX, y: cy },
        { x: enterLaneX, y: cy },
        { x: enterLaneX, y: toPort.y },
        toPort,
      ];
    }

    points = simplifyCollinearPoints(points);
    edgePaths.push({
      edgeId: edge.id,
      edge,
      fromNodeId: edge.from,
      toNodeId: edge.to,
      fromBoxId: fBox.id,
      toBoxId: tBox.id,
      fromPort,
      toPort,
      points,
      pathD: pointsToSvgPath(points),
      labelPoint: { x: (fromPort.x + toPort.x) / 2, y: (fromPort.y + toPort.y) / 2 },
      bridges: [],
      isFeedback: false,
    });
  });

  // 7a-left. Column 1 to Column 0 metabolism edges use left source ports and right target ports
  const leftwardByGap = new Map<number, CausalEdge[]>();
  crossColLeftward.forEach((edge) => {
    const tInfo = nodeToBox[edge.to];
    const tBox = boxMap.get(tInfo.boxId)!;
    const gapIdx = Math.min(tBox.layer, Math.max(0, columnCount - 2));
    const list = leftwardByGap.get(gapIdx) ?? [];
    list.push(edge);
    leftwardByGap.set(gapIdx, list);
  });
  leftwardByGap.forEach((gapEdges, gapIdx) => {
    gapEdges.sort((a, b) => {
      const fa = fromPorts.get(a.id)!.y;
      const fb = fromPorts.get(b.id)!.y;
      if (Math.abs(fa - fb) > 0.5) return fa - fb;
      return toPorts.get(a.id)!.y - toPorts.get(b.id)!.y;
    });
    const gapLabelW = gapEdges.reduce((max, edge) => {
      const label = edge.displayLabel ?? edge.verb;
      return Math.max(max, label.length * 6.2 + 18);
    }, 0);
    gapEdges.forEach((edge, laneIdx) => {
    const fInfo = nodeToBox[edge.from];
    const tInfo = nodeToBox[edge.to];
    const fBox = boxMap.get(fInfo.boxId)!;
    const tBox = boxMap.get(tInfo.boxId)!;
    const fromPort = fromPorts.get(edge.id)!;
    const toPort = toPorts.get(edge.id)!;
    const startX = gapCrossStartX[gapIdx] ?? tBox.x + tBox.width + 20;
    const endX = gapCrossEndX[gapIdx] ?? fromPort.x - 20;
    // Keep a drug-side stub long enough for the widest label in this gap, then step lanes left.
    const preferredMidX = fromPort.x - gapLabelW - 22 - laneIdx * LANE_SPACING_X;
    const midGapX = Math.min(endX - 10, Math.max(startX + 10, preferredMidX));
    let points: LayoutPoint[];
    if (Math.abs(fromPort.y - toPort.y) < 0.9) {
      points = [fromPort, toPort];
    } else {
      points = [
        fromPort,
        { x: midGapX, y: fromPort.y },
        { x: midGapX, y: toPort.y },
        toPort,
      ];
    }
    points = simplifyCollinearPoints(points);
    edgePaths.push({
      edgeId: edge.id,
      edge,
      fromNodeId: edge.from,
      toNodeId: edge.to,
      fromBoxId: fBox.id,
      toBoxId: tBox.id,
      fromPort,
      toPort,
      points,
      pathD: pointsToSvgPath(points),
      labelPoint: { x: (fromPort.x + toPort.x) / 2, y: (fromPort.y + toPort.y) / 2 },
      bridges: [],
      isFeedback: false,
    });
    });
  });

  // 7b. Direct adjacent stacked same-column edges (bottom -> top ports)
  directStackEdges.forEach((edge) => {
    const fInfo = nodeToBox[edge.from];
    const tInfo = nodeToBox[edge.to];
    const fBox = boxMap.get(fInfo.boxId)!;
    const tBox = boxMap.get(tInfo.boxId)!;
    const fromPort = fromPorts.get(edge.id)!;
    const toPort = toPorts.get(edge.id)!;
    let points: LayoutPoint[];
    if (Math.abs(fromPort.x - toPort.x) < 0.8) {
      points = [fromPort, toPort];
    } else {
      const midY = directStackMidYByEdgeId.get(edge.id) ?? (fromPort.y + toPort.y) / 2;
      points = [fromPort, { x: fromPort.x, y: midY }, { x: toPort.x, y: midY }, toPort];
    }
    points = simplifyCollinearPoints(points);
    edgePaths.push({
      edgeId: edge.id,
      edge,
      fromNodeId: edge.from,
      toNodeId: edge.to,
      fromBoxId: fBox.id,
      toBoxId: tBox.id,
      fromPort,
      toPort,
      points,
      pathD: pointsToSvgPath(points),
      labelPoint: { x: (fromPort.x + toPort.x) / 2, y: (fromPort.y + toPort.y) / 2 - 2 },
      bridges: [],
      isFeedback: false,
    });
  });

  // 7c. Non-adjacent same-column edges (bottom -> top for forward skip edges; side gutter for feedback/fallback)
  const gutterLaneUsed = new Map<string, number>();
  const allocGutterRailX = (layer: number, side: 'left' | 'right'): number => {
    const key = `${layer}::${side}`;
    const idx = gutterLaneUsed.get(key) ?? 0;
    gutterLaneUsed.set(key, idx + 1);
    const colLeft = colXs[layer];
    const clear = pathwayGrouped ? 56 : GUTTER_CLEAR_OFFSET_X;
    return side === 'right'
      ? colLeft + BOX_WIDTH + clear + idx * laneSpacingX
      : colLeft - clear - idx * laneSpacingX;
  };

  const sortedCorridorEdges = [...allLocalCorridorEdges].sort((a, b) => {
    const spanA = Math.abs((fromPorts.get(a.id)?.y ?? 0) - (toPorts.get(a.id)?.y ?? 0));
    const spanB = Math.abs((fromPorts.get(b.id)?.y ?? 0) - (toPorts.get(b.id)?.y ?? 0));
    if (Math.abs(spanA - spanB) > 1) return spanA - spanB;
    return (fromPorts.get(a.id)?.y ?? 0) - (fromPorts.get(b.id)?.y ?? 0);
  });

  sortedCorridorEdges.forEach((edge) => {
    const fInfo = nodeToBox[edge.from];
    const tInfo = nodeToBox[edge.to];
    const fBox = boxMap.get(fInfo.boxId)!;
    const tBox = boxMap.get(tInfo.boxId)!;
    const side = gutterSideByEdgeId.get(edge.id) ?? 'right';
    const railX = allocGutterRailX(fBox.layer, side);
    const fromPort = fromPorts.get(edge.id)!;
    const toPort = toPorts.get(edge.id)!;

    let rawPoints: LayoutPoint[];
    if (isBottomTopSkipSet.has(edge.id)) {
      const skipPad = pathwayGrouped ? 16 : 10;
      const exitY = skipExitYByEdgeId.get(edge.id) ?? fBox.y + fBox.height + skipPad;
      const enterY = skipEnterYByEdgeId.get(edge.id) ?? tBox.y - skipPad;
      rawPoints = [
        fromPort,
        { x: fromPort.x, y: exitY },
        { x: railX, y: exitY },
        { x: railX, y: enterY },
        { x: toPort.x, y: enterY },
        toPort,
      ];
    } else {
      rawPoints = [
        fromPort,
        { x: railX, y: fromPort.y },
        { x: railX, y: toPort.y },
        toPort,
      ];
    }

    const points = simplifyCollinearPoints(rawPoints);
    edgePaths.push({
      edgeId: edge.id,
      edge,
      fromNodeId: edge.from,
      toNodeId: edge.to,
      fromBoxId: fBox.id,
      toBoxId: tBox.id,
      fromPort,
      toPort,
      points,
      pathD: pointsToSvgPath(points),
      labelPoint: { x: railX, y: (fromPort.y + toPort.y) / 2 },
      bridges: [],
      isFeedback: edge.isFeedback,
    });
  });

  // 7d. Feedback & reverse edges via dedicated non-overlapping risers + outer buses
  const routeBypassGroup = (group: CausalEdge[], busSide: 'top' | 'bottom') => {
    const baseBusY =
      busSide === 'top'
        ? columnHeaderY + COLUMN_HEADER_HEIGHT + 16
        : maxContentBottom + 28 + bottomCorridorCount * 16 + 10;

    group.forEach((edge, idx) => {
      const fInfo = nodeToBox[edge.from];
      const tInfo = nodeToBox[edge.to];
      const fBox = boxMap.get(fInfo.boxId)!;
      const tBox = boxMap.get(tInfo.boxId)!;
      const sides = edgeSides.get(edge.id)!;
      const fromPort = fromPorts.get(edge.id)!;
      const toPort = toPorts.get(edge.id)!;
      const busY = claimUniqueCorridorY(baseBusY + idx * FEEDBACK_LANE_GAP);

      const pts: LayoutPoint[] = [fromPort];
      if (sides.fromSide === 'left' || sides.fromSide === 'right') {
        const fromRiserX = allocGutterRailX(fBox.layer, sides.fromSide);
        pts.push({ x: fromRiserX, y: fromPort.y }, { x: fromRiserX, y: busY });
      } else {
        pts.push({ x: fromPort.x, y: busY });
      }

      if (sides.toSide === 'left' || sides.toSide === 'right') {
        const toRiserX = allocGutterRailX(tBox.layer, sides.toSide);
        pts.push({ x: toRiserX, y: busY }, { x: toRiserX, y: toPort.y });
      } else {
        pts.push({ x: toPort.x, y: busY });
      }
      pts.push(toPort);

      const points = simplifyCollinearPoints(pts);
      edgePaths.push({
        edgeId: edge.id,
        edge,
        fromNodeId: edge.from,
        toNodeId: edge.to,
        fromBoxId: fBox.id,
        toBoxId: tBox.id,
        fromPort,
        toPort,
        points,
        pathD: pointsToSvgPath(points),
        labelPoint: { x: (fromPort.x + toPort.x) / 2, y: busY },
        bridges: [],
        isFeedback: edge.isFeedback,
      });
    });
  };

  // Reverse forward edges leave the source horizontally when a clear channel exists.
  // The vertical turn sits beside the target, so the line can be followed from card to card.
  if (pathwayGrouped) {
  const reverseEnterUsed = new Map<number, number>();
  const reverseExitUsed = new Map<number, number>();
  const claimReverseEnterX = (layer: number): number => {
    const idx = reverseEnterUsed.get(layer) ?? 0;
    reverseEnterUsed.set(layer, idx + 1);
    const rails = (rightGutterEdgesByLayer.get(layer)?.length ?? 0) + (rightFbCountByLayer.get(layer) ?? 0);
    return colXs[layer] + BOX_WIDTH + GUTTER_CLEAR_OFFSET_X + rails * laneSpacingX + 24 + idx * pathwayTrackGap;
  };
  const claimReverseExitX = (layer: number): number => {
    const idx = reverseExitUsed.get(layer) ?? 0;
    reverseExitUsed.set(layer, idx + 1);
    return colXs[layer] - (leftGutterWidth[layer] ?? 0) - 28 - idx * pathwayTrackGap;
  };
  const usedReverseChannelYs: number[] = [];
  const reversePathConflicts = (points: LayoutPoint[], edgeId: string): boolean => {
    for (const other of edgePaths) {
      if (other.edgeId === edgeId) continue;
      for (let i = 0; i < points.length - 1; i++) {
        for (let j = 0; j < other.points.length - 1; j++) {
          if (segmentsShareStroke(points[i], points[i + 1], other.points[j], other.points[j + 1])) {
            return true;
          }
        }
      }
      for (const port of [other.fromPort, other.toPort]) {
        for (let i = 0; i < points.length - 1; i++) {
          const a = points[i];
          const b = points[i + 1];
          const ownsPort =
            (Math.abs(a.x - port.x) < 1.2 && Math.abs(a.y - port.y) < 1.2) ||
            (Math.abs(b.x - port.x) < 1.2 && Math.abs(b.y - port.y) < 1.2);
          if (ownsPort) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len2 = dx * dx + dy * dy;
          const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((port.x - a.x) * dx + (port.y - a.y) * dy) / len2));
          const dist = Math.hypot(port.x - (a.x + dx * t), port.y - (a.y + dy * t));
          if (dist < 14) return true;
        }
      }
    }
    return false;
  };
  const reverseOrdered = [...reverseForward].sort((a, b) => {
    const aMid = ((fromPorts.get(a.id)?.y ?? 0) + (toPorts.get(a.id)?.y ?? 0)) / 2;
    const bMid = ((fromPorts.get(b.id)?.y ?? 0) + (toPorts.get(b.id)?.y ?? 0)) / 2;
    return aMid - bMid || a.id.localeCompare(b.id);
  });
  reverseOrdered.forEach((edge, edgeIdx) => {
    const fBox = boxMap.get(nodeToBoxId.get(edge.from)!)!;
    const tBox = boxMap.get(nodeToBoxId.get(edge.to)!)!;
    const fromPort = fromPorts.get(edge.id)!;
    const toPort = toPorts.get(edge.id)!;
    const span = fBox.layer - tBox.layer;
    const candidates = [fromPort.y, toPort.y];
    for (let layer = tBox.layer; layer <= fBox.layer; layer++) {
      const column = (boxesByLayer.get(layer) ?? []).slice().sort((a, b) => a.y - b.y);
      column.forEach((box, idx) => {
        candidates.push(box.y - 20, box.y + box.height + 20);
        const next = column[idx + 1];
        if (next && next.y - (box.y + box.height) >= 28) {
          candidates.push((box.y + box.height + next.y) / 2);
        }
      });
    }
    candidates.sort((a, b) => {
      const aSource = Math.abs(a - fromPort.y);
      const bSource = Math.abs(b - fromPort.y);
      if (Math.abs(aSource - bSource) > 0.5) return aSource - bSource;
      return Math.abs(a - toPort.y) - Math.abs(b - toPort.y);
    });

    const buildPoints = (channelY: number, exitX: number, enterX: number): LayoutPoint[] => {
      if (span === 1 && Math.abs(fromPort.y - toPort.y) < 0.9) {
        return simplifyCollinearPoints([fromPort, toPort]);
      }
      const pts: LayoutPoint[] = [fromPort];
      if (Math.abs(channelY - fromPort.y) > 0.8) {
        pts.push({ x: exitX, y: fromPort.y });
        pts.push({ x: exitX, y: channelY });
        pts.push({ x: enterX, y: channelY });
      } else {
        pts.push({ x: enterX, y: fromPort.y });
      }
      if (Math.abs(channelY - toPort.y) > 0.8) pts.push({ x: enterX, y: toPort.y });
      pts.push(toPort);
      return simplifyCollinearPoints(pts);
    };

    let points: LayoutPoint[] | null = null;
    const nextEnterX = () => {
      const idx = reverseEnterUsed.get(tBox.layer) ?? 0;
      const rails = (rightGutterEdgesByLayer.get(tBox.layer)?.length ?? 0) + (rightFbCountByLayer.get(tBox.layer) ?? 0);
      return colXs[tBox.layer] + BOX_WIDTH + GUTTER_CLEAR_OFFSET_X + rails * laneSpacingX + 24 + idx * pathwayTrackGap;
    };
    const nextExitX = () => {
      const idx = reverseExitUsed.get(fBox.layer) ?? 0;
      return colXs[fBox.layer] - (leftGutterWidth[fBox.layer] ?? 0) - 28 - idx * pathwayTrackGap;
    };
    for (const channelY of candidates) {
      const sharesChannel = usedReverseChannelYs.some((used) => Math.abs(used - channelY) < 32);
      if (sharesChannel && Math.abs(channelY - fromPort.y) > 0.8 && Math.abs(channelY - toPort.y) > 0.8) continue;
      const enterX = nextEnterX();
      const exitX = nextExitX();
      const candidate = buildPoints(channelY, exitX, enterX);
      let candidatePoints = candidate;
      if (pathHitsAnyOtherBox(candidate, allBoxRects, fBox.id, tBox.id)) continue;
      if (reversePathConflicts(candidate, edge.id)) {
        let repaired: LayoutPoint[] | null = null;
        for (const dy of [10, -10, 14, -14, 18, -18]) {
          if (candidate.length < 3) break;
          const last = candidate[candidate.length - 1];
          const corner = candidate[candidate.length - 2];
          const before = candidate[candidate.length - 3];
          if (Math.abs(corner.y - last.y) >= 0.5 || Math.abs(before.x - corner.x) >= 0.5) break;
          const dir = last.x >= corner.x ? 1 : -1;
          const jogX = last.x - dir * 22;
          if (dir === 1 && jogX <= corner.x + 12) continue;
          if (dir === -1 && jogX >= corner.x - 12) continue;
          const next = candidate.slice(0, -2).map((pt) => ({ ...pt }));
          next.push({ x: corner.x, y: corner.y + dy });
          next.push({ x: jogX, y: corner.y + dy });
          next.push({ x: jogX, y: last.y });
          next.push({ x: last.x, y: last.y });
          const simplified = simplifyCollinearPoints(next);
          if (pathHitsAnyOtherBox(simplified, allBoxRects, fBox.id, tBox.id)) continue;
          if (reversePathConflicts(simplified, edge.id)) continue;
          repaired = simplified;
          break;
        }
        if (!repaired) continue;
        candidatePoints = repaired;
      } else {
        candidatePoints = candidate;
      }
      claimReverseEnterX(tBox.layer);
      if (Math.abs(channelY - fromPort.y) > 0.8) claimReverseExitX(fBox.layer);
      points = candidatePoints;
      usedReverseChannelYs.push(channelY);
      break;
    }
    if (!points) {
      const channelY = maxContentBottom + 40 + edgeIdx * pathwayTrackGap;
      const enterX = claimReverseEnterX(tBox.layer);
      const exitX = claimReverseExitX(fBox.layer);
      points = buildPoints(channelY, exitX, enterX);
      usedReverseChannelYs.push(channelY);
    }

    let labelX = (fromPort.x + toPort.x) / 2;
    let labelY = (fromPort.y + toPort.y) / 2;
    let longest = -1;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      if (Math.abs(a.y - b.y) > 0.6) continue;
      const len = Math.abs(a.x - b.x);
      if (len > longest) {
        longest = len;
        labelX = (a.x + b.x) / 2;
        labelY = a.y;
      }
    }

    edgePaths.push({
      edgeId: edge.id,
      edge,
      fromNodeId: edge.from,
      toNodeId: edge.to,
      fromBoxId: fBox.id,
      toBoxId: tBox.id,
      fromPort,
      toPort,
      points,
      pathD: pointsToSvgPath(points),
      labelPoint: { x: labelX, y: labelY },
      bridges: [],
      isFeedback: false,
    });
  });
  }

  routeBypassGroup(topFeedbackEdges, 'top');
  routeBypassGroup(bottomFeedbackEdges, 'bottom');

  // A reverse run that turns within 8px of a crossing cannot be bridged. Step the long
  // horizontal off the port height so the corner sits clear of the crossing.
  if (pathwayGrouped) {
    const closeCornerCrossing = (points: LayoutPoint[], edgeId: string): boolean => {
      for (const other of edgePaths) {
        if (other.edgeId === edgeId) continue;
        for (let i = 0; i < points.length - 1; i++) {
          const a1 = points[i];
          const a2 = points[i + 1];
          if (Math.abs(a1.y - a2.y) >= 0.5) continue;
          const hy = a1.y;
          const minX = Math.min(a1.x, a2.x);
          const maxX = Math.max(a1.x, a2.x);
          for (let j = 0; j < other.points.length - 1; j++) {
            const b1 = other.points[j];
            const b2 = other.points[j + 1];
            if (Math.abs(b1.x - b2.x) >= 0.5) continue;
            const vx = b1.x;
            const minY = Math.min(b1.y, b2.y);
            const maxY = Math.max(b1.y, b2.y);
            if (vx > minX + 1.5 && vx < maxX - 1.5 && hy > minY + 1.5 && hy < maxY - 1.5) {
              if (Math.min(vx - minX, maxX - vx, hy - minY, maxY - hy) < 12) return true;
            }
          }
        }
        for (let i = 0; i < other.points.length - 1; i++) {
          const a1 = other.points[i];
          const a2 = other.points[i + 1];
          if (Math.abs(a1.y - a2.y) >= 0.5) continue;
          const hy = a1.y;
          const minX = Math.min(a1.x, a2.x);
          const maxX = Math.max(a1.x, a2.x);
          for (let j = 0; j < points.length - 1; j++) {
            const b1 = points[j];
            const b2 = points[j + 1];
            if (Math.abs(b1.x - b2.x) >= 0.5) continue;
            const vx = b1.x;
            const minY = Math.min(b1.y, b2.y);
            const maxY = Math.max(b1.y, b2.y);
            if (vx > minX + 1.5 && vx < maxX - 1.5 && hy > minY + 1.5 && hy < maxY - 1.5) {
              if (Math.min(vx - minX, maxX - vx, hy - minY, maxY - hy) < 12) return true;
            }
          }
        }
      }
      return false;
    };
    const nudgeReverseSources = () => {
    edgePaths.forEach((ep) => {
      if (!reverseForward.some((edge) => edge.id === ep.edgeId)) return;
      if (!closeCornerCrossing(ep.points, ep.edgeId)) return;
      for (const dy of [12, -12, 16, -16, 20, -20]) {
        const shifted = ep.points.map((pt) => ({ ...pt }));
        const sourceY = ep.fromPort.y;
        shifted.forEach((pt) => {
          if (Math.abs(pt.y - sourceY) < 0.6 && Math.abs(pt.x - ep.fromPort.x) > 1) pt.y += dy;
        });
        const next: LayoutPoint[] = [ep.fromPort, { x: ep.fromPort.x - 18, y: ep.fromPort.y }];
        shifted.slice(1).forEach((pt) => next.push(pt));
        if (Math.abs(next[1].y - next[2].y) > 0.6) next.splice(2, 0, { x: next[1].x, y: next[2].y });
        const candidate = simplifyCollinearPoints(next);
        if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        if (closeCornerCrossing(candidate, ep.edgeId)) continue;
        ep.points = candidate;
        ep.pathD = pointsToSvgPath(candidate);
        break;
      }
    });
    };
    nudgeReverseSources();
    const verticalTooClose = (points: LayoutPoint[], edgeId: string): boolean => {
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        if (Math.abs(a.x - b.x) >= 0.5) continue;
        for (const other of edgePaths) {
          if (other.edgeId === edgeId) continue;
          for (let j = 0; j < other.points.length - 1; j++) {
            const c = other.points[j];
            const d = other.points[j + 1];
            if (Math.abs(c.x - d.x) >= 0.5) continue;
            if (Math.abs(a.x - c.x) >= 12) continue;
            const overlap = Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
            if (overlap > 2) return true;
          }
        }
      }
      return false;
    };
    edgePaths.forEach((ep) => {
      if (!reverseForward.some((edge) => edge.id === ep.edgeId)) return;
      if (!verticalTooClose(ep.points, ep.edgeId)) return;
      const laneXs = new Set<number>();
      ep.points.forEach((pt) => {
        if (Math.abs(pt.x - ep.fromPort.x) > 1 && Math.abs(pt.x - ep.toPort.x) > 1) laneXs.add(pt.x);
      });
      for (const laneX of laneXs) {
        for (const dx of [14, -14, 18, -18, 22, -22, 28, -28]) {
          const candidate = ep.points.map((pt) => (Math.abs(pt.x - laneX) < 0.6 ? { x: pt.x + dx, y: pt.y } : { ...pt }));
          if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
          if (verticalTooClose(candidate, ep.edgeId)) continue;
          let shared = false;
          for (const other of edgePaths) {
            if (other.edgeId === ep.edgeId) continue;
            for (let i = 0; i < candidate.length - 1 && !shared; i++) {
              for (let j = 0; j < other.points.length - 1; j++) {
                if (segmentsShareStroke(candidate[i], candidate[i + 1], other.points[j], other.points[j + 1])) shared = true;
              }
            }
          }
          if (shared) continue;
          ep.points = candidate;
          ep.pathD = pointsToSvgPath(candidate);
          break;
        }
      }
    });
    nudgeReverseSources();
  }

  // 8. Compute canvas bounding box + horizontal normalization shift before bridge/label passes
  let maxRight = colXs[lastLayer] + BOX_WIDTH + CANVAS_PAD_X;
  let maxBottom = maxContentBottom + bottomBusReserve;
  let minLeft = CANVAS_PAD_X;

  allBoxRects.forEach((b) => {
    maxRight = Math.max(maxRight, b.x + b.width + 64);
    maxBottom = Math.max(maxBottom, b.y + b.height + 20);
    minLeft = Math.min(minLeft, b.x);
  });

  edgePaths.forEach((ep) => {
    ep.points.forEach((pt) => {
      maxRight = Math.max(maxRight, pt.x + 56);
      maxBottom = Math.max(maxBottom, pt.y + 24);
      minLeft = Math.min(minLeft, pt.x);
    });
  });

  let shiftX = 0;
  if (minLeft < 36) {
    shiftX = 44 - minLeft;
    allBoxRects.forEach((b) => {
      b.x += shiftX;
    });
    edgePaths.forEach((ep) => {
      ep.fromPort.x += shiftX;
      ep.toPort.x += shiftX;
      ep.labelPoint.x += shiftX;
      ep.points.forEach((pt) => {
        pt.x += shiftX;
      });
    });
    maxRight += shiftX;
  }

  // Refresh nodeToBox bounds after any shiftX (memberY/memberHeight stay exact)
  boxMap.forEach((box) => {
    box.members.forEach((m) => {
      nodeToBox[m.nodeId] = {
        boxId: box.id,
        memberY: box.y + m.yOffset,
        memberHeight: m.height,
      };
    });
  });

  // Separate a terminal horizontal that shares a stroke or crosses too close to a corner.
  // Ports stay fixed; the long run moves and a short jog returns to the port.
  const routeDefectCount = (paths: LayoutEdgePath[]): number => {
    let defects = 0;
    for (let i = 0; i < paths.length; i++) {
      for (let j = i + 1; j < paths.length; j++) {
        const ea = paths[i];
        const eb = paths[j];
        let shared = false;
        for (let sa = 0; sa < ea.points.length - 1 && !shared; sa++) {
          for (let sb = 0; sb < eb.points.length - 1; sb++) {
            if (segmentsShareStroke(ea.points[sa], ea.points[sa + 1], eb.points[sb], eb.points[sb + 1])) {
              shared = true;
              break;
            }
          }
        }
        if (shared) defects += 1;
      }
    }
    for (let i = 0; i < paths.length; i++) {
      const epA = paths[i];
      for (let sA = 0; sA < epA.points.length - 1; sA++) {
        const a1 = epA.points[sA];
        const a2 = epA.points[sA + 1];
        if (Math.abs(a1.y - a2.y) >= 0.5) continue;
        const hy = a1.y;
        const minX = Math.min(a1.x, a2.x);
        const maxX = Math.max(a1.x, a2.x);
        for (let j = 0; j < paths.length; j++) {
          if (i === j) continue;
          const epB = paths[j];
          for (let sB = 0; sB < epB.points.length - 1; sB++) {
            const b1 = epB.points[sB];
            const b2 = epB.points[sB + 1];
            if (Math.abs(b1.x - b2.x) >= 0.5) continue;
            const vx = b1.x;
            const minY = Math.min(b1.y, b2.y);
            const maxY = Math.max(b1.y, b2.y);
            if (vx > minX + 1.5 && vx < maxX - 1.5 && hy > minY + 1.5 && hy < maxY - 1.5) {
              const tooCloseToCorner =
                vx - minX < 8 || maxX - vx < 8 || hy - minY < 8 || maxY - hy < 8;
              const tooCloseToPorts =
                Math.hypot(vx - epA.fromPort.x, hy - epA.fromPort.y) < 13 ||
                Math.hypot(vx - epA.toPort.x, hy - epA.toPort.y) < 13 ||
                Math.hypot(vx - epB.fromPort.x, hy - epB.fromPort.y) < 13 ||
                Math.hypot(vx - epB.toPort.x, hy - epB.toPort.y) < 13;
              const hitsBox = allBoxRects.some(
                (b) =>
                  vx >= b.x - 5 &&
                  vx <= b.x + b.width + 5 &&
                  hy >= b.y - 5 &&
                  hy <= b.y + b.height + 5,
              );
              if (tooCloseToCorner || tooCloseToPorts || hitsBox) defects += 1;
            }
          }
        }
      }
    }
    return defects;
  };

  const jogTerminalHorizontal = (points: LayoutPoint[], dy: number): LayoutPoint[] | null => {
    if (points.length < 3) return null;
    const last = points[points.length - 1];
    const corner = points[points.length - 2];
    const before = points[points.length - 3];
    if (Math.abs(corner.y - last.y) >= 0.5) return null;
    if (Math.abs(before.x - corner.x) >= 0.5) return null;
    const dir = last.x >= corner.x ? 1 : -1;
    const jogX = last.x - dir * 18;
    if (dir === 1 && jogX <= corner.x + 10) return null;
    if (dir === -1 && jogX >= corner.x - 10) return null;
    const next = points.slice(0, -2).map((pt) => ({ ...pt }));
    next.push({ x: corner.x, y: corner.y + dy });
    next.push({ x: jogX, y: corner.y + dy });
    next.push({ x: jogX, y: last.y });
    next.push({ x: last.x, y: last.y });
    return simplifyCollinearPoints(next);
  };

  for (let pass = 0; pass < 6; pass++) {
    const before = routeDefectCount(edgePaths);
    if (before === 0) break;
    let improved = false;
    for (const ep of edgePaths) {
      const original = ep.points.map((pt) => ({ ...pt }));
      for (const dy of [8, -8, 12, -12, 16, -16, 6, -6]) {
        const candidate = jogTerminalHorizontal(original, dy);
        if (!candidate) continue;
        if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        ep.points = candidate;
        const after = routeDefectCount(edgePaths);
        if (after < before) {
          improved = true;
          break;
        }
        ep.points = original;
      }
      if (improved) break;
    }
    if (!improved) break;
  }

  // Move a pathway dogleg off any stroke it shares with another edge.
  if (pathwayGrouped) {
    const sharesAnyStroke = (points: LayoutPoint[], edgeId: string) =>
      edgePaths.some((other) => {
        if (other.edgeId === edgeId) return false;
        for (let i = 0; i < points.length - 1; i++) {
          for (let j = 0; j < other.points.length - 1; j++) {
            if (segmentsShareStroke(points[i], points[i + 1], other.points[j], other.points[j + 1])) return true;
          }
        }
        return false;
      });
    edgePaths.forEach((ep) => {
      if (!crossColForward.some((edge) => edge.id === ep.edgeId)) return;
      if (ep.points.length < 4) return;
      const closeCorner = (points: LayoutPoint[]) =>
        edgePaths.some((other) => {
          if (other.edgeId === ep.edgeId) return false;
          for (let i = 0; i < points.length - 1; i++) {
            const a1 = points[i];
            const a2 = points[i + 1];
            for (let j = 0; j < other.points.length - 1; j++) {
              const b1 = other.points[j];
              const b2 = other.points[j + 1];
              const aVert = Math.abs(a1.x - a2.x) < 0.6;
              const bVert = Math.abs(b1.x - b2.x) < 0.6;
              if (aVert === bVert) continue;
              const vx = aVert ? a1.x : b1.x;
              const hy = aVert ? b1.y : a1.y;
              const v1 = aVert ? a1 : b1;
              const v2 = aVert ? a2 : b2;
              const h1 = aVert ? b1 : a1;
              const h2 = aVert ? b2 : a2;
              if (vx < Math.min(h1.x, h2.x) - 0.5 || vx > Math.max(h1.x, h2.x) + 0.5) continue;
              if (hy < Math.min(v1.y, v2.y) - 0.5 || hy > Math.max(v1.y, v2.y) + 0.5) continue;
              if (Math.min(Math.abs(vx - h1.x), Math.abs(vx - h2.x), Math.abs(hy - v1.y), Math.abs(hy - v2.y)) < 12) return true;
            }
          }
          return false;
        });
      if (
        !sharesAnyStroke(ep.points, ep.edgeId) &&
        !pathHitsAnyOtherBox(ep.points, allBoxRects, ep.fromBoxId, ep.toBoxId) &&
        !closeCorner(ep.points)
      ) return;
      const fBox = boxMap.get(ep.fromBoxId)!;
      const tBox = boxMap.get(ep.toBoxId)!;
      const minX = fBox.x + fBox.width + 16;
      const maxX = tBox.x - 16;
      const vertical = ep.points.find((pt, idx) => idx > 0 && Math.abs(pt.x - ep.points[idx - 1].x) < 0.6 && Math.abs(pt.y - ep.points[idx - 1].y) > 8);
      if (!vertical || maxX <= minX) return;
      const gaps = [72, 36, 16];
      let repaired = false;
      for (const gap of gaps) {
      for (let step = 0; step < 10; step++) {
        const x = step % 2 === 0 ? minX + 18 + Math.floor(step / 2) * gap : maxX - 18 - Math.floor(step / 2) * gap;
        if (x < minX || x > maxX) continue;
        const candidate = simplifyCollinearPoints([
          ep.fromPort,
          { x, y: ep.fromPort.y },
          { x, y: ep.toPort.y },
          ep.toPort,
        ]);
        if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        if (sharesAnyStroke(candidate, ep.edgeId)) continue;
        const crowded = edgePaths.some((other) => {
          if (other.edgeId === ep.edgeId) return false;
          for (let j = 0; j < other.points.length - 1; j++) {
            const b1 = other.points[j];
            const b2 = other.points[j + 1];
            if (Math.abs(b1.x - b2.x) >= 0.6) continue;
            if (Math.abs(b1.x - x) >= gap) continue;
            const overlap = Math.min(Math.max(b1.y, b2.y), Math.max(ep.fromPort.y, ep.toPort.y)) - Math.max(Math.min(b1.y, b2.y), Math.min(ep.fromPort.y, ep.toPort.y));
            if (overlap > 16) return true;
          }
          return false;
        });
        if (crowded) continue;
        const closeCrossing = edgePaths.some((other) => {
          if (other.edgeId === ep.edgeId) return false;
          for (let i = 0; i < candidate.length - 1; i++) {
            const a1 = candidate[i];
            const a2 = candidate[i + 1];
            for (let j = 0; j < other.points.length - 1; j++) {
              const b1 = other.points[j];
              const b2 = other.points[j + 1];
              const aVert = Math.abs(a1.x - a2.x) < 0.6;
              const bVert = Math.abs(b1.x - b2.x) < 0.6;
              if (aVert === bVert) continue;
              const vx = aVert ? a1.x : b1.x;
              const hy = aVert ? b1.y : a1.y;
              const v1 = aVert ? a1 : b1;
              const v2 = aVert ? a2 : b2;
              const h1 = aVert ? b1 : a1;
              const h2 = aVert ? b2 : a2;
              if (vx < Math.min(h1.x, h2.x) - 0.5 || vx > Math.max(h1.x, h2.x) + 0.5) continue;
              if (hy < Math.min(v1.y, v2.y) - 0.5 || hy > Math.max(v1.y, v2.y) + 0.5) continue;
              if (Math.min(Math.abs(vx - h1.x), Math.abs(vx - h2.x), Math.abs(hy - v1.y), Math.abs(hy - v2.y)) < 12) return true;
            }
          }
          return false;
        });
        if (closeCrossing) continue;
        ep.points = candidate;
        ep.pathD = pointsToSvgPath(candidate);
        repaired = true;
        break;
      }
      if (repaired) break;
      }
    });
  }

  // Pull apart pathway tracks that still share a corridor. A reader should see the
  // horizontal leave one card and the arrow enter the other without tracing a stack.
  if (pathwayGrouped) {
    const verticalsOf = (points: LayoutPoint[]) => {
      const segs: Array<{ x: number; y0: number; y1: number; index: number }> = [];
      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];
        if (Math.abs(a.x - b.x) < 0.6 && Math.abs(a.y - b.y) > 24) {
          segs.push({ x: a.x, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y), index: i });
        }
      }
      return segs;
    };
    const crowdedVertical = (ep: LayoutEdgePath, x: number, y0: number, y1: number) =>
      edgePaths.some((other) => {
        if (other.edgeId === ep.edgeId) return false;
        return verticalsOf(other.points).some((seg) => {
          if (Math.abs(seg.x - x) >= 72) return false;
          const bothLong = y1 - y0 > 64 && seg.y1 - seg.y0 > 64;
          return bothLong || Math.min(seg.y1, y1) - Math.max(seg.y0, y0) > -48;
        });
      });
    const sharesStrokeNow = (points: LayoutPoint[], edgeId: string) =>
      edgePaths.some((other) => {
        if (other.edgeId === edgeId) return false;
        for (let i = 0; i < points.length - 1; i++) {
          for (let j = 0; j < other.points.length - 1; j++) {
            if (segmentsShareStroke(points[i], points[i + 1], other.points[j], other.points[j + 1])) return true;
          }
        }
        return false;
      });
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const ep of edgePaths) {
        const segs = verticalsOf(ep.points);
        const crowded = segs.find((seg) => crowdedVertical(ep, seg.x, seg.y0, seg.y1));
        if (!crowded) continue;
        const fBox = boxMap.get(ep.fromBoxId);
        const tBox = boxMap.get(ep.toBoxId);
        if (!fBox || !tBox) continue;
        const original = ep.points.map((pt) => ({ ...pt }));
        const prev = original[crowded.index - 1];
        const next = original[crowded.index + 2];
        const interior =
          crowded.index > 0 &&
          crowded.index + 1 < original.length - 1 &&
          prev &&
          next &&
          Math.abs(prev.y - original[crowded.index].y) < 0.8 &&
          Math.abs(next.y - original[crowded.index + 1].y) < 0.8;
        if (!interior) continue;
        const crossGap = fBox.layer !== tBox.layer;
        const minX = crossGap
          ? Math.min(fBox.x + fBox.width, tBox.x + tBox.width) + 32
          : Math.min(fBox.x, tBox.x) - 180;
        const maxX = crossGap
          ? Math.max(fBox.x, tBox.x) - 32
          : Math.max(fBox.x + fBox.width, tBox.x + tBox.width) + 180;
        let placed = false;
        for (let step = 1; step <= 28 && !placed; step++) {
          for (const dir of [1, -1]) {
            const x = crowded.x + dir * step * 16;
            if (x < minX || x > maxX) continue;
            if (crowdedVertical(ep, x, crowded.y0, crowded.y1)) continue;
            const candidate = original.map((pt) => ({ ...pt }));
            candidate[crowded.index] = { x, y: candidate[crowded.index].y };
            candidate[crowded.index + 1] = { x, y: candidate[crowded.index + 1].y };
            const simplified = simplifyCollinearPoints(candidate);
            if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
            if (sharesStrokeNow(simplified, ep.edgeId)) continue;
            ep.points = simplified;
            ep.pathD = pointsToSvgPath(simplified);
            placed = true;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }

    const closeCrossing = (points: LayoutPoint[], edgeId: string) => {
      for (const other of edgePaths) {
        if (other.edgeId === edgeId) continue;
        for (let i = 0; i < points.length - 1; i++) {
          const a1 = points[i];
          const a2 = points[i + 1];
          if (Math.abs(a1.y - a2.y) >= 0.5) continue;
          const hy = a1.y;
          const minX = Math.min(a1.x, a2.x);
          const maxX = Math.max(a1.x, a2.x);
          for (let j = 0; j < other.points.length - 1; j++) {
            const b1 = other.points[j];
            const b2 = other.points[j + 1];
            if (Math.abs(b1.x - b2.x) >= 0.5) continue;
            const vx = b1.x;
            const minY = Math.min(b1.y, b2.y);
            const maxY = Math.max(b1.y, b2.y);
            if (vx > minX + 1.5 && vx < maxX - 1.5 && hy > minY + 1.5 && hy < maxY - 1.5) {
              if (Math.min(vx - minX, maxX - vx, hy - minY, maxY - hy) < 12) return true;
            }
          }
        }
      }
      return false;
    };
    for (const ep of edgePaths) {
      if (!closeCrossing(ep.points, ep.edgeId)) continue;
      const original = ep.points.map((pt) => ({ ...pt }));
      for (let i = 1; i < original.length - 2; i++) {
        const a = original[i];
        const b = original[i + 1];
        if (Math.abs(a.y - b.y) >= 0.6 || Math.abs(a.x - b.x) < 24) continue;
        let fixed = false;
        for (const dy of [16, -16, 22, -22, 28, -28]) {
          const candidate = original.map((pt) => ({ ...pt }));
          candidate[i] = { x: a.x, y: a.y + dy };
          candidate[i + 1] = { x: b.x, y: b.y + dy };
          const simplified = simplifyCollinearPoints(candidate);
          if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
          if (sharesStrokeNow(simplified, ep.edgeId)) continue;
          if (closeCrossing(simplified, ep.edgeId)) continue;
          ep.points = simplified;
          ep.pathD = pointsToSvgPath(simplified);
          fixed = true;
          break;
        }
        if (fixed) break;
      }
    }

    edgePaths.forEach((ep) => {
      if (!pathHitsAnyOtherBox(ep.points, allBoxRects, ep.fromBoxId, ep.toBoxId)) return;
      const fBox = boxMap.get(ep.fromBoxId);
      const tBox = boxMap.get(ep.toBoxId);
      if (!fBox || !tBox || tBox.layer <= fBox.layer) return;
      const exitX = fBox.x + fBox.width + 28;
      const enterX = tBox.x - 28;
      const channels: number[] = [];
      for (let layer = fBox.layer + 1; layer < tBox.layer; layer++) {
        const column = (boxesByLayer.get(layer) ?? []).slice().sort((a, b) => a.y - b.y);
        column.forEach((box, idx) => {
          channels.push(box.y - 18);
          const next = column[idx + 1];
          if (next) channels.push((box.y + box.height + next.y) / 2);
        });
      }
      channels.push(nodeStartY - 24, maxContentBottom + 28);
      channels.sort((a, b) => Math.abs(a - ep.fromPort.y) - Math.abs(b - ep.fromPort.y));
      for (const channelY of channels) {
        if (Math.abs(channelY - ep.fromPort.y) < 12 && Math.abs(channelY - ep.toPort.y) < 12) continue;
        const candidate = simplifyCollinearPoints([
          ep.fromPort,
          { x: exitX, y: ep.fromPort.y },
          { x: exitX, y: channelY },
          { x: enterX, y: channelY },
          { x: enterX, y: ep.toPort.y },
          ep.toPort,
        ]);
        if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        if (sharesStrokeNow(candidate, ep.edgeId)) continue;
        ep.points = candidate;
        ep.pathD = pointsToSvgPath(candidate);
        break;
      }
    });

    edgePaths.forEach((ep) => {
      if (!sharesStrokeNow(ep.points, ep.edgeId)) return;
      const fBox = boxMap.get(ep.fromBoxId);
      const tBox = boxMap.get(ep.toBoxId);
      if (!fBox || !tBox || fBox.layer !== tBox.layer || ep.fromPort.y <= ep.toPort.y + 8) return;
      const vertical = ep.points.find((pt, idx) => idx > 0 && Math.abs(pt.x - ep.points[idx - 1].x) < 0.6 && Math.abs(pt.y - ep.points[idx - 1].y) > 8);
      if (!vertical) return;
      for (const gap of [18, 36, 54, 72]) {
        const enterY = ep.toPort.y - gap;
        const candidate = simplifyCollinearPoints([
          ep.fromPort,
          { x: vertical.x, y: ep.fromPort.y },
          { x: vertical.x, y: enterY },
          { x: ep.toPort.x, y: enterY },
          ep.toPort,
        ]);
        if (pathHitsAnyOtherBox(candidate, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        if (sharesStrokeNow(candidate, ep.edgeId)) continue;
        ep.points = candidate;
        ep.pathD = pointsToSvgPath(candidate);
        break;
      }
    });

    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (const ep of edgePaths) {
        const segs = verticalsOf(ep.points);
        const crowded = segs.find((seg) => crowdedVertical(ep, seg.x, seg.y0, seg.y1));
        if (!crowded) continue;
        const fBox = boxMap.get(ep.fromBoxId);
        const tBox = boxMap.get(ep.toBoxId);
        if (!fBox || !tBox) continue;
        const original = ep.points.map((pt) => ({ ...pt }));
        const prev = original[crowded.index - 1];
        const next = original[crowded.index + 2];
        const interior =
          crowded.index > 0 &&
          crowded.index + 1 < original.length - 1 &&
          prev &&
          next &&
          Math.abs(prev.y - original[crowded.index].y) < 0.8 &&
          Math.abs(next.y - original[crowded.index + 1].y) < 0.8;
        if (!interior) continue;
        const crossGap = fBox.layer !== tBox.layer;
        const minX = crossGap
          ? Math.min(fBox.x + fBox.width, tBox.x + tBox.width) + 32
          : Math.min(fBox.x, tBox.x) - 180;
        const maxX = crossGap
          ? Math.max(fBox.x, tBox.x) - 32
          : Math.max(fBox.x + fBox.width, tBox.x + tBox.width) + 180;
        let placed = false;
        for (let step = 1; step <= 36 && !placed; step++) {
          for (const dir of [-1, 1]) {
            const x = crowded.x + dir * step * 16;
            if (x < minX || x > maxX) continue;
            if (crowdedVertical(ep, x, crowded.y0, crowded.y1)) continue;
            const candidate = original.map((pt) => ({ ...pt }));
            candidate[crowded.index] = { x, y: candidate[crowded.index].y };
            candidate[crowded.index + 1] = { x, y: candidate[crowded.index + 1].y };
            const simplified = simplifyCollinearPoints(candidate);
            if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
            if (sharesStrokeNow(simplified, ep.edgeId)) continue;
            ep.points = simplified;
            ep.pathD = pointsToSvgPath(simplified);
            placed = true;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }

    // A rail that sits on a card edge crosses the next port a few pixels later.
    // Keep long verticals clear of card sides so each arrow can leave and enter cleanly.
    edgePaths.forEach((ep) => {
      const original = ep.points.map((pt) => ({ ...pt }));
      let changed = false;
      for (let i = 0; i < original.length - 1; i++) {
        const a = original[i];
        const b = original[i + 1];
        if (Math.abs(a.x - b.x) >= 0.6 || Math.abs(a.y - b.y) < 24) continue;
        const y0 = Math.min(a.y, b.y);
        const y1 = Math.max(a.y, b.y);
        const blocker = allBoxRects.find(
          (box) =>
            y1 >= box.y - 8 &&
            y0 <= box.y + box.height + 8 &&
            (Math.abs(a.x - box.x) < 26 || Math.abs(a.x - (box.x + box.width)) < 26),
        );
        if (!blocker) continue;
        const outward = a.x >= blocker.x + blocker.width / 2 ? 1 : -1;
        let shifted = false;
        for (const extra of [36, 52, 68, 84]) {
          const clearX =
            outward > 0 ? blocker.x + blocker.width + extra : blocker.x - extra;
          const candidate = original.map((pt) => ({ ...pt }));
          candidate[i] = { x: clearX, y: candidate[i].y };
          candidate[i + 1] = { x: clearX, y: candidate[i + 1].y };
          const simplified = simplifyCollinearPoints(candidate);
          if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
          if (sharesStrokeNow(simplified, ep.edgeId)) continue;
          ep.points = simplified;
          ep.pathD = pointsToSvgPath(simplified);
          shifted = true;
          changed = true;
          break;
        }
        if (shifted) break;
      }
      if (!changed) {
        ep.points = original;
        ep.pathD = pointsToSvgPath(original);
      }
    });

    // Pull apart any long verticals that still share a corridor, including rails
    // that later repairs pushed back toward a card edge.
    const laneBetweenColumns = (ep: LayoutEdgePath, x: number) => {
      const fBox = boxMap.get(ep.fromBoxId);
      const tBox = boxMap.get(ep.toBoxId);
      if (!fBox || !tBox || fBox.layer === tBox.layer) return true;
      const leftRight = Math.min(fBox.x + fBox.width, tBox.x + tBox.width);
      const rightLeft = Math.max(fBox.x, tBox.x);
      return x >= leftRight + 32 && x <= rightLeft - 32;
    };
    const laneTaken = (edgeId: string, x: number, y0: number, y1: number) =>
      edgePaths.some((other) => {
        if (other.edgeId === edgeId) return false;
        return verticalsOf(other.points).some((seg) => {
          if (Math.abs(seg.x - x) >= 72) return false;
          const bothLong = y1 - y0 > 64 && seg.y1 - seg.y0 > 64;
          return bothLong || Math.min(seg.y1, y1) - Math.max(seg.y0, y0) > -24;
        });
      });
    const crossesTooClose = (points: LayoutPoint[], edgeId: string) => {
      for (const other of edgePaths) {
        if (other.edgeId === edgeId) continue;
        for (let i = 0; i < points.length - 1; i++) {
          const a1 = points[i];
          const a2 = points[i + 1];
          for (let j = 0; j < other.points.length - 1; j++) {
            const b1 = other.points[j];
            const b2 = other.points[j + 1];
            const aVert = Math.abs(a1.x - a2.x) < 0.6;
            const bVert = Math.abs(b1.x - b2.x) < 0.6;
            if (aVert === bVert) continue;
            const vx = aVert ? a1.x : b1.x;
            const hy = aVert ? b1.y : a1.y;
            const v1 = aVert ? a1 : b1;
            const v2 = aVert ? a2 : b2;
            const h1 = aVert ? b1 : a1;
            const h2 = aVert ? b2 : a2;
            if (vx < Math.min(h1.x, h2.x) - 0.5 || vx > Math.max(h1.x, h2.x) + 0.5) continue;
            if (hy < Math.min(v1.y, v2.y) - 0.5 || hy > Math.max(v1.y, v2.y) + 0.5) continue;
            const nearPort =
              Math.hypot(vx - other.fromPort.x, hy - other.fromPort.y) < 16 ||
              Math.hypot(vx - other.toPort.x, hy - other.toPort.y) < 16 ||
              Math.hypot(vx - points[0].x, hy - points[0].y) < 16 ||
              Math.hypot(vx - points[points.length - 1].x, hy - points[points.length - 1].y) < 16;
            if (nearPort || Math.min(Math.abs(vx - h1.x), Math.abs(vx - h2.x), Math.abs(hy - v1.y), Math.abs(hy - v2.y)) < 10) {
              return true;
            }
          }
        }
      }
      return false;
    };
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      const jobs: Array<{ ep: LayoutEdgePath; index: number; x: number; y0: number; y1: number }> = [];
      edgePaths.forEach((ep) => {
        verticalsOf(ep.points).forEach((seg) => {
          if (laneTaken(ep.edgeId, seg.x, seg.y0, seg.y1)) jobs.push({ ep, index: seg.index, x: seg.x, y0: seg.y0, y1: seg.y1 });
        });
      });
      jobs.sort((a, b) => b.y1 - b.y0 - (a.y1 - a.y0));
      for (const job of jobs) {
        if (!laneTaken(job.ep.edgeId, job.x, job.y0, job.y1)) continue;
        const original = job.ep.points.map((pt) => ({ ...pt }));
        if (job.index <= 0 || job.index + 1 >= original.length - 1) continue;
        const prev = original[job.index - 1];
        const next = original[job.index + 2];
        if (!prev || !next) continue;
        if (Math.abs(prev.y - original[job.index].y) >= 0.8 || Math.abs(next.y - original[job.index + 1].y) >= 0.8) continue;
        let placed = false;
        for (let step = 1; step <= 48 && !placed; step++) {
          for (const dir of [-1, 1]) {
            const x = job.x + dir * step * 12;
            if (!laneBetweenColumns(job.ep, x)) continue;
            if (laneTaken(job.ep.edgeId, x, job.y0, job.y1)) continue;
            const besideCard = allBoxRects.some(
              (box) =>
                job.y1 >= box.y - 8 &&
                job.y0 <= box.y + box.height + 8 &&
                (Math.abs(x - box.x) < 28 || Math.abs(x - (box.x + box.width)) < 28),
            );
            if (besideCard) continue;
            const candidate = original.map((pt) => ({ ...pt }));
            candidate[job.index] = { x, y: candidate[job.index].y };
            candidate[job.index + 1] = { x, y: candidate[job.index + 1].y };
            const simplified = simplifyCollinearPoints(candidate);
            if (pathHitsAnyOtherBox(simplified, allBoxRects, job.ep.fromBoxId, job.ep.toBoxId)) continue;
            if (sharesStrokeNow(simplified, job.ep.edgeId)) continue;
            if (crossesTooClose(simplified, job.ep.edgeId)) continue;
            job.ep.points = simplified;
            job.ep.pathD = pointsToSvgPath(simplified);
            placed = true;
            moved = true;
            break;
          }
        }
      }
      if (!moved) break;
    }

    for (let pass = 0; pass < 6; pass++) {
      let repaired = false;
      for (const ep of edgePaths) {
        if (!crossesTooClose(ep.points, ep.edgeId)) continue;
        const original = ep.points.map((pt) => ({ ...pt }));
        const segs = verticalsOf(original);
        for (const seg of segs) {
          if (seg.index <= 0 || seg.index + 1 >= original.length - 1) continue;
          let placed = false;
          for (const dx of [18, -18, 28, -28, 40, -40, 56, -56, 84, -84, 112, -112, 148, -148, 184, -184]) {
            const x = seg.x + dx;
            if (!laneBetweenColumns(ep, x)) continue;
            const tooNear = edgePaths.some((other) => {
              if (other.edgeId === ep.edgeId) return false;
              return verticalsOf(other.points).some(
                (otherSeg) =>
                  Math.abs(otherSeg.x - x) < 48 &&
                  (seg.y1 - seg.y0 > 64 && otherSeg.y1 - otherSeg.y0 > 64
                    ? true
                    : Math.min(otherSeg.y1, seg.y1) - Math.max(otherSeg.y0, seg.y0) > -24),
              );
            });
            if (tooNear) continue;
            const candidate = original.map((pt) => ({ ...pt }));
            candidate[seg.index] = { x, y: candidate[seg.index].y };
            candidate[seg.index + 1] = { x, y: candidate[seg.index + 1].y };
            const simplified = simplifyCollinearPoints(candidate);
            if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
            if (sharesStrokeNow(simplified, ep.edgeId)) continue;
            if (crossesTooClose(simplified, ep.edgeId)) continue;
            ep.points = simplified;
            ep.pathD = pointsToSvgPath(simplified);
            placed = true;
            repaired = true;
            break;
          }
          if (placed) break;
        }
        if (!crossesTooClose(ep.points, ep.edgeId)) continue;
        for (let i = 0; i < original.length - 1; i++) {
          const a = original[i];
          const b = original[i + 1];
          if (Math.abs(a.y - b.y) >= 0.6 || Math.abs(a.x - b.x) < 24) continue;
          if (i === 0 || i + 1 === original.length - 1) continue;
          let placed = false;
          for (const dy of [16, -16, 22, -22, 30, -30]) {
            const candidate = original.map((pt) => ({ ...pt }));
            candidate[i] = { x: candidate[i].x, y: candidate[i].y + dy };
            candidate[i + 1] = { x: candidate[i + 1].x, y: candidate[i + 1].y + dy };
            const simplified = simplifyCollinearPoints(candidate);
            if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
            if (sharesStrokeNow(simplified, ep.edgeId)) continue;
            if (crossesTooClose(simplified, ep.edgeId)) continue;
            ep.points = simplified;
            ep.pathD = pointsToSvgPath(simplified);
            placed = true;
            repaired = true;
            break;
          }
          if (placed) break;
        }
      }
      if (!repaired) break;
    }

    const crossingHorizontalSpan = (points: LayoutPoint[], edgeId: string) => {
      for (const other of edgePaths) {
        if (other.edgeId === edgeId) continue;
        for (let i = 0; i < points.length - 1; i++) {
          const a1 = points[i];
          const a2 = points[i + 1];
          if (Math.abs(a1.x - a2.x) >= 0.6) continue;
          const vx = a1.x;
          const y0 = Math.min(a1.y, a2.y);
          const y1 = Math.max(a1.y, a2.y);
          for (let j = 0; j < other.points.length - 1; j++) {
            const b1 = other.points[j];
            const b2 = other.points[j + 1];
            if (Math.abs(b1.y - b2.y) >= 0.6) continue;
            const hy = b1.y;
            const minX = Math.min(b1.x, b2.x);
            const maxX = Math.max(b1.x, b2.x);
            if (vx <= minX + 1 || vx >= maxX - 1) continue;
            if (hy <= y0 + 1 || hy >= y1 - 1) continue;
            if (Math.min(hy - y0, y1 - hy) < 12) return { minX, maxX, index: i };
          }
        }
      }
      return null;
    };
    edgePaths.forEach((ep) => {
      const hit = crossingHorizontalSpan(ep.points, ep.edgeId);
      if (!hit) return;
      const original = ep.points.map((pt) => ({ ...pt }));
      if (hit.index <= 0 || hit.index + 1 >= original.length - 1) return;
      for (const x of [hit.maxX + 40, hit.minX - 40, hit.maxX + 72, hit.minX - 72, hit.maxX + 104, hit.minX - 104]) {
        if (!laneBetweenColumns(ep, x)) continue;
        const candidate = original.map((pt) => ({ ...pt }));
        candidate[hit.index] = { x, y: candidate[hit.index].y };
        candidate[hit.index + 1] = { x, y: candidate[hit.index + 1].y };
        const simplified = simplifyCollinearPoints(candidate);
        if (pathHitsAnyOtherBox(simplified, allBoxRects, ep.fromBoxId, ep.toBoxId)) continue;
        if (sharesStrokeNow(simplified, ep.edgeId)) continue;
        if (crossesTooClose(simplified, ep.edgeId)) continue;
        if (crossingHorizontalSpan(simplified, ep.edgeId)) continue;
        ep.points = simplified;
        ep.pathD = pointsToSvgPath(simplified);
        break;
      }
    });
  }

  // 9. Detect perpendicular crossings and place visible line bridges on horizontal wires
  //    Never place a bridge on a node, arrowhead, port, corner, or verb label!
  const cornerClearance = 8;
  const portClearance = 13;
  const boxPadForBridge = 5;
  const nearBox = (x: number, y: number): boolean =>
    allBoxRects.some(
      (b) =>
        x >= b.x - boxPadForBridge &&
        x <= b.x + b.width + boxPadForBridge &&
        y >= b.y - boxPadForBridge &&
        y <= b.y + b.height + boxPadForBridge,
    );

  const unsafeCrossingMessages: string[] = [];
  for (let i = 0; i < edgePaths.length; i++) {
    const epA = edgePaths[i];
    for (let sA = 0; sA < epA.points.length - 1; sA++) {
      const a1 = epA.points[sA];
      const a2 = epA.points[sA + 1];
      if (Math.abs(a1.y - a2.y) >= 0.5) continue;
      const hy = a1.y;
      const minX = Math.min(a1.x, a2.x);
      const maxX = Math.max(a1.x, a2.x);

      for (let j = 0; j < edgePaths.length; j++) {
        if (i === j) continue;
        const epB = edgePaths[j];
        for (let sB = 0; sB < epB.points.length - 1; sB++) {
          const b1 = epB.points[sB];
          const b2 = epB.points[sB + 1];
          if (Math.abs(b1.x - b2.x) >= 0.5) continue;
          const vx = b1.x;
          const minY = Math.min(b1.y, b2.y);
          const maxY = Math.max(b1.y, b2.y);

          if (vx > minX + 1.5 && vx < maxX - 1.5 && hy > minY + 1.5 && hy < maxY - 1.5) {
            const tooCloseToCorner =
              vx - minX < cornerClearance ||
              maxX - vx < cornerClearance ||
              hy - minY < cornerClearance ||
              maxY - hy < cornerClearance;
            const tooCloseToPorts =
              Math.hypot(vx - epA.fromPort.x, hy - epA.fromPort.y) < portClearance ||
              Math.hypot(vx - epA.toPort.x, hy - epA.toPort.y) < portClearance ||
              Math.hypot(vx - epB.fromPort.x, hy - epB.fromPort.y) < portClearance ||
              Math.hypot(vx - epB.toPort.x, hy - epB.toPort.y) < portClearance;
            const hitsBox = nearBox(vx, hy);

            if (!tooCloseToCorner && !tooCloseToPorts && !hitsBox) {
              epA.bridges!.push({ x: vx, y: hy });
            } else {
              unsafeCrossingMessages.push(
                `Intersection point too close to node or arrow (${epA.edgeId} × ${epB.edgeId})`,
              );
            }
          }
        }
      }
    }
  }

  edgePaths.forEach((ep) => {
    ep.pathD = pointsToSvgPath(ep.points, ep.bridges);
  });

  // 10. Place each verb at the middle of its own edge (or nearest clear straight segment)
  //     Never overlap crossings/bridges, other lines, arrowheads, ports, nodes, or other labels!
  const allBridges: LayoutEdgeBridge[] = edgePaths.flatMap((ep) => ep.bridges ?? []);
  const placedLabels: Array<{ x: number; y: number; w: number; h: number }> = [];

  const getPolylineLength = (pts: LayoutPoint[]): number => {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    }
    return total;
  };

  // Place shorter / tighter edges first so they claim their clean midpoints before long spans
  const labelPlacementOrder = [...edgePaths].sort(
    (a, b) => getPolylineLength(a.points) - getPolylineLength(b.points),
  );

  const labelIssues: string[] = [];

  labelPlacementOrder.forEach((ep) => {
    const labelStr = ep.edge.displayLabel ?? ep.edge.verb;
    const estW = Math.max(40, labelStr.length * 6.2 + 10);
    const estH = 14;
    const totalLen = Math.max(1, getPolylineLength(ep.points));
    const targetDist = totalLen / 2;

    interface LabelCandidate {
      x: number;
      y: number;
      distFromMid: number;
      isCornerAdj: boolean;
    }

    const candidates: LabelCandidate[] = [];
    let cumDist = 0;
    for (let i = 0; i < ep.points.length - 1; i++) {
      const a = ep.points[i];
      const b = ep.points[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      if (segLen < 12) {
        cumDist += segLen;
        continue;
      }
      const isHoriz = Math.abs(a.y - b.y) < 0.5;
      // Prefer a horizontal run whenever the label is wider than a short vertical lane.
      if (
        !isHoriz &&
        ep.points.some(
          (p, idx) =>
            idx < ep.points.length - 1 &&
            Math.abs(p.y - ep.points[idx + 1].y) < 0.5 &&
            Math.hypot(ep.points[idx + 1].x - p.x, ep.points[idx + 1].y - p.y) >= estW,
        )
      ) {
        cumDist += segLen;
        continue;
      }
      const stepSize = segLen < 80 ? 4 : 10;
      const steps = Math.max(2, Math.floor(segLen / stepSize));
      const ts = new Set<number>([0.5]);
      for (let s = 0; s <= steps; s++) ts.add(s / steps);
      if (targetDist >= cumDist && targetDist <= cumDist + segLen) {
        ts.add((targetDist - cumDist) / segLen);
      }

      for (const t of ts) {
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        const distAlong = cumDist + segLen * t;
        const edgeDistFromA = segLen * t;
        const edgeDistFromB = segLen * (1 - t);
        const minCornerDist = isHoriz ? estW / 2 + 4 : estH / 2 + 4;
        const isDirectShort = ep.points.length === 2 && segLen <= 48;
        const isCornerAdj =
          !isDirectShort &&
          ((i > 0 && edgeDistFromA < minCornerDist) ||
            (i < ep.points.length - 2 && edgeDistFromB < minCornerDist));
        candidates.push({
          x: px,
          y: py,
          distFromMid: Math.abs(distAlong - targetDist),
          isCornerAdj,
        });
      }
      cumDist += segLen;
    }

    // Score every candidate strictly against boxes, arrowheads/ports, bridges, other lines, and placed labels
    const scoreCandidate = (cand: LabelCandidate): number => {
      const rect = {
        x: cand.x - estW / 2,
        y: cand.y - estH / 2,
        width: estW,
        height: estH,
      };
      let penalty = cand.distFromMid * 0.2;
      if (cand.isCornerAdj) penalty += 150;

      // 1. Box overlap
      const hitsBox = allBoxRects.some(
        (b) =>
          rect.x < b.x + b.width + 2 &&
          rect.x + rect.width > b.x - 2 &&
          rect.y < b.y + b.height + 2 &&
          rect.y + rect.height > b.y - 2,
      );
      if (hitsBox) penalty += 10000;

      // 2. Own source port & destination arrowhead clearance
      const nearToArrow =
        Math.abs(cand.x - ep.toPort.x) < estW / 2 + 8 &&
        Math.abs(cand.y - ep.toPort.y) < estH / 2 + 8;
      const nearFromPort =
        Math.abs(cand.x - ep.fromPort.x) < estW / 2 + 4 &&
        Math.abs(cand.y - ep.fromPort.y) < estH / 2 + 4;
      if (nearToArrow) penalty += 5000;
      if (nearFromPort) penalty += 4000;

      // 3. Bridge / crossing clearance
      const nearBridge = allBridges.some(
        (br) =>
          Math.abs(cand.x - br.x) < estW / 2 + 8 &&
          Math.abs(cand.y - br.y) < estH / 2 + 7,
      );
      if (nearBridge) penalty += 3000;

      // 4. Other edges' line segments
      let hitsOtherLine = false;
      for (const other of edgePaths) {
        if (other.edgeId === ep.edgeId) continue;
        for (let k = 0; k < other.points.length - 1; k++) {
          if (segmentIntersectsRect(other.points[k], other.points[k + 1], rect, 2.5)) {
            hitsOtherLine = true;
            break;
          }
        }
        if (hitsOtherLine) break;
      }
      if (hitsOtherLine) penalty += 1200;

      // 5. Previously placed verb labels
      const hitsLabel = placedLabels.some(
        (p) =>
          Math.abs(cand.x - p.x) < (estW + p.w) / 2 + 4 &&
          Math.abs(cand.y - p.y) < (estH + p.h) / 2 + 3,
      );
      if (hitsLabel) penalty += 900;

      return penalty;
    };

    candidates.sort((a, b) => scoreCandidate(a) - scoreCandidate(b));
    let best = candidates[0] ?? {
      x: (ep.fromPort.x + ep.toPort.x) / 2,
      y: (ep.fromPort.y + ep.toPort.y) / 2,
      distFromMid: 0,
      isCornerAdj: false,
    };
    let bestScore = candidates.length > 0 ? scoreCandidate(best) : 0;
    if (bestScore >= 1200) {
      const offsets = [
        { x: 0, y: -16 },
        { x: 0, y: 16 },
        { x: -18, y: 0 },
        { x: 18, y: 0 },
        { x: 0, y: -28 },
        { x: 0, y: 28 },
      ];
      for (const offset of offsets) {
        const shifted = {
          ...best,
          x: best.x + offset.x,
          y: best.y + offset.y,
        };
        const shiftedScore = scoreCandidate(shifted);
        if (shiftedScore < bestScore) {
          best = shifted;
          bestScore = shiftedScore;
        }
      }
    }
    if (bestScore >= 1200) {
      const fromBox = allBoxRects.find((box) => box.id === ep.fromBoxId);
      const toBox = allBoxRects.find((box) => box.id === ep.toBoxId);
      const gapLeft = fromBox && toBox ? Math.min(fromBox.x + fromBox.width, toBox.x + toBox.width) : ep.fromPort.x;
      const gapRight = fromBox && toBox ? Math.max(fromBox.x, toBox.x) : ep.toPort.x;
      const anchorY = ep.points.find((point, idx) => idx < ep.points.length - 1 && Math.abs(point.y - ep.points[idx + 1].y) < 0.5)?.y
        ?? ep.labelPoint?.y
        ?? best.y;
      if (gapRight - gapLeft >= estW + 8) {
        for (let x = gapLeft + estW / 2 + 4; x <= gapRight - estW / 2 - 4; x += 4) {
          for (let dy = -36; dy <= 36; dy += 4) {
            const cand = { x, y: anchorY + dy, distFromMid: 0, isCornerAdj: false };
            const score = scoreCandidate(cand);
            if (score < bestScore) {
              best = cand;
              bestScore = score;
            }
          }
        }
      }
    }
    if (bestScore >= 1200) {
      labelIssues.push(`Compact or restricted label position: ${ep.edgeId} (${ep.edge.verb})`);
    }

    if (leftwardIds.has(ep.edgeId)) {
      const drugSide = ep.points.slice(0, -1).map((point, idx) => ({
        point,
        next: ep.points[idx + 1],
      })).find((seg) => Math.abs(seg.point.y - seg.next.y) < 0.5 && Math.abs(seg.point.x - seg.next.x) >= estW);
      if (drugSide) {
        const left = Math.min(drugSide.point.x, drugSide.next.x);
        const right = Math.max(drugSide.point.x, drugSide.next.x);
        best = {
          x: Math.min(right - estW / 2 - 6, Math.max(left + estW / 2 + 6, (left + right) / 2)),
          y: drugSide.point.y - 11,
          distFromMid: 0,
          isCornerAdj: false,
        };
      }
    }

    ep.labelPoint = { x: best.x, y: best.y };
    placedLabels.push({ x: best.x, y: best.y, w: estW, h: estH });
  });

  const headerSource =
    columnCount > 5
      ? [
          { layer: 0, label: '0 · Metabolism' },
          { layer: 1, label: '1 · Drugs' },
          { layer: 2, label: '2 · Targets' },
          { layer: 3, label: '3 · Mediators & Receptors' },
          { layer: 4, label: '4 · Physiology' },
          { layer: 5, label: '5 · Clinical Endpoints' },
        ]
      : FIVE_COLUMN_HEADERS;
  const layerHeaders = headerSource.map((h) => ({
    layer: h.layer,
    label: h.label,
    x: colXs[h.layer] + shiftX,
    width: BOX_WIDTH,
  }));

  const legendY = Math.max(maxBottom, maxContentBottom + bottomBusReserve) + 20;
  const totalHeight = legendY + 160;
  const totalWidth = Math.max(1200, maxRight);

  // 11. Strict Pre-Output Geometric & Semantic Validation (Requirement 6)
  const validationIssues: string[] = [];
  const seenKeys = new Set<string>();
  nodes.forEach((n) => {
    if (n.nodeClass !== 'drug') {
      const k = `${n.name}::${n.site}`;
      if (seenKeys.has(k)) {
        validationIssues.push(`Duplicate target and tissue node found: ${n.name} (${n.site})`);
      }
      seenKeys.add(k);
    }
  });

  edgePaths.forEach((ep) => {
    if (!nodeToBox[ep.fromNodeId] || !nodeToBox[ep.toNodeId]) {
      validationIssues.push(`Connection ${ep.edgeId} lacks valid source and target nodes.`);
    }
    ep.points.forEach((p) => {
      if (p.x < 0 || p.y < 0 || p.x > totalWidth || p.y > totalHeight) {
        validationIssues.push(`Connection ${ep.edgeId} coordinates exceed canvas boundaries.`);
      }
    });
    if (pathHitsAnyOtherBox(ep.points, allBoxRects, ep.fromBoxId, ep.toBoxId)) {
      validationIssues.push(`Connection ${ep.edgeId} path may still cross other node boxes (please review)`);
    }
  });

  // Verify no two distinct edges share a stroke (collinear overlap)
  for (let i = 0; i < edgePaths.length; i++) {
    for (let j = i + 1; j < edgePaths.length; j++) {
      const ea = edgePaths[i];
      const eb = edgePaths[j];
      let shared = false;
      for (let sa = 0; sa < ea.points.length - 1 && !shared; sa++) {
        for (let sb = 0; sb < eb.points.length - 1; sb++) {
          if (segmentsShareStroke(ea.points[sa], ea.points[sa + 1], eb.points[sb], eb.points[sb + 1])) {
            shared = true;
            break;
          }
        }
      }
      if (shared) {
        validationIssues.push(`Connection shared segment overlap: ${ea.edgeId} and ${eb.edgeId}`);
      }
    }
  }

  for (const msg of routingExceptions) validationIssues.push(msg);
  for (const msg of unsafeCrossingMessages) validationIssues.push(msg);
  for (const msg of labelIssues) validationIssues.push(msg);

  return {
    width: totalWidth,
    height: totalHeight,
    titleY: columnHeaderY,
    contentTopY: nodeStartY,
    legendY,
    boxes: allBoxRects,
    edges: edgePaths,
    nodeToBox,
    layerHeaders,
    error: null,
    validationIssues,
  };
}
