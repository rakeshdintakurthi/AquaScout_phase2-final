import React, { useEffect, useRef } from "react";
import * as THREE from "three";

interface Boat3DPreviewProps {
  heading: number;
  speedMps: number;
  portMotor: number;
  starboardMotor: number;
  title: string;
  hint: string;
}

export const Boat3DPreview: React.FC<Boat3DPreviewProps> = ({
  heading,
  speedMps,
  portMotor,
  starboardMotor,
  title,
  hint,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef({ heading, speedMps, portMotor, starboardMotor });
  liveRef.current = { heading, speedMps, portMotor, starboardMotor };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let animId = 0;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return;
    }

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 190;
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    let orbitTheta = 0.65;
    let orbitPhi = 0.58;

    // Studio-style lighting for clean light-theme 3D look
    const hemi = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.45);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.5);
    keyLight.position.set(5, 9, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
    rimLight.position.set(-6, 3, -4);
    scene.add(rimLight);

    // Subtle 3D Water Plane with animated vertices
    const waterGeo = new THREE.PlaneGeometry(14, 14, 24, 24);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.75,
      flatShading: true,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = -0.18;
    scene.add(waterMesh);

    // 3D AquaScout USV Vessel Group
    const vessel = new THREE.Group();
    const whiteMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.15 });
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3, metalness: 0.25 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
    const greenMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.45,
    });

    // Twin Catamaran Pontoons
    const pontoonGeo = new THREE.BoxGeometry(0.45, 0.34, 2.7);
    const leftPontoon = new THREE.Mesh(pontoonGeo, whiteMat);
    leftPontoon.position.set(-0.68, 0.05, 0);
    vessel.add(leftPontoon);

    const rightPontoon = new THREE.Mesh(pontoonGeo, whiteMat);
    rightPontoon.position.set(0.68, 0.05, 0);
    vessel.add(rightPontoon);

    // Tapered Bows
    const bowGeo = new THREE.ConeGeometry(0.24, 0.65, 6);
    bowGeo.rotateX(Math.PI / 2);
    const bowL = new THREE.Mesh(bowGeo, hullMat);
    bowL.position.set(-0.68, 0.05, 1.65);
    vessel.add(bowL);

    const bowR = new THREE.Mesh(bowGeo, hullMat);
    bowR.position.set(0.68, 0.05, 1.65);
    vessel.add(bowR);

    // Bridge Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.14, 1.75), darkMat);
    deck.position.set(0, 0.26, -0.05);
    vessel.add(deck);

    // Solar / Electronics Canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.34, 1.05), hullMat);
    canopy.position.set(0, 0.48, -0.08);
    vessel.add(canopy);

    // GPS Dome & Whip Antenna
    const gps = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.12, 16), whiteMat);
    gps.position.set(-0.24, 0.71, -0.25);
    vessel.add(gps);

    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.75, 8), darkMat);
    ant.position.set(0.28, 0.98, -0.35);
    vessel.add(ant);

    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), greenMat);
    beacon.position.set(0, 0.7, 0.28);
    vessel.add(beacon);

    // Twin Spinning Propellers
    const propGeo = new THREE.BoxGeometry(0.32, 0.06, 0.05);
    const propL = new THREE.Mesh(propGeo, hullMat);
    propL.position.set(-0.68, 0.02, -1.42);
    vessel.add(propL);

    const propR = new THREE.Mesh(propGeo, hullMat);
    propR.position.set(0.68, 0.02, -1.42);
    vessel.add(propR);

    scene.add(vessel);

    // Orbit Drag Interaction
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      orbitTheta -= (e.clientX - lastX) * 0.01;
      orbitPhi = Math.max(0.2, Math.min(1.25, orbitPhi + (e.clientY - lastY) * 0.008));
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onUp = () => {
      dragging = false;
    };

    const dom = renderer.domElement;
    dom.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const basePosAttr = waterGeo.attributes.position as THREE.BufferAttribute;
    const baseY = new Float32Array(basePosAttr.count);
    for (let i = 0; i < basePosAttr.count; i++) baseY[i] = basePosAttr.getY(i);

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const t = performance.now() * 0.0025;
      const st = liveRef.current;

      // Subtle animated 3D water waves
      for (let i = 0; i < basePosAttr.count; i++) {
        const x = basePosAttr.getX(i);
        const z = basePosAttr.getZ(i);
        basePosAttr.setY(i, baseY[i] + Math.sin(x * 1.1 + t) * 0.035 + Math.cos(z * 1.1 + t) * 0.035);
      }
      basePosAttr.needsUpdate = true;

      // Vessel bobbing & dynamic pitch based on speed
      vessel.position.y = Math.sin(t * 1.4) * 0.04;
      vessel.rotation.x = -(st.speedMps * 0.035);
      vessel.rotation.z = Math.sin(t * 1.1) * 0.025;

      // Spin propellers proportionally to port/starboard motor output
      propL.rotation.z += (st.portMotor / 100) * 0.45;
      propR.rotation.z += (st.starboardMotor / 100) * 0.45;

      const radius = 4.6;
      camera.position.set(
        radius * Math.sin(orbitTheta) * Math.cos(orbitPhi),
        radius * Math.sin(orbitPhi) + 0.6,
        radius * Math.cos(orbitTheta) * Math.cos(orbitPhi)
      );
      camera.lookAt(0, 0.2, 0);
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 190;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelAnimationFrame(animId);
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
      if (dom.parentNode === container) container.removeChild(dom);
    };
  }, []);

  return (
    <div className="card-3d relative flex flex-col overflow-hidden rounded-xl p-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">{title}</h3>
          <p className="text-[10px] text-slate-500">{hint}</p>
        </div>
        <span className="rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-700 ring-1 ring-sky-200">
          {heading.toFixed(0)}° • {speedMps.toFixed(2)} m/s
        </span>
      </div>
      <div ref={mountRef} className="mt-1 h-40 w-full cursor-grab active:cursor-grabbing" />
    </div>
  );
};
