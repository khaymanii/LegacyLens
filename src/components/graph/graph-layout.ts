import type { GraphNode } from "@/lib/types";
import { deterministicUnit } from "@/lib/utils";

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export type Vec3 = [number, number, number];

export interface GraphLayout {
  positions: Map<string, Vec3>;
  groupCenters: Map<string, Vec3>;
  nodeScales: Map<string, number>;
  boundsRadius: number;
}

function clusterRadius(count: number): number {
  if (count <= 1) return 0;
  return 1.35 + Math.cbrt(count) * 1.38;
}

function nodeScale(node: GraphNode): number {
  const connections = node.dependencyCount + node.dependentCount;
  return (
    0.34 +
    Math.min(0.27, Math.sqrt(connections) * 0.048) +
    (node.isEntry ? 0.04 : 0)
  );
}

function fibonacciPoint(index: number, count: number): Vec3 {
  const y = 1 - ((index + 0.5) / Math.max(count, 1)) * 2;
  const radius = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = index * GOLDEN_ANGLE;
  return [Math.cos(theta) * radius, y, Math.sin(theta) * radius];
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

/**
 * Deterministic clustered layout. Files live in folder-based modules, modules
 * are placed around the largest module, and node positions remain stable while
 * filters change. No random values are used, so a repository always produces
 * the same map.
 */
export function computeGraphLayout(nodes: GraphNode[]): GraphLayout {
  const positions = new Map<string, Vec3>();
  const nodeScales = new Map<string, number>();
  const groupCenters = new Map<string, Vec3>();
  const grouped = new Map<string, GraphNode[]>();

  for (const node of nodes) {
    const list = grouped.get(node.group) ?? [];
    list.push(node);
    grouped.set(node.group, list);
  }

  const orderedGroups = [...grouped.entries()].sort(
    (a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]),
  );

  if (orderedGroups.length === 0) {
    return {
      positions,
      groupCenters,
      nodeScales,
      boundsRadius: 10,
    };
  }

  const primary = orderedGroups[0];
  const primaryRadius = clusterRadius(primary[1].length);
  const remaining = orderedGroups.slice(1);
  const orbitRadius = Math.max(
    primaryRadius + 8,
    11 + Math.sqrt(Math.max(remaining.length, 1)) * 2.45,
  );
  const centers = new Map<string, Vec3>();
  centers.set(primary[0], [0, 0, 0]);

  remaining.forEach(([groupId], index) => {
    const count = remaining.length;
    const point = fibonacciPoint(index, count);
    const spread = 0.84 + deterministicUnit(`${groupId}:orbit`) * 0.26;
    const yStretch = count <= 2 ? 0.45 : 0.62;
    centers.set(groupId, [
      point[0] * orbitRadius * spread,
      point[1] * orbitRadius * yStretch,
      point[2] * orbitRadius * spread,
    ]);
  });

  for (const [groupId, groupNodes] of orderedGroups) {
    const center = centers.get(groupId) ?? [0, 0, 0];
    const radius = clusterRadius(groupNodes.length);
    const sorted = [...groupNodes].sort((a, b) =>
      a.path.localeCompare(b.path),
    );
    const labelCenter: Vec3 = [0, 0, 0];

    sorted.forEach((node, index) => {
      const point = fibonacciPoint(index, sorted.length);
      const fill = Math.cbrt(
        (index + 0.75) / Math.max(sorted.length, 1),
      );
      const jitter =
        (deterministicUnit(`${node.id}:x`) - 0.5) * 0.42 +
        (deterministicUnit(`${node.id}:y`) - 0.5) * 0.28;
      const polar = radius * fill;
      const local: Vec3 = [
        point[0] * polar + jitter,
        point[1] * polar * 0.82 + jitter * 0.55,
        point[2] * polar,
      ];
      const position = add(center, local);
      positions.set(node.id, position);
      nodeScales.set(node.id, nodeScale(node));
      labelCenter[0] += position[0];
      labelCenter[1] += position[1];
      labelCenter[2] += position[2];
    });

    if (sorted.length > 0) {
      labelCenter[0] /= sorted.length;
      labelCenter[1] = labelCenter[1] / sorted.length + radius * 0.58 + 1;
      labelCenter[2] /= sorted.length;
      groupCenters.set(groupId, labelCenter);
    }
  }

  let boundsRadius = 1;
  for (const position of positions.values()) {
    boundsRadius = Math.max(
      boundsRadius,
      Math.hypot(position[0], position[1], position[2]) + 1.4,
    );
  }

  return { positions, groupCenters, nodeScales, boundsRadius };
}
