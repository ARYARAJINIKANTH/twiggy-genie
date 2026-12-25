import { Suspense, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { Burger } from './Hero3D';
import { HERO_IMAGE } from './images';
import { usePrefersReducedMotion } from './ui';

/**
 * Cinematic welcome scene — a full-screen 3D food universe:
 * the hero burger centre-stage, a floating pizza, a golden dosa cone and a
 * ring of drifting ingredients (tomato, basil, chili, cheese, onion, lime),
 * with mouse-parallax camera drift and warm cinematic lighting.
 *
 * All geometry is procedural three.js (no external GLB/HDR requests), so
 * the scene is fully self-contained. Rendered with alpha over the page's
 * deep-forest backdrop. Falls back to layered photography when WebGL is
 * unavailable or the user prefers reduced motion.
 */

function Pizza() {
  const pepperoni: [number, number][] = [
    [0.42, 0.3], [-0.5, 0.42], [0.1, -0.55], [-0.35, -0.28], [0.62, -0.3], [-0.08, 0.62], [0.3, 0.05],
  ];
  return (
    <group rotation={[0.5, 0.2, 0.12]}>
      {/* crust */}
      <mesh>
        <cylinderGeometry args={[1.05, 1.05, 0.13, 48]} />
        <meshStandardMaterial color="#e9b96f" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.045, 0]}>
        <torusGeometry args={[0.95, 0.1, 14, 48]} />
        <meshStandardMaterial color="#d99e4e" roughness={0.7} />
      </mesh>
      {/* cheese */}
      <mesh position={[0, 0.075, 0]}>
        <cylinderGeometry args={[0.88, 0.88, 0.05, 48]} />
        <meshStandardMaterial color="#ffc95e" roughness={0.5} emissive="#8a5200" emissiveIntensity={0.14} />
      </mesh>
      {pepperoni.map(([x, z], i) => (
        <mesh key={i} position={[x, 0.13, z]}>
          <cylinderGeometry args={[0.16, 0.16, 0.05, 24]} />
          <meshStandardMaterial color="#b03a2a" roughness={0.55} />
        </mesh>
      ))}
      {[[0.2, -0.2], [-0.6, 0.1], [0.55, 0.55]].map(([x, z], i) => (
        <mesh key={i} position={[x, 0.14, z]} rotation={[0, i, 0]} scale={[1, 1, 0.35]}>
          <sphereGeometry args={[0.17, 18, 12]} />
          <meshStandardMaterial color="#3e7c4f" roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

function DosaCone() {
  return (
    <group rotation={[0.35, 0.4, -0.25]}>
      <mesh>
        <cylinderGeometry args={[0.16, 0.62, 1.15, 32, 1, true]} />
        <meshStandardMaterial color="#e5a44e" roughness={0.8} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.3, 0.07, 12, 32]} />
        <meshStandardMaterial color="#c97e35" roughness={0.85} />
      </mesh>
      {[[0.3, 0.1, 0.35], [-0.35, -0.2, 0.3], [0.1, 0.35, -0.4]].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]} rotation={[0.5, i * 1.3, 0.3]} scale={[1, 0.8, 0.35]}>
          <sphereGeometry args={[0.12, 16, 12]} />
          <meshStandardMaterial color="#7cb08f" roughness={0.8} />
        </mesh>
      ))}
    </group>
  );
}

function Tomato({ position, s = 1 }: { position: [number, number, number]; s?: number }) {
  return (
    <Float speed={1.7} rotationIntensity={0.5} floatIntensity={1.2} position={position}>
      <group scale={s}>
        <mesh>
          <sphereGeometry args={[0.3, 24, 18]} />
          <meshStandardMaterial color="#d64533" roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.28, 0]} scale={[1, 0.55, 1]}>
          <coneGeometry args={[0.13, 0.16, 12]} />
          <meshStandardMaterial color="#2e6b34" roughness={0.8} />
        </mesh>
      </group>
    </Float>
  );
}

