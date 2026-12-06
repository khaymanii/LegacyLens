"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import {
  Billboard,
  OrbitControls,
  PerspectiveCamera,
} from "@react-three/drei";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";

import { LIMITS, LANGUAGE_META } from "@/lib/constants";
import type { GraphEdge, GraphNode } from "@/lib/types";
import { hashCode } from "@/lib/utils";
import type { GraphLayout, Vec3 } from "./graph-layout";

interface FocusRequest {
  nodeId: string;
  token: number;
}

interface SceneProps {
  nodes: GraphNode[];
  edges: GraphEdge[];
  layout: GraphLayout;
  selectedId: string | null;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string | null) => void;
  focusRequest: FocusRequest | null;
  resetToken: number;
  autoRotate: boolean;
  labelRefs: { current: Map<string, HTMLDivElement> };
  labelPositions: Map<string, Vec3>;
}

const ACCENT = new THREE.Color("#5eead4");

function baseNodeScale(layout: GraphLayout, node: GraphNode): number {
  return layout.nodeScales.get(node.id) ?? 0.25;
}

function NodeCloud({
  nodes,
  layout,
  selectedId,
  neighborhood,
  hoveredId,
  onHover,
  onSelect,
}: {
  nodes: GraphNode[];
  layout: GraphLayout;
  selectedId: string | null;
  neighborhood: Set<string>;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
  onSelect: (id: string) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const color = useMemo(() => new THREE.Color(), []);
  const { gl } = useThree();

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;

    nodes.forEach((node, index) => {
      const position = layout.positions.get(node.id) ?? [0, 0, 0];
      const selected = selectedId === node.id;
      const hovered = hoveredId === node.id;
      const dimmed = Boolean(selectedId) && !neighborhood.has(node.id);
      const isNeighbor = Boolean(selectedId) && neighborhood.has(node.id);
      const scale = baseNodeScale(layout, node);

      dummy.position.set(position[0], position[1], position[2]);
      dummy.scale.setScalar(
        scale * (selected ? 1.22 : hovered ? 1.16 : isNeighbor ? 1.04 : 1),
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);

      color.set(LANGUAGE_META[node.language].color);
      if (selected) {
        color.lerp(new THREE.Color("#eafff9"), 0.38);
      } else if (hovered) {
        color.lerp(new THREE.Color("#ffffff"), 0.18);
      } else if (dimmed) {
        color.multiplyScalar(0.2);
      } else if (isNeighbor) {
        color.lerp(new THREE.Color("#ffffff"), 0.09);
      }
      mesh.setColorAt(index, color);
    });

    mesh.count = nodes.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [nodes, layout, selectedId, neighborhood, hoveredId, dummy, color]);

  useEffect(() => {
    gl.domElement.style.cursor = hoveredId ? "pointer" : "grab";
    return () => {
      gl.domElement.style.cursor = "";
    };
  }, [gl, hoveredId]);

  const handlePointerMove = useCallback(
    (event: { instanceId?: number; stopPropagation: () => void }) => {
      event.stopPropagation();
      if (event.instanceId === undefined) {
        onHover(null);
        return;
      }
      const node = nodes[event.instanceId];
      onHover(node?.id ?? null);
    },
    [nodes, onHover],
  );

  return (
    <>
      <instancedMesh
        ref={meshRef}
        args={[undefined, undefined, Math.max(nodes.length, 1)]}
        frustumCulled={false}
        onPointerMove={handlePointerMove}
        onPointerOut={() => onHover(null)}
        onClick={(event) => {
          event.stopPropagation();
          if (event.instanceId === undefined) return;
          const node = nodes[event.instanceId];
          if (node) onSelect(node.id);
        }}
      >
        <sphereGeometry args={[1, 20, 20]} />
        <meshStandardMaterial
          roughness={0.36}
          metalness={0.16}
          emissive="#0a2422"
          emissiveIntensity={0.3}
          toneMapped={false}
        />
      </instancedMesh>

      {selectedId
        ? (() => {
            const selected = nodes.find((node) => node.id === selectedId);
            if (!selected) return null;
            const position = layout.positions.get(selected.id) ?? [0, 0, 0];
            const scale = baseNodeScale(layout, selected);
            return (
              <SelectedNode
                key={selected.id}
                position={position}
                scale={scale}
                color={LANGUAGE_META[selected.language].color}
              />
            );
          })()
        : null}
    </>
  );
}

