
"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { SparkRenderer, SplatMesh } from "@sparkjsdev/spark";

type SPZViewerProps = {
  url?: string | null;
};

export default function SPZViewer({ url }: SPZViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const [status, setStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");

  useEffect(() => {
    const container = containerRef.current;

    if (!container || !url) {
      return;
    }

    let cancelled = false;

    let renderer: THREE.WebGLRenderer | undefined;
    let controls: OrbitControls | undefined;
    let spark: SparkRenderer | undefined;
    let splats: SplatMesh | undefined;
    let observer: ResizeObserver | undefined;

    setStatus("loading");

    async function initialize() {
      if (!container || !url) return;

      try {
        const scene = new THREE.Scene();
        scene.background = new THREE.Color("#151a21");

        const camera = new THREE.PerspectiveCamera(
          50,
          container.clientWidth /
            Math.max(container.clientHeight, 1),
          0.01,
          1000,
        );

        camera.position.set(0, 1.5, 3);

        renderer = new THREE.WebGLRenderer({
          antialias: false,
        });

        renderer.setPixelRatio(
          Math.min(window.devicePixelRatio, 1.5),
        );

        renderer.setSize(
          container.clientWidth,
          container.clientHeight,
        );

        container.appendChild(renderer.domElement);

        controls = new OrbitControls(
          camera,
          renderer.domElement,
        );

        controls.enableDamping = true;
        controls.enableRotate = true;
        controls.enableZoom = true;
        controls.enablePan = true;

        controls.target.set(0, 1, 0);
        controls.update();

        spark = new SparkRenderer({ renderer });
        scene.add(spark);

        const mesh = new SplatMesh({ url });
        splats = mesh;

        await mesh.initialized;

        if (cancelled) {
          mesh.dispose();
          return;
        }

        scene.add(mesh);

        observer = new ResizeObserver(() => {
          if (!renderer) return;

          const width = container.clientWidth;
          const height = Math.max(
            container.clientHeight,
            1,
          );

          camera.aspect = width / height;
          camera.updateProjectionMatrix();

          renderer.setSize(width, height);
        });

        observer.observe(container);

        renderer.setAnimationLoop(() => {
          controls?.update();
          renderer?.render(scene, camera);
        });

        setStatus("ready");
      } catch (error) {
        if (!cancelled) {
          console.error("SPZ loading failed:", error);
          setStatus("error");
        }
      }
    }

    void initialize();

    return () => {
      cancelled = true;

      observer?.disconnect();

      renderer?.setAnimationLoop(null);

      controls?.dispose();

      if (splats?.isInitialized) {
        splats.dispose();
      }

      spark?.dispose();
      renderer?.dispose();

      renderer?.domElement.remove();
    };
  }, [url]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "240px",
        overflow: "hidden",
        background: "#151a21",
      }}
    >
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          visibility:
            url && status === "ready"
              ? "visible"
              : "hidden",
        }}
      />

      {(!url || status !== "ready") && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#a0aec0",
          }}
        >
          {!url || status === "error"
            ? "File not loaded"
            : "Loading scan..."}
        </div>
      )}
    </div>
  );
}
