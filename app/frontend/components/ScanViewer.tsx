"use client";

import { Canvas } from "@react-three/fiber";
import { Bounds, Center, OrbitControls, useGLTF } from "@react-three/drei";
import { Component, Suspense, useMemo, type ReactNode } from "react";
import { Box3, Vector3 } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import AnimatedDummy from "../app/about/AnimatedDummy";

type ScanProps = {
  url: string;
  animation?: { url: string; clip?: string };
};

function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  const model = useMemo(() => clone(scene), [scene]);
  return (
    <Center>
      <primitive object={model} />
    </Center>
  );
}

function Demonstration({ url, animation }: Required<ScanProps>) {
  const { scene } = useGLTF(url);
  const room = useMemo(() => clone(scene), [scene]);
  const feet = useMemo<[number, number, number]>(() => {
    const bounds = new Box3().setFromObject(room);
    if (bounds.isEmpty()) return [0, 0, 0];
    const center = bounds.getCenter(new Vector3());
    return [center.x, bounds.min.y, center.z];
  }, [room]);

  return (
    <Center>
      <primitive object={room} />
      <AnimatedDummy
        url={animation.url}
        animationName={animation.clip}
        position={feet}
        roomScale={1}
      />
    </Center>
  );
}

function Viewer({ url, animation, height }: ScanProps & { height: number }) {
  return (
    <Canvas
      camera={{ position: [2, 1.5, 3], fov: 45 }}
      style={{ height, background: "#0c0e12" }}
    >
      <ambientLight intensity={1.1} />
      <directionalLight position={[3, 5, 2]} intensity={1.4} />
      <Suspense fallback={null}>
        <Bounds fit clip observe margin={1.25}>
          {animation ? <Demonstration url={url} animation={animation} /> : <Model url={url} />}
        </Bounds>
      </Suspense>
      <OrbitControls enablePan={false} makeDefault />
    </Canvas>
  );
}

/** A missing or broken .glb file must not take the whole page down: show a message instead. */
class Boundary extends Component<{ children: ReactNode; height: number }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div
        style={{
          height: this.props.height,
          display: "grid",
          placeItems: "center",
          color: "#8e98a8",
          fontSize: 13,
          textAlign: "center",
          padding: 12,
        }}
      >
        Could not load this 3D scan file.
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function ScanViewer({ url, animation }: ScanProps) {
  const height = animation ? 420 : 240;
  return (
    <Boundary key={JSON.stringify([url, animation?.url, animation?.clip])} height={height}>
      <Viewer url={url} animation={animation} height={height} />
    </Boundary>
  );
}
