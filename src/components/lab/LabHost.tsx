'use client';

// ─── LabHost — full 3D lab scene (R3F Canvas) ─────────────────────────────────
// Reads the engine's mutable snapshot every frame. Any Lab page or Builder
// preview places this inside the LabProvider and overlays controls on top.

import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import { useRef } from 'react';
import * as THREE from 'three';
import { LabObjects } from './labObjects';
import { useLab } from '@/context/LabContext';
import type { LabForceState } from '@/lib/lab/types';

function Floor({ groundY }: { groundY: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  return (
    <mesh
      ref={mesh}
      position={[0, groundY, 0]}
      rotation={[-Math.PI / 2, 0, 0]}
      receiveShadow
    >
      <planeGeometry args={[150, 150]} />
      <meshStandardMaterial color="#0f172a" roughness={0.95} metalness={0} />
    </mesh>
  );
}

function ForceArrows({ forces }: { forces: LabForceState[] }) {
  const refs = useRef<Map<string, THREE.Group>>(new Map());
  const { engine } = useLab();
  useFrame(() => {
    if (!engine) return;
    const snaps = engine.snapshotView.bodies;
    for (const f of forces) {
      const g = refs.current.get(f.id);
      if (!g) continue;
      const snap = snaps.get(f.objectId);
      if (!snap || !f.enabled) {
        g.visible = false;
        continue;
      }
      const mag = Math.hypot(f.vector.x, f.vector.y, f.vector.z);
      if (mag < 1e-6) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      g.position.set(snap.position.x, snap.position.y + 0.4, snap.position.z);
      const len = Math.min(mag * 0.05, 3);
      const dir = new THREE.Vector3(f.vector.x, f.vector.y, f.vector.z).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      g.quaternion.copy(quat);
      g.scale.setScalar(len);
    }
  });
  return (
    <group>
      {forces.map((f) => (
        <group key={f.id} ref={(el) => { if (el) refs.current.set(f.id, el); }}>
          <arrowHelper args={[new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 0), 1, 0x22c55e, 0.3, 0.18]} />
        </group>
      ))}
    </group>
  );
}

function SceneContent({ groundY }: { groundY: number }) {
  const { engine, selectedId, select, objectsVersion } = useLab();
  if (!engine) return null;
  return (
    <group>
      <color attach="background" args={['#05080f']} />
      <ambientLight intensity={0.55} />
      <directionalLight
        position={[10, 16, 8]}
        intensity={1.2}
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
      />
      <Floor groundY={groundY} />
      <Grid
        position={[0, groundY + 0.01, 0]}
        args={[60, 60]}
        cellSize={1}
        cellThickness={0.4}
        cellColor="#1e293b"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#334155"
        fadeDistance={70}
        infiniteGrid
      />
      <LabObjects
        bodies={engine.snapshotView.bodies}
        couplings={engine.liveCouplings}
        selectedId={selectedId}
        onSelect={select}
        version={objectsVersion}
      />
      <ForceArrows forces={engine.currentForces} />
    </group>
  );
}

export function LabHost({ groundY = 0, className }: { groundY?: number; className?: string }) {
  const { engine } = useLab();
  return (
    <div className={className} style={{ position: 'relative', width: '100%', height: '100%' }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [8, 6, 10], fov: 50, near: 0.1, far: 300 }}
        onPointerMissed={() => engine?.select(null)}
        gl={{ antialias: true }}
      >
        <SceneContent groundY={groundY} />
        <OrbitControls
          makeDefault
          target={[0, 1.5, 0]}
          enableDamping
          minDistance={2}
          maxDistance={60}
          maxPolarAngle={Math.PI / 2 - 0.03}
        />
      </Canvas>
    </div>
  );
}