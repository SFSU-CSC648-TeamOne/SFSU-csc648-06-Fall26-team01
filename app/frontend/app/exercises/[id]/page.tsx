
"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import Navbar from "../../../components/Navbar";
import { api } from "../../../lib/auth";
import s from "../../screens.module.css";

const ScanViewer = dynamic(
  () => import("../../../components/ScanViewer"),
  {
    ssr: false,
    loading: () => (
      <div className={s.scanBox}>
        Loading 3D scan...
      </div>
    ),
  },
);

const ExerciseSceneViewer = dynamic(
  () => import("../../../components/ExerciseSceneViewer"),
  {
    ssr: false,
    loading: () => (
      <div className={s.scanBox}>
        Loading 3D demonstration...
      </div>
    ),
  },
);

type Exercise = {
  id: number;
  name: string;
  description?: string | null;
  primary_muscles?: string[];
  equipment?: string[];
};

type Model = {
  model_url?: string | null;
  animation_url?: string | null;
  video_url?: string | null;
  animation_name?: string | null;
  credit?: string | null;
};

type Scan = {
  position: number;
  label: string;
  description?: string | null;
  model_url?: string | null;
};

type MediaMode = "video" | "interactive";

export default function ExercisePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const isStaticPosture = Number(id) === 928;

  const [ex, setEx] = useState<Exercise | null>(null);
  const [model, setModel] = useState<Model | null>(null);
  const [scans, setScans] = useState<Scan[]>([]);
  const [error, setError] = useState("");

  const [mediaMode, setMediaMode] =
    useState<MediaMode>("video");

  const [mediaLoading, setMediaLoading] =
    useState(true);

  const [videoFailed, setVideoFailed] =
    useState(false);

  useEffect(() => {
    let live = true;

    setEx(null);
    setModel(null);
    setScans([]);
    setError("");
    setVideoFailed(false);
    setMediaLoading(true);

    api<Exercise>(`/exercises/${id}`)
      .then((exercise) => {
        if (live) setEx(exercise);
      })
      .catch((e) => {
        if (live) {
          setError(
            e instanceof Error
              ? e.message
              : "Unable to load exercise.",
          );
        }
      });

    async function loadMedia() {
      try {
        const [media, postureScans] =
          await Promise.all([
            api<Model>(
              `/exercises/${id}/model`,
            ).catch(() => null),

            api<Scan[]>(
              `/exercises/${id}/scans`,
            ).catch(() => [] as Scan[]),
          ]);

        if (live) {
          setModel(media);
          setScans(postureScans);
        }
      } finally {
        if (live) setMediaLoading(false);
      }
    }

    void loadMedia();

    return () => {
      live = false;
    };
  }, [id]);

  return (
    <main className={s.page}>
      <Navbar />

      <div className={s.wrap}>
        <p className={s.kicker}>
          {ex?.primary_muscles?.join(" · ") ||
            "Exercise"}
        </p>

        <h1 className={s.h1}>
          Explore the <span>movement.</span>
        </h1>

        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}

        <div className={s.exGrid}>
          {/* Left: exercise demonstration and details */}
          <div>
            <div className={s.scan}>
              <div className={s.scanTop}>
                <span>EXERCISE DEMONSTRATION</span>

                <span>
                  {mediaMode === "interactive"
                    ? "DRAG TO ROTATE"
                    : "VIDEO"}
                </span>
              </div>

              <div
                className={s.mediaToggle}
                role="group"
                aria-label="Demonstration mode"
              >
                <button
                  type="button"
                  className={
                    mediaMode === "video"
                      ? s.mediaToggleActive
                      : s.mediaToggleButton
                  }
                  aria-pressed={mediaMode === "video"}
                  onClick={() => setMediaMode("video")}
                >
                  Video
                </button>

                <button
                  type="button"
                  className={
                    mediaMode === "interactive"
                      ? s.mediaToggleActive
                      : s.mediaToggleButton
                  }
                  aria-pressed={
                    mediaMode === "interactive"
                  }
                  onClick={() =>
                    setMediaMode("interactive")
                  }
                >
                  Interactive 3D
                </button>
              </div>

              {mediaLoading ? (
                <div className={s.scanBox}>
                  Loading demonstration...
                </div>
              ) : mediaMode === "video" ? (
                model?.video_url && !videoFailed ? (
                  <video
                    key={model.video_url}
                    className={s.video}
                    src={model.video_url}
                    controls
                    playsInline
                    loop
                    preload="metadata"
                    onError={() =>
                      setVideoFailed(true)
                    }
                  />
                ) : (
                  <div className={s.scanBox}>
                    File not loaded
                  </div>
                )
              ) : (
                <ExerciseSceneViewer
                  environmentUrl={model?.model_url}
                  animationUrl={model?.animation_url}
                  animationName={model?.animation_name}
                />
              )}

              {model?.credit && (
                <div className={s.scanCap}>
                  <small>{model.credit}</small>
                </div>
              )}
            </div>

            <h2
              style={{
                fontSize: 28,
                margin: "22px 0 8px",
                textTransform: "uppercase",
              }}
            >
              {ex?.name}
            </h2>

            <p
              className={s.lead}
              style={{ marginBottom: 18 }}
            >
              {ex?.description || "No description yet."}
            </p>

            <Link
              href="/programs"
              className={`${s.btn} ${s.btnGreen}`}
            >
              Add to workout
            </Link>
          </div>

          {/* Right: independent posture scans */}
          <div
            className={
              isStaticPosture
                ? `${s.scanGrid} ${s.scanGridStatic}`
                : s.scanGrid
            }
            style={{ alignContent: "start" }}
          >
            {(isStaticPosture ? [1] : [1, 2]).map((position) => {
              const sc = scans.find(
                (scan) => scan.position === position,
              );

              return (
                <div
                  className={s.scan}
                  key={position}
                >
                  <div className={s.scanTop}>
                    <span>NIANTIC 3D SCAN</span>
                    <span>DRAG TO ROTATE</span>
                  </div>

                  {mediaLoading ? (
                    <div className={s.scanBox}>
                      Loading scan...
                    </div>
                  ) : (
                    <ScanViewer url={sc?.model_url} />
                  )}

                  <div className={s.scanCap}>
                    <b>
                      {isStaticPosture
                        ? "Static position"
                        : `${position} ${
                            position === 1
                              ? "Top position"
                              : "Bottom position"
                          }`}
                    </b>
                    {sc?.description && (
                      <small>{sc.description}</small>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </main>
  );
}