function SelectedNode({
  position,
  scale,
  color,
}: {
  position: Vec3;
  scale: number;
  color: string;
}) {
  const ringRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const pulse = 1 + Math.sin(clock.elapsedTime * 2.1) * 0.045;
    ringRef.current.scale.setScalar(pulse);
  });

  return (
    <group position={position}>
      <Billboard>
        <mesh ref={ringRef} renderOrder={3}>
          <ringGeometry
            args={[scale * 2.1, scale * 2.24, 64]}
          />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.82}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
        <mesh renderOrder={2}>
          <ringGeometry args={[scale * 2.72, scale * 2.76, 64]} />
          <meshBasicMaterial
            color={color}
            transparent
            opacity={0.18}
            side={THREE.DoubleSide}
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
      <pointLight
        color={color}
        intensity={1.8}
        distance={6}
        decay={2}
      />
    </group>
  );
}

function EdgeLines({
  edges,
  nodesById,
  positions,
  selectedId,
  neighborhood,
  hoveredId,
}: {
  edges: GraphEdge[];
  nodesById: Map<string, GraphNode>;
  positions: Map<string, Vec3>;
  selectedId: string | null;
  neighborhood: Set<string>;
  hoveredId: string | null;
}) {
  const geometry = useMemo(() => {
    const positionsArray = new Float32Array(edges.length * 6);
    const colorsArray = new Float32Array(edges.length * 6);
    const sourceColor = new THREE.Color();
    const targetColor = new THREE.Color();
    const mixed = new THREE.Color();

    edges.forEach((edge, index) => {
      const source = positions.get(edge.source) ?? [0, 0, 0];
      const target = positions.get(edge.target) ?? [0, 0, 0];
      const offset = index * 6;
      positionsArray[offset] = source[0];
      positionsArray[offset + 1] = source[1];
      positionsArray[offset + 2] = source[2];
      positionsArray[offset + 3] = target[0];
      positionsArray[offset + 4] = target[1];
      positionsArray[offset + 5] = target[2];

      const sourceNode = nodesById.get(edge.source);
      const targetNode = nodesById.get(edge.target);
      sourceColor.set(
        sourceNode ? LANGUAGE_META[sourceNode.language].color : "#466173",
      );
      targetColor.set(
        targetNode ? LANGUAGE_META[targetNode.language].color : "#466173",
      );
      mixed.copy(sourceColor).lerp(targetColor, 0.5);

      if (selectedId) {
        const touchesSelected =
          edge.source === selectedId || edge.target === selectedId;
        if (touchesSelected) {
          mixed.copy(ACCENT).lerp(new THREE.Color("#ffffff"), 0.18);
        } else if (
          neighborhood.has(edge.source) &&
          neighborhood.has(edge.target)
        ) {
          mixed.multiplyScalar(0.5);
        } else {
          mixed.set("#111b23");
        }
      } else if (hoveredId) {
        if (edge.source === hoveredId || edge.target === hoveredId) {
          mixed.lerp(new THREE.Color("#d9fffa"), 0.34);
        } else {
          mixed.multiplyScalar(0.32);
        }
      } else {
        mixed.set("#284454");
      }

      colorsArray[offset] = mixed.r;
      colorsArray[offset + 1] = mixed.g;
      colorsArray[offset + 2] = mixed.b;
      colorsArray[offset + 3] = mixed.r;
      colorsArray[offset + 4] = mixed.g;
      colorsArray[offset + 5] = mixed.b;
    });

    const nextGeometry = new THREE.BufferGeometry();
    nextGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(positionsArray, 3),
    );
    nextGeometry.setAttribute(
      "color",
      new THREE.BufferAttribute(colorsArray, 3),
    );
    return nextGeometry;
  }, [edges, nodesById, positions, selectedId, neighborhood, hoveredId]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  if (edges.length === 0) return null;

  return (
    <lineSegments geometry={geometry} frustumCulled={false}>
      <lineBasicMaterial
        vertexColors
        transparent
        opacity={selectedId ? 0.62 : 0.44}
        depthWrite={false}
        toneMapped={false}
      />
    </lineSegments>
  );
}

