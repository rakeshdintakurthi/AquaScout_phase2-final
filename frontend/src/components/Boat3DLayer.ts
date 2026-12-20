import * as THREE from "three";
import * as maplibregl from "maplibre-gl";
import type { CustomLayerInterface, Map as MapLibreMap } from "maplibre-gl";

export interface Boat3DState {
  lng: number;
  lat: number;
  heading: number; // degrees clockwise from north (0=N, 90=E, 180=S, 270=W)
  speedMps: number;
  portMotor?: number;
  starboardMotor?: number;
  visible: boolean;
}

const WATER_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float dist = length(centered);
    if (dist > 1.0) discard;

    float w1 = sin(centered.x * 24.0 + uTime * 1.4) * cos(centered.y * 20.0 - uTime * 1.1);
    float w2 = sin((centered.x + centered.y) * 34.0 - uTime * 1.7) * 0.5;
    float ripple = (w1 + w2) * 0.5;

    vec3 deepWater = vec3(0.04, 0.28, 0.38);
    vec3 shallowTeal = vec3(0.08, 0.46, 0.52);
    vec3 skyReflect = vec3(0.58, 0.84, 0.96);

    vec3 col = mix(deepWater, shallowTeal, 0.45 + ripple * 0.2);
    float glint = pow(max(0.0, ripple), 3.0) * 0.35;
    col = mix(col, skyReflect, 0.18 + glint);

    float alpha = (1.0 - smoothstep(0.52, 1.0, dist)) * 0.55;
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Renders a 3D AquaScout USV + procedural GLSL freshwater surface directly inside
 * MapLibre GL's WebGL context using positive-determinant transforms (-Y = Bow/North, +Z = Up).
 */