function IngredientRing() {
  return (
    <group>
      <Float speed={2.2} rotationIntensity={0.8} floatIntensity={1.5} position={[-2.6, 1.15, -0.4]}>
        <mesh rotation={[0.4, 0.2, 1.9]}>
          <torusGeometry args={[0.34, 0.1, 10, 24, Math.PI * 1.25]} />
          <meshStandardMaterial color="#d64533" roughness={0.35} />
        </mesh>
      </Float>
      <Float speed={1.9} rotationIntensity={0.7} floatIntensity={1.3} position={[2.75, 1.3, -0.6]}>
        <mesh rotation={[-0.3, 0.7, 2.4]}>
          <torusGeometry args={[0.3, 0.09, 10, 24, Math.PI * 1.2]} />
          <meshStandardMaterial color="#c7431f" roughness={0.35} />
        </mesh>
      </Float>
      <Tomato position={[2.55, -0.75, 0.3]} />
      <Tomato position={[-2.85, -0.5, 0.2]} s={0.8} />
      <Float speed={2.5} rotationIntensity={1.1} floatIntensity={1.5} position={[-2.2, 0.1, 0.9]}>
        <mesh rotation={[0.7, 0.4, 0.8]} scale={[1, 1, 0.28]}>
          <sphereGeometry args={[0.3, 20, 14]} />
          <meshStandardMaterial color="#3e7c4f" roughness={0.7} />
        </mesh>
      </Float>
      <Float speed={2.1} rotationIntensity={0.9} floatIntensity={1.3} position={[1.9, 0.55, 1]}>
        <mesh rotation={[0.4, 0.5, 0.2]}>
          <boxGeometry args={[0.36, 0.36, 0.36]} />
          <meshStandardMaterial color="#ffb627" roughness={0.5} />
        </mesh>
      </Float>
      {/* cheese wedge */}
      <Float speed={2.3} rotationIntensity={1} floatIntensity={1.4} position={[-1.8, -1.05, 0.4]}>
        <mesh rotation={[0.3, 0.6, 0.15]}>
          <cylinderGeometry args={[0.55, 0.55, 0.22, 24, 1, false, 0, Math.PI * 0.55]} />
          <meshStandardMaterial color="#ffcf5e" roughness={0.45} />
        </mesh>
      </Float>
      {/* onion rings */}
      <Float speed={1.8} rotationIntensity={0.6} floatIntensity={1.2} position={[2.3, -1.25, 0.5]}>
        <group rotation={[0.9, 0.3, 0.2]}>
          <mesh>
            <torusGeometry args={[0.26, 0.055, 10, 32]} />
            <meshStandardMaterial color="#e9d8f2" roughness={0.35} />
          </mesh>
          <mesh position={[0.12, 0.18, 0.05]}>
            <torusGeometry args={[0.18, 0.045, 10, 32]} />
            <meshStandardMaterial color="#f3e7fa" roughness={0.35} />
          </mesh>
        </group>
      </Float>
      {/* lime half */}
      <Float speed={2.4} rotationIntensity={0.8} floatIntensity={1.3} position={[-3.1, 0.75, -0.8]}>
        <group rotation={[0.6, 0.4, 0.3]}>
          <mesh scale={[1, 1, 0.55]}>
            <sphereGeometry args={[0.26, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#9bc53d" roughness={0.45} />
          </mesh>
          <mesh position={[0, 0.01, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.82, 0.82, 1]}>
            <circleGeometry args={[0.24, 24]} />
            <meshStandardMaterial color="#e8f5c8" roughness={0.6} />
          </mesh>
        </group>
      </Float>
    </group>
  );
}

/** Smooth mouse-parallax camera drift (disabled for reduced motion upstream). */
function CameraRig() {
  useFrame((state, delta) => {
    const { x, y } = state.pointer;
    const cam = state.camera;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, x * 0.85, 2.6, delta);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, 1.15 - y * 0.5, 2.6, delta);
    cam.lookAt(0, 0.1, 0);
  });
  return null;
}

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

function PhotoBackdrop() {
  return (
    <div className="relative h-full w-full" aria-hidden>
      <img src={HERO_IMAGE} alt="" className="h-full w-full object-cover opacity-70" />
      <div className="absolute inset-0 bg-[#0e2c25]/55" />
    </div>
  );
}

export default function Welcome3D({ className }: { className?: string }) {
  const reduced = usePrefersReducedMotion();
  const [failed, setFailed] = useState(false);
  const hasWebgl = useMemo(() => webglAvailable(), []);
  const sparkleCount = useMemo(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 36 : 85), []);

  if (reduced || !hasWebgl || failed) {
    return (
      <div className={className} role="img" aria-label="A table of freshly prepared food">
        <PhotoBackdrop />
      </div>
    );
  }

  return (
    <div className={className} role="img" aria-label="Cinematic 3D scene of a gourmet burger, pizza and dosa with floating ingredients">
      <Canvas
        dpr={[1, 1.75]}
        camera={{ position: [0, 1.15, 7.2], fov: 42 }}
        gl={{ antialias: true, alpha: true }}
        onError={() => setFailed(true)}
        style={{ background: 'transparent' }}
      >
        <ambientLight intensity={0.75} />
        <directionalLight position={[4, 6, 4]} intensity={1.9} color="#fff0d8" />
        <directionalLight position={[-5, 3, -3]} intensity={0.6} color="#ffd9b0" />
        <pointLight position={[0, -2.5, 3.5]} intensity={0.5} color="#ff6b35" />
        <pointLight position={[-4, 2, 2]} intensity={0.3} color="#ffb35c" />
        <Suspense fallback={null}>
          <group position={[0, -0.05, 0]}>
            <Burger />
          </group>
          <Float speed={1.35} rotationIntensity={0.35} floatIntensity={0.9} position={[-3.15, 1.55, -1.2]} scale={0.78}>
            <Pizza />
          </Float>
          <Float speed={1.6} rotationIntensity={0.5} floatIntensity={1.1} position={[3.25, 1.7, -1.1]} scale={0.85}>
            <DosaCone />
          </Float>
          <IngredientRing />
          <Sparkles count={sparkleCount} scale={[9, 5, 5]} size={2.4} speed={0.32} opacity={0.6} color="#ffb35c" />
          <ContactShadows position={[0, -1.5, 0]} opacity={0.4} scale={11} blur={2.8} far={2.6} color="#081a15" />
        </Suspense>
        <CameraRig />
      </Canvas>
    </div>
  );
}
