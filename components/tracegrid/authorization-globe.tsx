"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

const VIOLET = 0x8b5cf6;
const MAGENTA = 0xc084fc;
const CYAN = 0x67e8f9;
const AMBER = 0xfbbf24;

function seededRandom(seed: number) {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function pointOnSphere(index: number, count: number, radius: number) {
  const y = 1 - (index / (count - 1)) * 2;
  const ringRadius = Math.sqrt(1 - y * y);
  const theta = Math.PI * (3 - Math.sqrt(5)) * index;
  return new THREE.Vector3(
    Math.cos(theta) * ringRadius * radius,
    y * radius,
    Math.sin(theta) * ringRadius * radius
  );
}

export default function IntelligenceGlobe() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 0, 8.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.setClearColor(0x050507, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute("aria-hidden", "true");
    renderer.domElement.className = "h-full w-full";
    host.appendChild(renderer.domElement);

    const random = seededRandom(72431);
    const globe = new THREE.Group();
    scene.add(globe);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 48, 48),
      new THREE.MeshBasicMaterial({ color: 0x07070b, transparent: true, opacity: 0.72 })
    );
    globe.add(core);

    const wireframe = new THREE.LineSegments(
      new THREE.WireframeGeometry(new THREE.IcosahedronGeometry(2.18, 3)),
      new THREE.LineBasicMaterial({
        color: VIOLET,
        transparent: true,
        opacity: 0.13,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    globe.add(wireframe);

    const haloMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        glowColor: { value: new THREE.Color(VIOLET) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPosition;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 glowColor;
        varying vec3 vNormal;
        varying vec3 vWorldPosition;
        void main() {
          vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
          float rim = pow(1.0 - max(dot(vNormal, viewDirection), 0.0), 2.4);
          gl_FragColor = vec4(glowColor, rim * 0.5);
        }
      `,
    });
    const halo = new THREE.Mesh(new THREE.SphereGeometry(2.24, 48, 48), haloMaterial);
    globe.add(halo);

    const nodeCount = 190;
    const nodePositions = new Float32Array(nodeCount * 3);
    const nodeColors = new Float32Array(nodeCount * 3);
    const nodeVectors: THREE.Vector3[] = [];
    const violet = new THREE.Color(VIOLET);
    const magenta = new THREE.Color(MAGENTA);
    const cyan = new THREE.Color(CYAN);
    const amber = new THREE.Color(AMBER);

    for (let index = 0; index < nodeCount; index += 1) {
      const point = pointOnSphere(index, nodeCount, 2.2 + random() * 0.04);
      nodeVectors.push(point);
      nodePositions.set([point.x, point.y, point.z], index * 3);
      const selector = random();
      const color = selector > 0.94 ? amber : selector > 0.78 ? cyan : selector > 0.38 ? magenta : violet;
      nodeColors.set([color.r, color.g, color.b], index * 3);
    }

    const nodeGeometry = new THREE.BufferGeometry();
    nodeGeometry.setAttribute("position", new THREE.BufferAttribute(nodePositions, 3));
    nodeGeometry.setAttribute("color", new THREE.BufferAttribute(nodeColors, 3));

    const nodeGlow = new THREE.Points(
      nodeGeometry,
      new THREE.PointsMaterial({
        size: 0.085,
        transparent: true,
        opacity: 0.2,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    const nodes = new THREE.Points(
      nodeGeometry,
      new THREE.PointsMaterial({
        size: 0.03,
        transparent: true,
        opacity: 0.95,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      })
    );
    globe.add(nodeGlow, nodes);

    const connectionPositions: number[] = [];
    for (let index = 0; index < nodeVectors.length; index += 1) {
      const distances = nodeVectors
        .map((point, otherIndex) => ({ otherIndex, distance: nodeVectors[index].distanceTo(point) }))
        .filter(({ otherIndex }) => otherIndex > index)
        .sort((a, b) => a.distance - b.distance)
        .slice(0, index % 4 === 0 ? 3 : 2);

      for (const { otherIndex, distance } of distances) {
        if (distance > 0.72) continue;
        const start = nodeVectors[index];
        const end = nodeVectors[otherIndex];
        connectionPositions.push(start.x, start.y, start.z, end.x, end.y, end.z);
      }
    }

    const connectionGeometry = new THREE.BufferGeometry();
    connectionGeometry.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(connectionPositions, 3)
    );
    globe.add(
      new THREE.LineSegments(
        connectionGeometry,
        new THREE.LineBasicMaterial({
          color: MAGENTA,
          transparent: true,
          opacity: 0.25,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      )
    );

    const pointer = new THREE.Vector2();
    const targetPointer = new THREE.Vector2();
    const onPointerMove = (event: PointerEvent) => {
      targetPointer.set(
        (event.clientX / window.innerWidth - 0.5) * 2,
        (event.clientY / window.innerHeight - 0.5) * 2
      );
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let animationFrame = 0;
    let previousTime = performance.now();
    let elapsed = 0;
    let visible = !document.hidden;

    const frameScene = () => {
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      const desktop = width >= 900;
      globe.position.set(0, 0, 0);
      globe.scale.setScalar(
        desktop
          ? Math.min(1.28, Math.max(1.08, width / 1200))
          : Math.min(0.96, width / 420)
      );
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };

    const resizeObserver = new ResizeObserver(frameScene);
    resizeObserver.observe(host);
    frameScene();

    const render = (time: number) => {
      const delta = Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      elapsed += delta;
      pointer.lerp(targetPointer, 0.025);

      if (!reducedMotion) {
        globe.rotation.y += delta * 0.105;
        globe.rotation.x = Math.sin(elapsed * 0.16) * 0.08 + pointer.y * 0.05;
        globe.rotation.z = pointer.x * -0.04;
      }

      renderer.render(scene, camera);
      if (!reducedMotion && visible) animationFrame = window.requestAnimationFrame(render);
    };

    const onVisibilityChange = () => {
      visible = !document.hidden;
      if (visible && !reducedMotion) {
        previousTime = performance.now();
        window.cancelAnimationFrame(animationFrame);
        animationFrame = window.requestAnimationFrame(render);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    render(previousTime);

    return () => {
      window.cancelAnimationFrame(animationFrame);
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
        else mesh.material?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className="pointer-events-none absolute inset-0 h-full w-full overflow-hidden"
      aria-hidden="true"
    />
  );
}