function DustField({ radius }: { radius: number }) {
  const pointsRef = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const count = 480;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const seed = hashCode(`dust-${index}`);
      const theta = ((seed % 10000) / 10000) * Math.PI * 2;
      const phi = Math.acos(1 - 2 * (((seed >>> 10) % 10000) / 10000));
      const distance = radius * (1.18 + ((seed >>> 4) % 1000) / 1600);
      positions[index * 3] = Math.sin(phi) * Math.cos(theta) * distance;
      positions[index * 3 + 1] = Math.cos(phi) * distance;
      positions[index * 3 + 2] = Math.sin(phi) * Math.sin(theta) * distance;
    }
    const next = new THREE.BufferGeometry();
    next.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return next;
  }, [radius]);

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  useFrame((_, delta) => {
    if (!pointsRef.current) return;
    pointsRef.current.rotation.y += delta * 0.006;
  });

  return (
    <points ref={pointsRef} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        color="#63828f"
        size={0.028}
        transparent
        opacity={0.38}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}

function ViewportLabels({
  positions,
  labelRefs,
}: {
  positions: Map<string, Vec3>;
  labelRefs: { current: Map<string, HTMLDivElement> };
}) {
  const { camera, size } = useThree();
  const projected = useMemo(() => new THREE.Vector3(), []);

  useFrame(() => {
    for (const [id, position] of positions) {
      const element = labelRefs.current.get(id);
      if (!element) continue;
      projected.set(position[0], position[1], position[2]).project(camera);
      if (
        projected.z < -1 ||
        projected.z > 1 ||
        projected.x < -1.12 ||
        projected.x > 1.12 ||
        projected.y < -1.12 ||
        projected.y > 1.12
      ) {
        element.style.visibility = "hidden";
        continue;
      }
      const x = (projected.x * 0.5 + 0.5) * size.width;
      const y = (-projected.y * 0.5 + 0.5) * size.height;
      element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
      element.style.visibility = "visible";
    }
  });

  return null;
}

function CameraRig({
  boundsRadius,
  focusRequest,
  resetToken,
}: {
  boundsRadius: number;
  focusRequest: FocusRequest | null;
  resetToken: number;
}) {
  const { camera } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const animation = useRef<{
    fromPosition: THREE.Vector3;
    toPosition: THREE.Vector3;
    fromTarget: THREE.Vector3;
    toTarget: THREE.Vector3;
    startedAt: number | null;
    duration: number;
  } | null>(null);
  const previousReset = useRef(resetToken);
  const previousFocus = useRef(focusRequest?.token ?? 0);

  const fitDistance = useCallback(() => {
    const perspective = camera as THREE.PerspectiveCamera;
    const verticalFov = THREE.MathUtils.degToRad(perspective.fov ?? 46);
    const vertical =
      boundsRadius / Math.max(Math.tan(verticalFov / 2), 0.15);
    const horizontal =
      boundsRadius /
      Math.max(Math.tan(verticalFov / 2) * (perspective.aspect || 1), 0.15);
    return Math.max(vertical, horizontal) * 0.98;
  }, [boundsRadius, camera]);

  const animateTo = useCallback(
    (position: THREE.Vector3, target: THREE.Vector3, duration = 0.85) => {
      const controls = controlsRef.current;
      if (!controls) return;
      animation.current = {
        fromPosition: camera.position.clone(),
        toPosition: position,
        fromTarget: controls.target.clone(),
        toTarget: target,
        startedAt: null,
        duration,
      };
    },
    [camera],
  );

  const resetCamera = useCallback(
    (instant = false) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const distance = fitDistance();
      const direction = new THREE.Vector3(0.34, 0.42, 0.84).normalize();
      const target = new THREE.Vector3(0, 0, 0);
      const position = direction.multiplyScalar(distance);
      if (instant) {
        camera.position.copy(position);
        controls.target.copy(target);
        controls.update();
        return;
      }
      animateTo(position, target, 0.9);
    },
    [animateTo, camera, fitDistance],
  );

  useLayoutEffect(() => {
    resetCamera(true);
    // The initial camera is only positioned once per bounds change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boundsRadius]);

  useEffect(() => {
    if (resetToken === previousReset.current) return;
    previousReset.current = resetToken;
    resetCamera(false);
  }, [resetToken, resetCamera]);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.token === previousFocus.current) return;
    previousFocus.current = focusRequest.token;
    const controls = controlsRef.current;
    if (!controls) return;
    // Focus data is attached to the request by the scene below.
    const event = focusRequest as FocusRequest & { position?: Vec3 };
    if (!event.position) return;
    const target = new THREE.Vector3(...event.position);
    const direction = camera.position
      .clone()
      .sub(controls.target)
      .normalize();
    if (direction.lengthSq() < 0.01) direction.set(0.34, 0.4, 0.84);
    const distance = Math.max(8.5, boundsRadius * 0.26);
    animateTo(target.clone().add(direction.multiplyScalar(distance)), target);
  }, [focusRequest, animateTo, boundsRadius, camera]);

  useFrame(({ clock }) => {
    const controls = controlsRef.current;
    const current = animation.current;
    if (!controls || !current) return;
    if (current.startedAt === null) current.startedAt = clock.elapsedTime;
    const elapsed = clock.elapsedTime - current.startedAt;
    const raw = Math.min(elapsed / current.duration, 1);
    const eased = 1 - Math.pow(1 - raw, 3);
    camera.position.lerpVectors(
      current.fromPosition,
      current.toPosition,
      eased,
    );
    controls.target.lerpVectors(
      current.fromTarget,
      current.toTarget,
      eased,
    );
    controls.update();
    if (raw >= 1) animation.current = null;
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={0.55}
      zoomSpeed={0.8}
      panSpeed={0.65}
      minDistance={2.5}
      maxDistance={boundsRadius * 7}
      onStart={() => {
        animation.current = null;
      }}
    />
  );
}

