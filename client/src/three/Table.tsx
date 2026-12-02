import { useMemo } from 'react';
import * as THREE from 'three';
import { ContactShadows } from '@react-three/drei';
import { useLayout } from './layout';

function feltTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 118 + Math.random() * 30;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function woodTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6b3d1e';
  ctx.fillRect(0, 0, 512, 32);
  for (let i = 0; i < 70; i++) {
    ctx.strokeStyle = `rgba(${40 + Math.random() * 30},${20 + Math.random() * 15},8,${0.25 + Math.random() * 0.35})`;
    ctx.lineWidth = 1 + Math.random() * 2;
    ctx.beginPath();
    const y = Math.random() * 32;
    ctx.moveTo(0, y);
    for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.03 + i) * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Rounded felt surface with a wooden rim; an ellipse sized to the current layout. */
export function Table() {
  const { layout } = useLayout();
  const ax = layout.rx + 0.95;
  const az = layout.rz + 0.95;
  const felt = useMemo(feltTexture, []);
  const wood = useMemo(woodTexture, []);
  const rim = useMemo(() => {
    const pts = Array.from({ length: 96 }, (_, i) => {
      const a = (i / 96) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * ax, 0, Math.sin(a) * az);
    });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 160, 0.13, 12, true);
  }, [ax, az]);

  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} scale={[ax, az, 1]} position-y={-0.002}>
        <circleGeometry args={[1, 96]} />
        <meshStandardMaterial map={felt} color="#1f7a4f" roughness={0.95} />
      </mesh>
      {/* darker inner ring for depth */}
      <mesh rotation-x={-Math.PI / 2} scale={[ax * 0.6, az * 0.6, 1]} position-y={-0.001}>
        <ringGeometry args={[0.98, 1, 96]} />
        <meshBasicMaterial color="#0f4a2e" transparent opacity={0.35} />
      </mesh>
      <mesh geometry={rim} position-y={0.02}>
        <meshStandardMaterial map={wood} color="#8a5531" roughness={0.55} metalness={0.05} />
      </mesh>
      <ContactShadows position={[0, 0.001, 0]} scale={[ax * 2, az * 2]} resolution={512} far={1.2} blur={2.4} opacity={0.55} frames={Infinity} />
    </group>
  );
}

export function Lighting() {
  return (
    <>
      <ambientLight intensity={0.75} />
      <hemisphereLight args={['#c9c3ff', '#1a1430', 0.45]} />
      <directionalLight position={[2.5, 8, 4]} intensity={1.6} />
    </>
  );
}