export function createBoat3DLayer(
  stateRef: { current: Boat3DState },
  onWebGLStatus?: (ok: boolean) => void
): CustomLayerInterface {
  let map: MapLibreMap | null = null;
  let camera: THREE.Camera;
  let scene: THREE.Scene;
  let renderer: THREE.WebGLRenderer | null = null;
  let hullTiltGroup: THREE.Group;
  let waterMesh: THREE.Mesh;
  let waterMat: THREE.ShaderMaterial;
  let wakeRing: THREE.Mesh;
  let propL: THREE.Group;
  let propR: THREE.Group;
  let sternWake: THREE.Mesh;

  let smoothLng = stateRef.current.lng;
  let smoothLat = stateRef.current.lat;
  let smoothHeading = stateRef.current.heading;
  let prevHeading = stateRef.current.heading;
  let initialized = false;

  const buildPropeller = (mat: THREE.Material): THREE.Group => {
    const p = new THREE.Group();
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 10), mat);
    hub.rotation.x = Math.PI / 2;
    p.add(hub);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.04), mat);
      blade.rotation.z = (i * Math.PI * 2) / 3;
      p.add(blade);
    }
    return p;
  };

  const buildBoatModel = (): THREE.Group => {
    // Local coords: -Y = Bow (North), +Y = Stern (South), +Z = Up, +X = Starboard (East)
    const root = new THREE.Group();
    hullTiltGroup = new THREE.Group();
    root.add(hullTiltGroup);

    const hullWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.2,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    const aluminumMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.7,
      roughness: 0.3,
      side: THREE.DoubleSide,
    });
    const deckSlateMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.3,
      roughness: 0.5,
      side: THREE.DoubleSide,
    });
    const cyanTrimMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      metalness: 0.3,
      roughness: 0.25,
      side: THREE.DoubleSide,
    });
    const solarMat = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      metalness: 0.6,
      roughness: 0.2,
      side: THREE.DoubleSide,
    });
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    });

    // Procedural GLSL Lake Water Surface
    waterMat = new THREE.ShaderMaterial({
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 18, 1, 1), waterMat);
    waterMesh.position.set(0, 0, -0.05);
    root.add(waterMesh);

    // Shadow on water
    const shadowGeo = new THREE.CircleGeometry(2.2, 24);
    shadowGeo.scale(0.8, 1.5, 1);
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(0, 0, 0.03);
    root.add(shadow);

    // Twin Catamaran Pontoons
    const pontoonGeo = new THREE.BoxGeometry(0.68, 3.8, 0.55);
    const leftPontoon = new THREE.Mesh(pontoonGeo, hullWhiteMat);
    leftPontoon.position.set(-0.98, 0, 0.32);
    hullTiltGroup.add(leftPontoon);

    const rightPontoon = new THREE.Mesh(pontoonGeo, hullWhiteMat);
    rightPontoon.position.set(0.98, 0, 0.32);
    hullTiltGroup.add(rightPontoon);

    // Tapered Bow Cones pointing -Y (North)
    const bowGeo = new THREE.ConeGeometry(0.38, 1.15, 6);
    bowGeo.rotateX(Math.PI); // tip points -Y
    const leftBow = new THREE.Mesh(bowGeo, cyanTrimMat);
    leftBow.position.set(-0.98, -2.45, 0.32);
    hullTiltGroup.add(leftBow);

    const rightBow = new THREE.Mesh(bowGeo, cyanTrimMat);
    rightBow.position.set(0.98, -2.45, 0.32);
    hullTiltGroup.add(rightBow);

    // Aluminum Crossbeams
    const beamGeo = new THREE.BoxGeometry(2.2, 0.2, 0.18);
    const frontBeam = new THREE.Mesh(beamGeo, aluminumMat);
    frontBeam.position.set(0, -1.1, 0.62);
    hullTiltGroup.add(frontBeam);

    const rearBeam = new THREE.Mesh(beamGeo, aluminumMat);
    rearBeam.position.set(0, 1.1, 0.62);
    hullTiltGroup.add(rearBeam);

    // Research Deck
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.55, 0.2), deckSlateMat);
    deck.position.set(0, 0.05, 0.72);
    hullTiltGroup.add(deck);

    // Electronics Enclosure & Solar Bay
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.55, 0.48), hullWhiteMat);
    housing.position.set(0, 0.1, 1.04);
    hullTiltGroup.add(housing);

    const solarPanel = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.25, 0.06), solarMat);
    solarPanel.position.set(0, 0.1, 1.3);
    hullTiltGroup.add(solarPanel);

    // Forward Water-Quality Sonde (Bow side -Y)
    const sonde = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.95, 12), aluminumMat);
    sonde.rotation.x = Math.PI / 2;
    sonde.position.set(0, -0.9, 0.32);
    hullTiltGroup.add(sonde);

    // GPS RTK Dome Antenna
    const gps = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.18, 16), hullWhiteMat);
    gps.rotation.x = Math.PI / 2;
    gps.position.set(-0.34, 0.48, 1.42);
    hullTiltGroup.add(gps);

    // Telemetry Whip Mast
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.2, 8), aluminumMat);
    mast.rotation.x = Math.PI / 2;
    mast.position.set(0.38, 0.62, 1.84);
    hullTiltGroup.add(mast);

    // Port (Red) & Starboard (Green) Navigation Lights
    const portLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    portLight.position.set(-0.98, -1.5, 0.68);
    hullTiltGroup.add(portLight);

    const stbdLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    stbdLight.position.set(0.98, -1.5, 0.68);
    hullTiltGroup.add(stbdLight);

    // Twin Stern Thruster Pods & Propellers (+Y stern)
    const podGeo = new THREE.CylinderGeometry(0.15, 0.13, 0.5, 10);
    podGeo.rotateX(Math.PI / 2);
    const podL = new THREE.Mesh(podGeo, deckSlateMat);
    podL.position.set(-0.98, 1.88, 0.2);
    hullTiltGroup.add(podL);

    const podR = new THREE.Mesh(podGeo, deckSlateMat);
    podR.position.set(0.98, 1.88, 0.2);
    hullTiltGroup.add(podR);

    propL = buildPropeller(cyanTrimMat);
    propL.position.set(-0.98, 2.15, 0.2);
    hullTiltGroup.add(propL);

    propR = buildPropeller(cyanTrimMat);
    propR.position.set(0.98, 2.15, 0.2);
    hullTiltGroup.add(propR);

    // V-Wake Foam Behind Stern (+Y)
    const sternWakeGeo = new THREE.ConeGeometry(1.6, 3.2, 3);
    sternWakeGeo.rotateX(Math.PI);
    const sternWakeMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
    });
    sternWake = new THREE.Mesh(sternWakeGeo, sternWakeMat);
    sternWake.position.set(0, 3.6, 0.06);
    root.add(sternWake);

    // Subtle Wake Ring
    const wakeGeo = new THREE.RingGeometry(2.1, 2.5, 32);
    const wakeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    wakeRing = new THREE.Mesh(wakeGeo, wakeMat);
    wakeRing.position.set(0, 0, 0.07);
    root.add(wakeRing);

    return root;
  };

  return {
    id: "aquascout-3d-boat",
    type: "custom",
    renderingMode: "3d",

    onAdd(mapInstance, gl) {
      map = mapInstance;
      camera = new THREE.Camera();
      scene = new THREE.Scene();

      const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 1.9);
      scene.add(hemiLight);

      const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.9);
      sunLight.position.set(35, -45, 95);
      scene.add(sunLight);

      scene.add(buildBoatModel());

      try {
        renderer = new THREE.WebGLRenderer({
          canvas: mapInstance.getCanvas(),
          context: gl,
          antialias: true,
        });
        renderer.autoClear = false;
        onWebGLStatus?.(true);
      } catch (err) {
        console.warn("3D WebGL renderer unavailable, using 2D fallback:", err);
        onWebGLStatus?.(false);
      }
    },

    render(gl, options) {
      const st = stateRef.current;
      if (!st.visible || !renderer) return;

      if (!initialized) {
        smoothLng = st.lng;
        smoothLat = st.lat;
        smoothHeading = st.heading;
        prevHeading = st.heading;
        initialized = true;
      } else {
        smoothLng += (st.lng - smoothLng) * 0.35;
        smoothLat += (st.lat - smoothLat) * 0.35;
        const hdgDiff = ((st.heading - smoothHeading + 540) % 360) - 180;
        smoothHeading = (smoothHeading + hdgDiff * 0.35 + 360) % 360;
      }

      const turnDelta = ((smoothHeading - prevHeading + 540) % 360) - 180;
      prevHeading = smoothHeading;

      const matrix = options.defaultProjectionData.mainMatrix;
      const terrainElev = map?.queryTerrainElevation([smoothLng, smoothLat]) ?? 0;
      const merc = maplibregl.MercatorCoordinate.fromLngLat(
        [smoothLng, smoothLat],
        terrainElev + 1.6
      );

      const zoom = map?.getZoom() ?? 16;
      const zoomScale = Math.pow(2, Math.max(-1.0, 17.6 - zoom));
      const scale = merc.meterInMercatorCoordinateUnits() * 4.6 * zoomScale;

      const now = performance.now() * 0.0025;
      waterMat.uniforms.uTime.value = now;
      waterMesh.scale.set(4.5, 4.5, 1);

      const bob = Math.sin(now * 1.3) * 0.06 * zoomScale;
      if (hullTiltGroup) {
        hullTiltGroup.rotation.x = -Math.min(0.14, st.speedMps * 0.01);
        hullTiltGroup.rotation.y = Math.max(-0.18, Math.min(0.18, turnDelta * 0.08));
      }

      if (wakeRing) {
        const pulse = 1 + ((now * 0.45) % 0.55) * (st.speedMps > 0.1 ? 1.3 : 0.25);
        wakeRing.scale.set(pulse, pulse, 1);
        (wakeRing.material as THREE.MeshBasicMaterial).opacity =
          st.speedMps > 0.1 ? 0.5 : 0.2;
      }

      if (propL && propR) {
        const spin = st.speedMps > 0.05 ? 0.55 : 0.04;
        propL.rotation.z += spin;
        propR.rotation.z += spin;
      }

      if (sternWake) {
        const active = st.speedMps > 0.2;
        sternWake.visible = active;
        if (active) {
          sternWake.scale.set(
            1 + Math.sin(now * 2) * 0.08,
            Math.min(2.2, 0.7 + st.speedMps * 0.14),
            1
          );
        }
      }

      // Positive-determinant transform: +headingRad rotates -Y (North) clockwise toward +X (East)
      const headingRad = (smoothHeading * Math.PI) / 180;
      const m = new THREE.Matrix4().fromArray(matrix);
      const l = new THREE.Matrix4()
        .makeTranslation(merc.x, merc.y, merc.z + bob * merc.meterInMercatorCoordinateUnits())
        .scale(new THREE.Vector3(scale, scale, scale))
        .multiply(new THREE.Matrix4().makeRotationZ(headingRad));

      camera.projectionMatrix = m.multiply(l);
      camera.matrixWorldInverse.identity();

      renderer.resetState();
      gl.disable(gl.CULL_FACE);
      renderer.render(scene, camera);
      map?.triggerRepaint();
    },
  };
}