function SceneContent({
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
}: SceneProps) {
  const nodesById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );

  const neighborhood = useMemo(() => {
    const set = new Set<string>();
    if (!selectedId) return set;
    set.add(selectedId);
    for (const edge of edges) {
      if (edge.source === selectedId) set.add(edge.target);
      if (edge.target === selectedId) set.add(edge.source);
    }
    return set;
  }, [edges, selectedId]);

  const resolvedFocus = useMemo(() => {
    if (!focusRequest) return null;
    const position = layout.positions.get(focusRequest.nodeId);
    return {
      ...focusRequest,
      position,
    } as FocusRequest & { position?: Vec3 };
  }, [focusRequest, layout.positions]);

  const fogNear = layout.boundsRadius * 1.8;
  const fogFar = layout.boundsRadius * 5.2;

  return (
    <>
      <color attach="background" args={["#07090d"]} />
      <fog attach="fog" args={["#07090d", fogNear, fogFar]} />
      <ambientLight intensity={1.65} color="#edf5f8" />
      <hemisphereLight intensity={0.85} color="#d8f5f4" groundColor="#10191e" />
      <pointLight
        position={[
          layout.boundsRadius * 0.8,
          layout.boundsRadius * 1.1,
          layout.boundsRadius * 1.3,
        ]}
        intensity={2.8}
        color="#ffffff"
        distance={layout.boundsRadius * 4}
        decay={2}
      />
      <pointLight
        position={[
          -layout.boundsRadius,
          -layout.boundsRadius * 0.6,
          -layout.boundsRadius * 0.7,
        ]}
        intensity={1.1}
        color="#39a3ad"
        distance={layout.boundsRadius * 4}
        decay={2}
      />

      <DustField radius={layout.boundsRadius} />
      <EdgeLines
        edges={edges}
        nodesById={nodesById}
        positions={layout.positions}
        selectedId={selectedId}
        neighborhood={neighborhood}
        hoveredId={hoveredId}
      />
      <NodeCloud
        nodes={nodes}
        layout={layout}
        selectedId={selectedId}
        neighborhood={neighborhood}
        hoveredId={hoveredId}
        onHover={onHover}
        onSelect={onSelect}
      />
      <ViewportLabels
        positions={labelPositions}
        labelRefs={labelRefs}
      />
      <CameraRig
        boundsRadius={layout.boundsRadius}
        focusRequest={resolvedFocus}
        resetToken={resetToken}
      />
      <AutoRotate autoRotate={autoRotate} />
    </>
  );
}

function AutoRotate({ autoRotate }: { autoRotate: boolean }) {
  const { controls } = useThree() as unknown as {
    controls: OrbitControlsImpl | null;
  };
  useEffect(() => {
    if (!controls) return;
    controls.autoRotate = autoRotate;
    controls.autoRotateSpeed = 0.32;
    controls.update();
  }, [autoRotate, controls]);
  return null;
}

export default function GraphScene(props: SceneProps) {
  const cameraPosition = useMemo<[number, number, number]>(() => {
    const distance = props.layout.boundsRadius * 1.88;
    return [distance * 0.33, distance * 0.4, distance * 0.83];
  }, [props.layout.boundsRadius]);

  return (
    <>
      <PerspectiveCamera
        makeDefault
        position={cameraPosition}
        fov={46}
        near={0.1}
        far={props.layout.boundsRadius * 12}
      />
      <SceneContent {...props} />
    </>
  );
}

export const GRAPH_NODE_LIMIT = LIMITS.maxGraphNodes;
