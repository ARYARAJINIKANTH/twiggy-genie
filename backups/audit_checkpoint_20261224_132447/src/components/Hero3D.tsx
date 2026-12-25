import { Suspense, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { HERO_IMAGE } from './images';
import { usePrefersReducedMotion } from './ui';

/**
 * Cinematic 3D hero — a stylised gourmet burger built from real Three.js
 * geometry (buns, patty, cheese, tomato, lettuce, sesame) with floating
 * ingredients orbiting it. Loaded lazily by the Home page so the initial
 * paint never waits on WebGL. Falls back to a photographic composition
 * when WebGL is unavailable or the user prefers reduced motion.
 *
 * No external GLB/HDR assets are fetched: all geometry/materials are
 * procedural, so the scene works fully offline.
 */

const SESAME: [number, number, number, number][] = [
  // x, y (on the dome), z, yaw
  [0.0, 1.02, 0.32, 0.4], [-0.42, 0.94, 0.42, 1.2], [0.4, 0.95, 0.46, 2.1], [-0.25, 0.9, -0.2, 0.9],
  [0.3, 0.88, -0.3, 1.7], [0.62, 0.68, 0.18, 0.2], [-0.62, 0.66, 0.22, 2.8], [0.05, 1.0, -0.52, 1.1],
  [-0.5, 0.78, -0.45, 0.6], [0.55, 0.74, -0.5, 2.4],
];

export function Burger() {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    const g = group.current;
    if (!g) return;
    const { x, y } = state.pointer;
    const targetY = -0.35 + x * 0.55;
    const targetX = 0.08 - y * 0.25;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, targetY + state.clock.elapsedTime * 0.08, 3.2, delta);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, targetX, 3.2, delta);
  });

  return (
    <group ref={group} rotation={[-0.05, -0.35, 0]}>
      {/* plate */}
      <mesh position={[0, -1.02, 0]} receiveShadow>
        <cylinderGeometry args={[1.85, 1.45, 0.12, 48]} />
        <meshStandardMaterial color="#ffffff" roughness={0.25} metalness={0.05} />
      </mesh>
      <mesh position={[0, -0.94, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.62, 0.045, 12, 64]} />
        <meshStandardMaterial color="#153c32" roughness={0.35} />
      </mesh>

      {/* bottom bun */}
      <mesh position={[0, -0.78, 0]}>
        <cylinderGeometry args={[1.14, 1.05, 0.3, 48]} />
        <meshStandardMaterial color="#e8a15c" roughness={0.65} />
      </mesh>

      {/* patty */}
      <mesh position={[0, -0.45, 0]}>
        <cylinderGeometry args={[1.16, 1.16, 0.34, 48]} />
        <meshStandardMaterial color="#5b3a24" roughness={0.95} />
      </mesh>

      {/* cheese slice + drips */}
      <group position={[0, -0.2, 0]} rotation={[0, 0.5, 0]}>
        <mesh>
          <boxGeometry args={[2.0, 0.07, 2.0]} />
          <meshStandardMaterial color="#ffb627" roughness={0.45} emissive="#7a4a00" emissiveIntensity={0.12} />
        </mesh>
        {[
          [0.95, 0, 0.55, 0.2], [-0.95, 0, -0.4, -0.3], [0.4, 0, 0.98, 0.5], [-0.5, 0, -0.95, 0.9],
        ].map(([x, , z, rz], i) => (
          <mesh key={i} position={[x, -0.16, z]} rotation={[0, 0, rz]}>
            <boxGeometry args={[0.34, 0.34, 0.34]} />
            <meshStandardMaterial color="#ffb627" roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* tomato slices peeking out */}
      <mesh position={[0.42, -0.02, 0.35]} rotation={[0.15, 0.4, 0.1]}>
        <cylinderGeometry args={[0.52, 0.52, 0.14, 32]} />
        <meshStandardMaterial color="#d64533" roughness={0.5} />
      </mesh>
      <mesh position={[-0.45, 0.0, -0.3]} rotation={[-0.1, -0.3, -0.12]}>
        <cylinderGeometry args={[0.48, 0.48, 0.14, 32]} />
        <meshStandardMaterial color="#e2543e" roughness={0.5} />
      </mesh>

      {/* lettuce ruffle */}
      <mesh position={[0, 0.08, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.55]}>
        <torusGeometry args={[1.08, 0.18, 12, 64]} />
        <meshStandardMaterial color="#6fa287" roughness={0.8} />
      </mesh>
      <mesh position={[0.08, 0.16, -0.05]} rotation={[Math.PI / 2, 0, 0.5]} scale={[0.82, 0.82, 0.45]}>
        <torusGeometry args={[1.0, 0.15, 12, 64]} />
        <meshStandardMaterial color="#7cb08f" roughness={0.85} />
      </mesh>

      {/* top bun dome */}
      <mesh position={[0, 0.22, 0]} scale={[1, 0.8, 1]}>
        <sphereGeometry args={[1.14, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color="#efb26b" roughness={0.55} />
      </mesh>
      {SESAME.map(([x, y, z, ry], i) => (
        <mesh key={i} position={[x, y, z]} rotation={[0.3, ry, 0.4]} scale={[1, 0.55, 1.5]}>
          <sphereGeometry args={[0.07, 12, 8]} />
          <meshStandardMaterial color="#fff3d6" roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

function FloatingIngredients() {
  return (
    <group>
      {/* chili peppers */}
      <Float speed={2.2} rotationIntensity={0.7} floatIntensity={1.4} position={[-2.15, 0.85, 0.4]}>
        <mesh rotation={[0.4, 0.2, 1.9]} scale={[1, 1, 1]}>
          <torusGeometry args={[0.34, 0.1, 10, 24, Math.PI * 1.25]} />
          <meshStandardMaterial color="#d64533" roughness={0.35} />
        </mesh>
      </Float>
      <Float speed={1.8} rotationIntensity={0.6} floatIntensity={1.2} position={[2.2, 1.05, -0.3]}>
        <mesh rotation={[-0.3, 0.7, 2.4]}>
          <torusGeometry args={[0.3, 0.09, 10, 24, Math.PI * 1.2]} />
          <meshStandardMaterial color="#c7431f" roughness={0.35} />
        </mesh>
      </Float>

      {/* tomato */}
      <Float speed={1.6} rotationIntensity={0.5} floatIntensity={1.1} position={[2.05, -0.55, 0.55]}>
        <mesh>
          <sphereGeometry args={[0.3, 24, 18]} />
          <meshStandardMaterial color="#d64533" roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.3, 0]} scale={[1, 0.5, 1]}>
          <coneGeometry args={[0.12, 0.18, 12]} />
          <meshStandardMaterial color="#2e6b34" roughness={0.8} />
        </mesh>
      </Float>

      {/* basil leaves */}
      <Float speed={2.6} rotationIntensity={1.2} floatIntensity={1.5} position={[-2.0, -0.35, 0.7]}>
        <mesh rotation={[0.6, 0.4, 0.8]} scale={[1, 1, 0.28]}>
          <sphereGeometry args={[0.3, 20, 14]} />
          <meshStandardMaterial color="#3e7c4f" roughness={0.7} />
        </mesh>
      </Float>
      <Float speed={2.0} rotationIntensity={1.0} floatIntensity={1.3} position={[-1.55, 1.35, -0.5]}>
        <mesh rotation={[-0.4, 0.9, 0.3]} scale={[1, 1, 0.28]}>
          <sphereGeometry args={[0.26, 20, 14]} />
          <meshStandardMaterial color="#4c8a5c" roughness={0.7} />
        </mesh>
      </Float>

      {/* cheese cubes */}
      <Float speed={1.9} rotationIntensity={0.9} floatIntensity={1.2} position={[1.7, 0.35, 0.9]}>
        <mesh rotation={[0.4, 0.5, 0.2]}>
          <boxGeometry args={[0.34, 0.34, 0.34]} />
          <meshStandardMaterial color="#ffb627" roughness={0.5} />
        </mesh>
      </Float>
      <Float speed={2.4} rotationIntensity={1.1} floatIntensity={1.4} position={[-1.75, 0.15, -0.7]}>
        <mesh rotation={[-0.3, 0.8, 0.5]}>
          <boxGeometry args={[0.28, 0.28, 0.28]} />
          <meshStandardMaterial color="#ffc95e" roughness={0.5} />
        </mesh>
      </Float>

      {/* onion rings */}
      <Float speed={1.7} rotationIntensity={0.7} floatIntensity={1.1} position={[1.35, -1.0, -0.4]}>
        <mesh rotation={[1.1, 0.3, 0.2]}>
          <torusGeometry args={[0.26, 0.07, 10, 28]} />
          <meshStandardMaterial color="#e9ddf2" roughness={0.45} />
        </mesh>
      </Float>
      <Float speed={2.1} rotationIntensity={0.8} floatIntensity={1.3} position={[-2.3, -0.85, -0.2]}>
        <mesh rotation={[0.7, -0.4, 0.6]}>
          <torusGeometry args={[0.21, 0.06, 10, 28]} />
          <meshStandardMaterial color="#f3e8fa" roughness={0.45} />
        </mesh>
      </Float>

      {/* lemon half */}
      <Float speed={1.5} rotationIntensity={0.6} floatIntensity={1.0} position={[0.4, 1.55, -0.9]}>
        <mesh rotation={[1.2, 0.2, 0.4]}>
          <cylinderGeometry args={[0.3, 0.3, 0.16, 24]} />
          <meshStandardMaterial color="#f5d13d" roughness={0.45} />
        </mesh>
      </Float>
    </group>
  );
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function PhotoFallback() {
  return (
    <div className="relative h-full w-full">
      <img src={HERO_IMAGE} alt="A table of freshly prepared food" className="h-full w-full object-cover" />
      <div className="absolute inset-0 bg-[#153c32]/10" />
    </div>
  );
}

export default function Hero3D() {
  const reduced = usePrefersReducedMotion();
  const [failed, setFailed] = useState(false);
  const hasWebgl = useMemo(() => webglAvailable(), []);

  if (reduced || !hasWebgl || failed) return <PhotoFallback />;

  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 1.35, 6.4], fov: 40 }}
      gl={{ antialias: true, alpha: true }}
      onCreated={() => undefined}
      onError={() => setFailed(true)}
      style={{ background: 'transparent' }}
      aria-label="Interactive 3D gourmet burger with floating ingredients"
      role="img"
    >
      <ambientLight intensity={0.85} />
      <directionalLight position={[4, 6, 4]} intensity={1.7} color="#fff2df" />
      <directionalLight position={[-5, 3, -3]} intensity={0.55} color="#ffd9b0" />
      <pointLight position={[0, -2, 3]} intensity={0.35} color="#ff6b35" />
      <Suspense fallback={null}>
        <Burger />
        <FloatingIngredients />
        <Sparkles count={55} scale={[7.5, 4.5, 4]} size={2.2} speed={0.35} opacity={0.55} color="#ffb35c" />
        <ContactShadows position={[0, -1.35, 0]} opacity={0.38} scale={9} blur={2.6} far={2.4} color="#153c32" />
      </Suspense>
    </Canvas>
  );
}
