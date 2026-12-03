
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, useAuth } from "../lib/auth";

type WorkoutRecord = {
  id: number;
  performed_at?: string;
};

type WorkoutResponse = {
  items: WorkoutRecord[];
};

const slides = [
  {
    number: "01 / DISCOVER",
    label: "EXERCISE CATALOG",
    title: "FIND YOUR NEXT MOVEMENT.",
    description:
      "Explore exercises by muscle group, equipment, and difficulty. Find movements that fit your training goals.",
    stat: "EXERCISE DISCOVERY",
    value: "100+",
    footer: "MOVEMENTS TO EXPLORE",
    href: "/search",
    link: "EXPLORE CATALOG",
  },
  {
    number: "02 / ADAPT",
    label: "ADAPTIVE WORKOUTS",
    title: "TRAIN AROUND YOUR SCHEDULE.",
    description:
      "Available time changes. Equipment changes. Your workout can adapt without losing sight of your training goals.",
    stat: "FLEXIBLE TRAINING",
    value: "Monday 45 Mins",
    footer: "SCHEDULE, YOUR WAY",
    href: "/workouts",
    link: "VIEW WORKOUTS",
  },
  {
    number: "03 / PERSONALIZE",
    label: "FITNESS ASSESSMENT",
    title: "START WHERE YOU ARE.",
    description:
      "Build a training starting point around your experience, goals, available equipment, and schedule.",
    stat: "BUILT AROUND YOU",
    value: "John",
    footer: "PERSONAL TRAINING PROFILE",
    href: "/assessment",
    link: "START ASSESSMENT",
  },
  {
    number: "04 / PROGRESS",
    label: "WORKOUT HISTORY",
    title: "MAKE YOUR PROGRESS VISIBLE.",
    description:
      "Keep track of completed sessions and review your training history as you work toward your goals.",
    stat: "TRACK YOUR TRAINING",
    value: "Today - 10 Push Ups",
    footer: "PROGRESS OVER TIME",
    href: "/history",
    link: "VIEW HISTORY",
  },
];

export default function HomeHeroPreview() {
  const { user, loading } = useAuth();

  const [activeSlide, setActiveSlide] = useState(0);
  const [workouts, setWorkouts] = useState<WorkoutRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Rotate the feature showcase for logged-out visitors.
  useEffect(() => {
    if (loading || user) return;

    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, 4500);

    return () => window.clearInterval(timer);
  }, [loading, user]);

  // Load actual workout history for logged-in users.
  useEffect(() => {
    if (loading || !user) return;

    let active = true;

    async function loadHistory() {
      setHistoryLoading(true);

      try {
        const result = await api<WorkoutResponse>(
          "/workout-records?limit=100"
        );

        if (active) {
          setWorkouts(result.items ?? []);
        }
      } catch {
        if (active) {
          setWorkouts([]);
        }
      } finally {
        if (active) {
          setHistoryLoading(false);
        }
      }
    }

    void loadHistory();

    return () => {
      active = false;
    };
  }, [loading, user?.id]);

  const latestWorkout = workouts.reduce<string | null>(
    (latest, workout) => {
      if (!workout.performed_at) return latest;

      if (!latest || workout.performed_at > latest) {
        return workout.performed_at;
      }

      return latest;
    },
    null
  );

  const formattedDate = latestWorkout
    ? new Date(latestWorkout).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "NO SESSIONS YET";

  if (loading) {
    return (
      <div className="hero-showcase">
        <div className="showcase-window">
          <div className="showcase-top">
            <span>ASCENDA / PERSONAL TRAINING</span>
            <span className="showcase-ready">● LOADING</span>
          </div>
          <div className="showcase-content">
            <span className="showcase-label">ASCENDA</span>
            <h2>YOUR TRAINING STARTS HERE.</h2>
          </div>
        </div>
      </div>
    );
  }

  // Personalized dashboard preview for logged-in users.
  if (user) {
    return (
      <div className="hero-showcase">
        <div className="showcase-window">
          <div className="showcase-top">
            <span>ASCENDA / YOUR DASHBOARD</span>
            <span className="showcase-ready">● PERSONAL</span>
          </div>

          <div className="showcase-content">
            <span className="showcase-label">
              WELCOME BACK{user.display_name
                ? `, ${user.display_name.split(" ")[0].toUpperCase()}`
                : ""}
            </span>

            <h2>YOUR TRAINING.</h2>
            <p className="showcase-description">
              Every session counts. Keep building your progress.
            </p>

            <div className="showcase-stats">
              <div>
                <span>COMPLETED WORKOUTS</span>
                <strong>
                  {historyLoading ? "—" : workouts.length}
                </strong>
              </div>

              <div>
                <span>LATEST SESSION</span>
                <strong className="showcase-date">
                  {historyLoading ? "LOADING" : formattedDate}
                </strong>
              </div>
            </div>

            <div className="showcase-progress">
              <div />
            </div>

            <div className="showcase-footer">
              <span>YOUR FITNESS JOURNEY</span>
              <span>KEEP ASCENDING ↗</span>
            </div>
          </div>
        </div>

        <div className="showcase-floating">
          <span>TRAINING STATUS</span>
          <strong>{historyLoading ? "..." : "ACTIVE"}</strong>
          <small>ONE SESSION AT A TIME</small>
        </div>
      </div>
    );
  }

  const slide = slides[activeSlide];

  return (
    <div className="hero-showcase">
      <div className="showcase-window" key={slide.number}>
        <div className="showcase-top">
          <span>ASCENDA / PLATFORM FEATURES</span>
          <span className="showcase-ready">● EXPLORE</span>
        </div>

        <div className="showcase-content">
          <span className="showcase-label">{slide.number}</span>

          <h2>{slide.title}</h2>

          <p className="showcase-description">
            {slide.description}
          </p>

          <div className="showcase-stats">
            <div>
              <span>{slide.stat}</span>
              <strong>{slide.value}</strong>
            </div>

            <div>
              <span>ASCENDA PLATFORM</span>
              <strong className="showcase-date">
                {slide.footer}
              </strong>
            </div>
          </div>

          <div className="showcase-progress">
            <div
              style={{
                width: `${((activeSlide + 1) / slides.length) * 100}%`,
              }}
            />
          </div>

          <div className="showcase-footer">
            <span>{slide.label}</span>
            <Link href={slide.href}>
              {slide.link} ↗
            </Link>
          </div>
        </div>
      </div>

      <div className="showcase-floating">
        <span>DISCOVER ASCENDA</span>
        <strong>0{activeSlide + 1} / 04</strong>
        <small>BUILT AROUND YOUR TRAINING</small>
      </div>

      <div className="showcase-dots" aria-label="Feature slides">
        {slides.map((item, index) => (
          <button
            key={item.number}
            type="button"
            aria-label={`Show ${item.label}`}
            aria-pressed={activeSlide === index}
            className={activeSlide === index ? "active" : ""}
            onClick={() => setActiveSlide(index)}
          />
        ))}
      </div>
    </div>
  );
}
