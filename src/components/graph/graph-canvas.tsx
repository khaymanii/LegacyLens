"use client";

import { Canvas } from "@react-three/fiber";

import type { GraphEdge, GraphNode } from "@/lib/types";
import type { GraphLayout, Vec3 } from "./graph-layout";
import GraphScene from "./graph-scene";

interface GraphCanvasProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  layout: GraphLayout;
  selectedId: string | null;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  focusRequest: { nodeId: string; token: number } | null;
  resetToken: number;
  autoRotate: boolean;
  labelRefs: { current: Map<string, HTMLDivElement> };
  labelPositions: Map<string, Vec3>;
}

export default function GraphCanvas({
  nodes,
  edges,
  layout,
  selectedId,
  hoveredId,
  onHover,
  onSelect,
  focusRequest,
  resetToken,
  autoRotate,
  labelRefs,
  labelPositions,
}: GraphCanvasProps) {
  return (
    <Canvas
      dpr={[1, 1.8]}
      gl={{
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
        stencil: false,
      }}
      performance={{ min: 0.65 }}
      onPointerMissed={() => onSelect(null)}
      style={{ width: "100%", height: "100%", touchAction: "none" }}
    >
      <GraphScene
        nodes={nodes}
        edges={edges}
        layout={layout}
        selectedId={selectedId}
        hoveredId={hoveredId}
        onHover={onHover}
        onSelect={onSelect}
        focusRequest={focusRequest}
        resetToken={resetToken}
        autoRotate={autoRotate}
        labelRefs={labelRefs}
        labelPositions={labelPositions}
      />
    </Canvas>
  );
}
