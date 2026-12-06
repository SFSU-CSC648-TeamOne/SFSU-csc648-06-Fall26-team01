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

type SceneCalibration = {
  position: Vector3;
  rotation: Vector3;
  scale: number;
  cameraPosition: Vector3;
  cameraTarget: Vector3;
};

const DEFAULT_CALIBRATION: SceneCalibration = {
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: 1,
  cameraPosition: [3, 2, 4],
  cameraTarget: [0, 1, 0],
};

const EXERCISE_CALIBRATIONS: Record<
  string,
  Partial<SceneCalibration>
> = {
  "BoxSquat.glb": {
    position: [-6, -3.3, -3.8],
    rotation: [0, 0, 0],
    scale: 2,
    cameraPosition: [1, 0, 2],
    cameraTarget: [-6, -1.8, -3.8],
  },
    "Plank.glb": {
    position: [-4, -3.4, 2],
    rotation: [0, .5, 0],
    scale: 2,
    cameraPosition: [0, -2, 2],
    cameraTarget: [-4, -3, 2],
    },
    "Pullup.glb": {
    position: [0, -3.3, -6],
    rotation: [-0.1, 0, 0],
    scale: 2,
    cameraPosition: [4, -0.5, 0],
    cameraTarget: [0, -1.3, -6],
    },
    "Incline_pushup.glb": {
    position: [-6, -3.3, -3],
    rotation: [0, 3, 0],
    scale: 2,
    cameraPosition: [-1, -0.8, 1],
    cameraTarget: [-6, -2.3, -3],
    },
  "Scapular_retraction.glb": {
    position: [0, -3.3, -5],
    rotation: [-0.1, 0, 0],
    scale: 2,
    cameraPosition: [4, -0.5, 0],
    cameraTarget: [0, -1.3, -6],
    },
  "DBBenchpress.glb": {
    position: [-5, -3.6, -1.8],
    rotation: [-0.8, 0, 0],
    scale: 2,
    cameraPosition: [0, -0.5, 2],
    cameraTarget: [-5, -2, -1.8],
    },
  "BulgarianSplitSquat.glb": {
    position: [-5, -3.3, -2.3],
    rotation: [0.2, -0.2, 0],
    scale: 2,
    cameraPosition: [0, -0.5, 2],
    cameraTarget: [-5, -1.8, -1.8],
    },
  "DBLateralRaise.glb": {
    position: [0, -3.4, -4],
    rotation: [.15, 0, 0],
    scale: 2,
    cameraPosition: [0, -0.5, 2],
    cameraTarget: [0, -1.5, -6],
    },
};

function resolveCalibration(
  animationUrl?: string | null,
): SceneCalibration {
  const filename = animationUrl
    ? decodeURIComponent(
        animationUrl.split(/[?#]/)[0]
          .split("/").pop() ?? "",
      )
    : "";

  return {
    ...DEFAULT_CALIBRATION,
    ...EXERCISE_CALIBRATIONS[filename],
  };
}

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
  position: positionOverride,
  rotation: rotationOverride,
  scale: scaleOverride,
  cameraPosition: cameraPositionOverride,
  cameraTarget: cameraTargetOverride,
}: ExerciseSceneViewerProps) {
  const calibration = resolveCalibration(animationUrl);

  const position = positionOverride ?? calibration.position;
  const rotation = rotationOverride ?? calibration.rotation;
  const scale = scaleOverride ?? calibration.scale;

  const cameraPosition =
    cameraPositionOverride ?? calibration.cameraPosition;

  const cameraTarget =
    cameraTargetOverride ?? calibration.cameraTarget;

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
