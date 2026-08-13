'use client';

// ─── Lab object visuals (R3F) — render LIVE snapshot state every frame ────────
// Zero React state: each body registers one useFrame that copies the current
// physics transform onto its group/mesh refs. Geometry is built from the
// snapshot's `geometry` hint, so edits (radius/size/height) show instantly.

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { LiveBodySnapshot } from '@/lib/lab/types';
import type { SpringCoupling as EngineCoupling } from '@/lib/lab/engine';

function wedgeGeometry(size: THREE.Vector3): THREE.BufferGeometry {
  const hx = size.x / 2;
  const hy = size.y;
  const hz = size.z / 2;
  const positions = new Float32Array([
    -hx, 0, -hz, hx, 0, -hz, -hx, hy, -hz,
    -hx, 0, hz, hx, 0, hz, -hx, hy, hz,
  ]);
  const index = new Uint32Array([
    0, 1, 2, 3, 4, 5, // end caps
    0, 1, 3, 1, 4, 3, // bottom
    0, 2, 3, 2, 5, 3, // back
    1, 2, 4, 2, 5, 4, // incline
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/** Unit helix (Y from 0..1, radius r) stretched by the group scale. */
function helixGeometry(r: number, turns: number): THREE.BufferGeometry {
  const segments = turns * 24;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, t, Math.sin(a) * r));
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  g.computeBoundingSphere();
  return g;
}

interface BodyVisualProps {
  snap: LiveBodySnapshot;
  selected: boolean;
  onSelect: (id: string) => void;
}

function SphereBody({ snap, selected, onSelect }: BodyVisualProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const radius = snap.geometry?.radius ?? 0.25;
  const geom = useMemo(() => new THREE.SphereGeometry(1, 32, 24), []);
  useFrame(() => {
    if (!mesh.current) return;
    mesh.current.position.set(snap.position.x, snap.position.y, snap.position.z);
    mesh.current.scale.setScalar(radius);
    mesh.current.rotation.set(snap.rotation.x, snap.rotation.y, snap.rotation.z);
  });
  return (
    <mesh ref={mesh} geometry={geom} onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <meshStandardMaterial color={snap.id.includes('ball') ? '#3b82f6' : '#94a3b8'} roughness={0.35} metalness={0.1} emissive={selected ? '#3b82f6' : '#000'} emissiveIntensity={selected ? 0.5 : 0} />
    </mesh>
  );
}

function BoxBody({ snap, selected, onSelect }: BodyVisualProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const s = snap.geometry?.size ?? { x: 0.5, y: 0.5, z: 0.5 };
  const geom = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  useFrame(() => {
    if (!mesh.current) return;
    mesh.current.position.set(snap.position.x, snap.position.y, snap.position.z);
    mesh.current.scale.set(s.x, s.y, s.z);
    mesh.current.rotation.set(snap.rotation.x, snap.rotation.y, snap.rotation.z);
  });
  return (
    <mesh ref={mesh} geometry={geom} onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <meshStandardMaterial color={snap.id.includes('wall') ? '#475569' : '#d97706'} roughness={0.6} emissive={selected ? '#d97706' : '#000'} emissiveIntensity={selected ? 0.5 : 0} />
    </mesh>
  );
}

function CylinderBody({ snap, selected, onSelect }: BodyVisualProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const radius = snap.geometry?.radius ?? 0.2;
  const height = snap.geometry?.height ?? 0.6;
  const geom = useMemo(() => new THREE.CylinderGeometry(1, 1, 1, 28), []);
  useFrame(() => {
    if (!mesh.current) return;
    mesh.current.position.set(snap.position.x, snap.position.y, snap.position.z);
    mesh.current.scale.set(radius, height, radius);
    mesh.current.rotation.set(snap.rotation.x, snap.rotation.y, snap.rotation.z);
  });
  return (
    <mesh ref={mesh} geometry={geom} onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <meshStandardMaterial color="#0ea5e9" roughness={0.4} metalness={0.3} emissive={selected ? '#0ea5e9' : '#000'} emissiveIntensity={selected ? 0.5 : 0} />
    </mesh>
  );
}

function WedgeBody({ snap, selected, onSelect }: BodyVisualProps) {
  const mesh = useRef<THREE.Mesh>(null);
  const s = snap.geometry?.size ?? { x: 2, y: 0.5, z: 1 };
  const geom = useMemo(() => wedgeGeometry(new THREE.Vector3(s.x, s.y, s.z)), [s.x, s.y, s.z]);
  useFrame(() => {
    if (!mesh.current) return;
    mesh.current.position.set(snap.position.x, snap.position.y, snap.position.z);
    mesh.current.rotation.set(snap.rotation.x, snap.rotation.y, snap.rotation.z);
  });
  return (
    <mesh ref={mesh} geometry={geom} onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <meshStandardMaterial color="#8b5e34" roughness={0.7} emissive={selected ? '#8b5e34' : '#000'} emissiveIntensity={selected ? 0.5 : 0} />
    </mesh>
  );
}

function SpringBody({ snap, coupling }: { snap: LiveBodySnapshot; coupling?: EngineCoupling }) {
  const group = useRef<THREE.Group>(null);
  const radius = snap.geometry?.radius ?? 0.18;
  const coil = useMemo(() => {
    const g = helixGeometry(1, 12);
    const mat = new THREE.LineBasicMaterial({ color: '#eab308' });
    return new THREE.Line(g, mat);
  }, []);
  useFrame(() => {
    if (!group.current) return;
    const len = coupling?.currentLength ?? snap.geometry?.height ?? 1.2;
    group.current.position.set(snap.position.x, snap.position.y, snap.position.z);
    group.current.quaternion.identity();
    group.current.scale.set(radius, len, radius);
  });
  return (
    <group ref={group}>
      <primitive object={coil} />
    </group>
  );
}

function PendulumBody({ snap, selected, onSelect }: BodyVisualProps) {
  const group = useRef<THREE.Group>(null);
  const rod = useRef<THREE.Mesh>(null);
  const bob = useRef<THREE.Mesh>(null);
  const pivot = useRef<THREE.Mesh>(null);
  const L = snap.geometry?.height ?? 1.8;
  const radius = snap.geometry?.radius ?? 0.2;
  useFrame(() => {
    if (!group.current || !rod.current || !bob.current || !pivot.current) return;
    const x = snap.position.x;
    const y = snap.position.y;
    const z = snap.position.z;
    pivot.current.position.set(x, y + L, z);
    rod.current.position.set(x, y + L / 2, z);
    rod.current.scale.set(0.03, L, 0.03);
    bob.current.position.set(x, y, z);
    group.current.rotation.set(snap.rotation.x, snap.rotation.y, snap.rotation.z);
  });
  return (
    <group ref={group} onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <mesh ref={pivot} position={[0, L, 0]}>
        <sphereGeometry args={[0.12, 20, 16]} />
        <meshStandardMaterial color="#64748b" />
      </mesh>
      <mesh ref={rod}>
        <cylinderGeometry args={[1, 1, 1, 10]} />
        <meshStandardMaterial color="#94a3b8" />
      </mesh>
      <mesh ref={bob}>
        <sphereGeometry args={[radius, 28, 22]} />
        <meshStandardMaterial color="#f59e0b" emissive={selected ? '#f59e0b' : '#000'} emissiveIntensity={selected ? 0.5 : 0} />
      </mesh>
    </group>
  );
}

function PulleyBody({ snap, onSelect }: { snap: LiveBodySnapshot; onSelect: (id: string) => void }) {
  const wheel = useRef<THREE.Mesh>(null);
  const radius = snap.geometry?.radius ?? 0.3;
  const height = snap.geometry?.height ?? 0.1;
  useFrame(() => {
    if (!wheel.current) return;
    wheel.current.position.set(snap.position.x, snap.position.y, snap.position.z);
  });
  return (
    <group onClick={(e) => { e.stopPropagation(); onSelect(snap.id); }}>
      <mesh ref={wheel}>
        <cylinderGeometry args={[radius, radius, height, 32]} />
        <meshStandardMaterial color="#14b8a6" roughness={0.4} metalness={0.4} />
      </mesh>
    </group>
  );
}

export interface LabObjectsProps {
  bodies: Map<string, LiveBodySnapshot>;
  couplings: EngineCoupling[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** bump when the object set changes while the map reference stays stable */
  version: number;
}

export function LabObjects({ bodies, couplings, selectedId, onSelect, version }: LabObjectsProps) {
  const list = useMemo(() => Array.from(bodies.values()), [bodies, version]);
  return (
    <group>
      {list.map((snap) => {
        const sel = selectedId === snap.id;
        switch (snap.type) {
          case 'ball':
          case 'sphere':
            return <SphereBody key={snap.id} snap={snap} selected={sel} onSelect={onSelect} />;
          case 'box':
          case 'block':
          case 'wall':
            return <BoxBody key={snap.id} snap={snap} selected={sel} onSelect={onSelect} />;
          case 'cylinder':
          case 'weight':
            return <CylinderBody key={snap.id} snap={snap} selected={sel} onSelect={onSelect} />;
          case 'ramp':
            return <WedgeBody key={snap.id} snap={snap} selected={sel} onSelect={onSelect} />;
          case 'spring':
            return <SpringBody key={snap.id} snap={snap} coupling={couplings.find((c) => c.anchorId === snap.id)} />;
          case 'pendulum':
            return <PendulumBody key={snap.id} snap={snap} selected={sel} onSelect={onSelect} />;
          case 'pulley':
            return <PulleyBody key={snap.id} snap={snap} onSelect={onSelect} />;
          default:
            return null;
        }
      })}
      {couplings.map((c) => (
        <SpringRope key={c.anchorId} coupling={c} bodies={bodies} />
      ))}
    </group>
  );
}

function SpringRope({ coupling, bodies }: { coupling: EngineCoupling; bodies: Map<string, LiveBodySnapshot> }) {
  const mesh = useRef<THREE.Mesh>(null);
  const a = bodies.get(coupling.anchorId);
  const b = bodies.get(coupling.targetId);
  useFrame(() => {
    if (!mesh.current || !a || !b) return;
    const ax = a.position.x, ay = a.position.y, az = a.position.z;
    const bx = b.position.x, by = b.position.y, bz = b.position.z;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    mesh.current.position.set(ax + dx / 2, ay + dy / 2, az + dz / 2);
    mesh.current.scale.set(1, len, 1);
    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    mesh.current.quaternion.setFromUnitVectors(up, dir);
  });
  if (!a || !b) return null;
  return (
    <mesh ref={mesh}>
      <cylinderGeometry args={[0.015, 0.015, 1, 6]} />
      <meshStandardMaterial color="#64748b" />
    </mesh>
  );
}
