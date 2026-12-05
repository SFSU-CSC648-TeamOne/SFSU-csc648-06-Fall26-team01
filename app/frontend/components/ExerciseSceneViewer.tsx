/* Note: if the KinemIQ model needs to be adjusted...
 * parameters can be found in the ExerciseSceneViewer 
 * function around line 150.
 */
"use client";

import { Canvas } from "@react-three/fiber";
import {
  OrbitControls,
  useGLTF,
  useAnimations,
  Html,
} from "@react-three/drei";
import {
  Component,
  Suspense,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { Group, LoopRepeat } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";

type Vector3 = [number, number, number];

type ExerciseSceneViewerProps = {
  environmentUrl?: string | null;
  animationUrl?: string | null;
  animationName?: string | null;

  position?: Vector3;
  rotation?: Vector3;
  scale?: number;

  cameraPosition?: Vector3;
  cameraTarget?: Vector3;
};

function Environment({ url }: { url: string }) {
  const { scene } = useGLTF(url);

  const model = useMemo(
    () => scene.clone(true),
    [scene],
  );

  return <primitive object={model} />;
}

function AnimatedMovement({
  url,
  animationName,
  position,
  rotation,
  scale,
}: {
  url: string;
  animationName?: string | null;
  position: Vector3;
  rotation: Vector3;
  scale: number;
}) {
  const root = useRef<Group>(null);

  const { scene, animations } = useGLTF(url);

  const model = useMemo(
    () => clone(scene),
    [scene],
  );

  const { actions, names } = useAnimations(
    animations,
    root,
  );

  const clip = animationName || names[0];

  if (!clip || !names.includes(clip)) {
    throw new Error("Exercise animation clip not found.");
  }

  useEffect(() => {
    const action = actions[clip];

    if (!action) return;

    action.reset();
    action.setLoop(LoopRepeat, Infinity);
    action.play();

    return () => {
      action.stop();
    };
  }, [actions, clip]);

  return (
    <group
      position={position}
      rotation={rotation}
      scale={scale}
    >
      <group ref={root}>
        <primitive object={model} />
      </group>
    </group>
  );
}

function MissingFile() {
  return (
    <div
      style={{
        width: "100%",
        aspectRatio: "16 / 9",
        display: "grid",
        placeItems: "center",
        background: "#151a21",
        color: "#8e98a8",
        fontSize: 13,
      }}
    >
      File not loaded
    </div>
  );
}

class SceneBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed
      ? <MissingFile />
      : this.props.children;
  }
}

export default function ExerciseSceneViewer({
  environmentUrl,
  animationUrl,
  animationName,
  position = [0, 0, 0], // Movement placement
  rotation = [0, 0, 0], // Orientation
  scale = 1,            // Size
  cameraPosition = [3, 2, 4], // Initial viewing position
  cameraTarget = [0, 1, 0], // Camera rotation center
}: ExerciseSceneViewerProps) {
  if (!environmentUrl || !animationUrl) {
    return <MissingFile />;
  }

  return (
    <SceneBoundary
      key={`${environmentUrl}:${animationUrl}:${animationName}`}
    >
      <div
        style={{
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#151a21",
        }}
      >
        <Canvas
          camera={{
            position: cameraPosition,
            fov: 45,
            near: 0.01,
            far: 1000,
          }}
          dpr={[1, 1.5]}
        >
          <color
            attach="background"
            args={["#151a21"]}
          />

          <ambientLight intensity={1.1} />

          <directionalLight
            position={[3, 5, 2]}
            intensity={1.4}
          />

          <Suspense
            fallback={
              <Html center>
                <span style={{ color: "#ffffff" }}>
                  Loading 3D demonstration...
                </span>
              </Html>
            }
          >
            <Environment url={environmentUrl} />

            <AnimatedMovement
              url={animationUrl}
              animationName={animationName}
              position={position}
              rotation={rotation}
              scale={scale}
            />
          </Suspense>

          <OrbitControls
            target={cameraTarget}
            enableRotate
            enableZoom
            enablePan
            enableDamping
            makeDefault
          />
        </Canvas>
      </div>
    </SceneBoundary>
  );
}
