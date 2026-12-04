
// Program data for the BW and LDW programs.
// Each program has five workout days per week for four weeks.
// Days 6 and 7 of every week are rest days (28 calendar days, 20 workout days).

export type Role = "core" | "accessory";

export type Exercise = {
  id: string;
  name: string;
  muscle: string;
  equipment: string;
  baseMinutes: number;
  /** Name of the exercise in the database whose video/scans to show. */
  demo?: string;
  /** Video file in public/ to show when the database has no video. */
  video?: string;
};

export type DayTemplate = {
  title: string;
  focus: string;
  items: { exerciseId: string; role: Role }[];
};

// WGER exercise IDs
export const CATALOG_IDS: Record<string, number> = {
  // Recorded demo variants seeded in migration 07.
  "pull-up": 100001,
  "incline-push-up": 100002,
  "demo-bodyweight-squat": 100003,
  "banded-scapular-retraction": 100004,
  "dumbbell-bench-press": 100005,
  "bulgarian-split-squat": 100006,
  "dumbbell-lateral-raise": 100007,
  "banded-face-pull": 100008,
  "box-squat": 100009,

  // Bodyweight
  "push-up": 930,
  "bodyweight-squat": 431,
  "reverse-lunge": 286,
  "glute-bridge": 85,
  plank: 928,
  "pike-push-up": 141,
  "mountain-climbers": 283,
  "bird-dog": 571,
  "bench-dip": 434,
  burpee: 38,

  // Loaded / weights
  "barbell-bench-press": 927,
  "barbell-back-squat": 704,
  "romanian-deadlift": 157,
  "lat-pulldown": 229,
  "dumbbell-shoulder-press": 175,
  "dumbbell-row": 934,
  "dumbbell-lunge": 68,
  "dumbbell-curl": 906,
  "triceps-pushdown": 929,
  "cable-fly": 636,
};

/** Program exercise slug -> KinemIQ 3D dummy animation. */
export const DUMMY_MODELS: Record<string, { url: string; clip: string }> = {
  "push-up": { url: "/about/Push_up.glb", clip: "Push_up" },
  "bodyweight-squat": {
    url: "/about/Hercules_Squat.glb",
    clip: "Hercules_Squat",
  },
};

export type Program = {
  slug: "bw" | "ldw";
  recordedAssessmentAnchor?: string;
  name: string;
  fullName: string;
  tagline: string;
  description: string;
  equipment: string[];
  exercises: Exercise[];
  days: DayTemplate[];
  weekSchemes: { sets: number; reps: number; minutesFactor: number }[];
};

export const WEEKS = 4;
export const WORKOUT_DAYS_PER_WEEK = 5;
export const DAYS_PER_WEEK = 7;

const BW: Program = {
  slug: "bw",
  name: "BW",
  fullName: "Body-Weight Program",
  tagline: "No equipment. Train anywhere.",
  description:
    "Ten body-weight exercises combined into five training days a week for four weeks. Sets, reps and session length increase each week.",
  equipment: ["No equipment", "Exercise mat (optional)", "Bench or chair"],
  exercises: [
    {
      id: "push-up",
      name: "Push-Up",
      muscle: "Chest",
      equipment: "None",
      baseMinutes: 5,
      video: "/DemoVideos/Inclined%20Pushup.MOV",
    },
    {
      id: "bodyweight-squat",
      name: "Bodyweight Squat",
      muscle: "Legs",
      equipment: "None",
      baseMinutes: 5,
      demo: "Hercules Squat",
      video: "/about/demo_one.mp4",
    },
    {
      id: "reverse-lunge",
      name: "Reverse Lunge",
      muscle: "Legs",
      equipment: "None",
      baseMinutes: 5,
      demo: "Pistol Squat Jesus",
      video: "/about/demo_two.mp4",
    },
    {
      id: "glute-bridge",
      name: "Glute Bridge",
      muscle: "Glutes",
      equipment: "Mat",
      baseMinutes: 4,
    },
    {
      id: "plank",
      name: "Plank",
      muscle: "Core",
      equipment: "Mat",
      baseMinutes: 3,
      video: "/DemoVideos/Plank.mov",
    },
    {
      id: "pike-push-up",
      name: "Pike Push-Up",
      muscle: "Shoulders",
      equipment: "None",
      baseMinutes: 5,
    },
    {
      id: "mountain-climbers",
      name: "Mountain Climbers",
      muscle: "Core",
      equipment: "None",
      baseMinutes: 4,
    },
    {
      id: "bird-dog",
      name: "Bird Dog",
      muscle: "Back",
      equipment: "Mat",
      baseMinutes: 4,
    },
    {
      id: "bench-dip",
      name: "Bench Dip",
      muscle: "Triceps",
      equipment: "Bench",
      baseMinutes: 4,
    },
    {
      id: "burpee",
      name: "Burpee",
      muscle: "Full body",
      equipment: "None",
      baseMinutes: 5,
    },
  ],
  days: [
    {
      title: "Upper Body Push",
      focus: "Chest, shoulders, triceps",
      items: [
        { exerciseId: "push-up", role: "core" },
        { exerciseId: "pike-push-up", role: "core" },
        { exerciseId: "bench-dip", role: "core" },
        { exerciseId: "plank", role: "accessory" },
        { exerciseId: "mountain-climbers", role: "accessory" },
      ],
    },
    {
      title: "Lower Body",
      focus: "Legs and glutes",
      items: [
        { exerciseId: "bodyweight-squat", role: "core" },
        { exerciseId: "reverse-lunge", role: "core" },
        { exerciseId: "glute-bridge", role: "core" },
        { exerciseId: "burpee", role: "accessory" },
        { exerciseId: "plank", role: "accessory" },
      ],
    },
    {
      title: "Core and Back",
      focus: "Core stability and posture",
      items: [
        { exerciseId: "plank", role: "core" },
        { exerciseId: "bird-dog", role: "core" },
        { exerciseId: "glute-bridge", role: "core" },
        { exerciseId: "mountain-climbers", role: "accessory" },
        { exerciseId: "bodyweight-squat", role: "accessory" },
      ],
    },
    {
      title: "Full Body",
      focus: "Whole-body strength",
      items: [
        { exerciseId: "burpee", role: "core" },
        { exerciseId: "push-up", role: "core" },
        { exerciseId: "bodyweight-squat", role: "core" },
        { exerciseId: "reverse-lunge", role: "accessory" },
        { exerciseId: "bird-dog", role: "accessory" },
        { exerciseId: "bench-dip", role: "accessory" },
      ],
    },
    {
      title: "Conditioning",
      focus: "Endurance and core",
      items: [
        { exerciseId: "mountain-climbers", role: "core" },
        { exerciseId: "burpee", role: "core" },
        { exerciseId: "pike-push-up", role: "core" },
        { exerciseId: "bodyweight-squat", role: "accessory" },
        { exerciseId: "plank", role: "accessory" },
        { exerciseId: "glute-bridge", role: "accessory" },
      ],
    },
  ],
  weekSchemes: [
    { sets: 3, reps: 10, minutesFactor: 1.0 },
    { sets: 3, reps: 12, minutesFactor: 1.1 },
    { sets: 4, reps: 10, minutesFactor: 1.2 },
    { sets: 4, reps: 12, minutesFactor: 1.3 },
  ],
};

const LDW: Program = {
  slug: "ldw",
  name: "LDW",
  fullName: "Loaded / Weights Program",
  tagline: "Barbells, dumbbells and cables.",
  description:
    "Ten weighted exercises combined into five training days a week for four weeks. Load goes up as reps come down from week 2 to week 4.",
  equipment: ["Barbell", "Dumbbells", "Cable machine", "Bench"],
  exercises: [
    {
      id: "barbell-bench-press",
      name: "Barbell Bench Press",
      muscle: "Chest",
      equipment: "Barbell, bench",
      baseMinutes: 7,
      video: "/DemoVideos/DB%20Chestpress.MOV",
    },
    {
      id: "barbell-back-squat",
      name: "Barbell Back Squat",
      muscle: "Legs",
      equipment: "Barbell, rack",
      baseMinutes: 7,
      demo: "Hercules Squat",
      video: "/about/demo_one.mp4",
    },
    {
      id: "romanian-deadlift",
      name: "Romanian Deadlift",
      muscle: "Hamstrings",
      equipment: "Barbell",
      baseMinutes: 7,
    },
    {
      id: "lat-pulldown",
      name: "Lat Pulldown",
      muscle: "Back",
      equipment: "Cable machine",
      baseMinutes: 6,
      video: "/DemoVideos/Pullup.MOV",
    },
    {
      id: "dumbbell-shoulder-press",
      name: "Dumbbell Shoulder Press",
      muscle: "Shoulders",
      equipment: "Dumbbells",
      baseMinutes: 6,
      video: "/DemoVideos/DB%20shoulder%20raise.MOV",
    },
    {
      id: "dumbbell-row",
      name: "Dumbbell Row",
      muscle: "Back",
      equipment: "Dumbbell, bench",
      baseMinutes: 6,
    },
    {
      id: "dumbbell-lunge",
      name: "Dumbbell Lunge",
      muscle: "Legs",
      equipment: "Dumbbells",
      baseMinutes: 6,
      demo: "Pistol Squat Jesus",
      video: "/about/demo_two.mp4",
    },
    {
      id: "dumbbell-curl",
      name: "Dumbbell Biceps Curl",
      muscle: "Biceps",
      equipment: "Dumbbells",
      baseMinutes: 4,
    },
    {
      id: "triceps-pushdown",
      name: "Triceps Pushdown",
      muscle: "Triceps",
      equipment: "Cable machine",
      baseMinutes: 4,
    },
    {
      id: "cable-fly",
      name: "Cable Fly",
      muscle: "Chest",
      equipment: "Cable machine",
      baseMinutes: 5,
    },
  ],
  days: [
    {
      title: "Push",
      focus: "Chest, shoulders, triceps",
      items: [
        { exerciseId: "barbell-bench-press", role: "core" },
        { exerciseId: "dumbbell-shoulder-press", role: "core" },
        { exerciseId: "cable-fly", role: "accessory" },
        { exerciseId: "triceps-pushdown", role: "accessory" },
      ],
    },
    {
      title: "Pull",
      focus: "Back and biceps",
      items: [
        { exerciseId: "lat-pulldown", role: "core" },
        { exerciseId: "dumbbell-row", role: "core" },
        { exerciseId: "romanian-deadlift", role: "accessory" },
        { exerciseId: "dumbbell-curl", role: "accessory" },
      ],
    },
    {
      title: "Legs",
      focus: "Quads, hamstrings, glutes",
      items: [
        { exerciseId: "barbell-back-squat", role: "core" },
        { exerciseId: "romanian-deadlift", role: "core" },
        { exerciseId: "dumbbell-lunge", role: "core" },
        { exerciseId: "dumbbell-curl", role: "accessory" },
      ],
    },
    {
      title: "Upper Body",
      focus: "Chest, back, arms",
      items: [
        { exerciseId: "barbell-bench-press", role: "core" },
        { exerciseId: "lat-pulldown", role: "core" },
        { exerciseId: "dumbbell-shoulder-press", role: "accessory" },
        { exerciseId: "dumbbell-curl", role: "accessory" },
        { exerciseId: "triceps-pushdown", role: "accessory" },
      ],
    },
    {
      title: "Lower and Pull",
      focus: "Legs and back",
      items: [
        { exerciseId: "barbell-back-squat", role: "core" },
        { exerciseId: "dumbbell-lunge", role: "core" },
        { exerciseId: "dumbbell-row", role: "core" },
        { exerciseId: "romanian-deadlift", role: "accessory" },
        { exerciseId: "cable-fly", role: "accessory" },
      ],
    },
  ],
  weekSchemes: [
    { sets: 3, reps: 10, minutesFactor: 1.0 },
    { sets: 3, reps: 8, minutesFactor: 1.05 },
    { sets: 4, reps: 8, minutesFactor: 1.15 },
    { sets: 4, reps: 6, minutesFactor: 1.2 },
  ],
};

const RECORDED_BW: Program = {
  ...BW,
  recordedAssessmentAnchor: "pull-up",
  tagline: "Bodyweight training with a pull-up bar and bench.",
  description: "Four weeks of training with demonstrations for every programmed exercise.",
  equipment: ["Pull-up bar", "Bench or raised surface"],
  exercises: [
    { id: "pull-up", name: "Pull-Up", muscle: "Back", equipment: "Pull-up bar", baseMinutes: 5 },
    { id: "incline-push-up", name: "Incline Push-Up", muscle: "Chest", equipment: "Bench or raised surface", baseMinutes: 5 },
    { id: "demo-bodyweight-squat", name: "Squat", muscle: "Legs", equipment: "Bodyweight", baseMinutes: 5 },
  ],
  days: [
    { title: "Upper Body", focus: "Upper Body", items: [
      { exerciseId: "pull-up", role: "core" },
      { exerciseId: "incline-push-up", role: "core" },
    ] },
    { title: "Lower Body", focus: "Lower Body", items: [
      { exerciseId: "demo-bodyweight-squat", role: "core" },
    ] },
    { title: "Upper Body", focus: "Upper Body", items: [
      { exerciseId: "incline-push-up", role: "core" },
      { exerciseId: "pull-up", role: "core" },
    ] },
    { title: "Lower Body", focus: "Lower Body", items: [
      { exerciseId: "demo-bodyweight-squat", role: "core" },
    ] },
    { title: "Full Body", focus: "Full Body", items: [
      { exerciseId: "pull-up", role: "core" },
      { exerciseId: "incline-push-up", role: "core" },
      { exerciseId: "demo-bodyweight-squat", role: "core" },
    ] },
  ],
};

const RECORDED_LDW: Program = {
  ...LDW,
  recordedAssessmentAnchor: "dumbbell-bench-press",
  tagline: "Train with dumbbells, bands, and a squat box.",
  description: "Four weeks of training with demonstrations for every programmed exercise.",
  equipment: ["Dumbbells", "Resistance band", "Bench", "Squat box and weights"],
  exercises: [
    { id: "banded-scapular-retraction", name: "Banded Scapular Retraction", muscle: "Upper back", equipment: "Resistance band", baseMinutes: 4 },
    { id: "dumbbell-bench-press", name: "Dumbbell Bench Press", muscle: "Chest", equipment: "Dumbbells and bench", baseMinutes: 6 },
    { id: "bulgarian-split-squat", name: "Bulgarian Split Squat", muscle: "Legs", equipment: "Dumbbells and bench", baseMinutes: 6 },
    { id: "dumbbell-lateral-raise", name: "Dumbbell Lateral Raise", muscle: "Shoulders", equipment: "Dumbbells", baseMinutes: 4 },
    { id: "banded-face-pull", name: "Banded Face Pull", muscle: "Upper back", equipment: "Resistance band", baseMinutes: 4 },
    { id: "box-squat", name: "Box Squat", muscle: "Legs", equipment: "Weights and box", baseMinutes: 6 },
  ],
  days: [
    { title: "Upper Body Push", focus: "Upper Body Push", items: [
      { exerciseId: "dumbbell-bench-press", role: "core" },
      { exerciseId: "dumbbell-lateral-raise", role: "accessory" },
    ] },
    { title: "Lower Body", focus: "Lower Body", items: [
      { exerciseId: "bulgarian-split-squat", role: "core" },
    ] },
    { title: "Upper Back", focus: "Upper Back", items: [
      { exerciseId: "banded-scapular-retraction", role: "core" },
      { exerciseId: "banded-face-pull", role: "core" },
    ] },
    { title: "Lower Body", focus: "Lower Body", items: [
      { exerciseId: "box-squat", role: "core" },
    ] },
    { title: "Upper Body", focus: "Upper Body", items: [
      { exerciseId: "dumbbell-bench-press", role: "core" },
      { exerciseId: "banded-face-pull", role: "accessory" },
      { exerciseId: "dumbbell-lateral-raise", role: "accessory" },
    ] },
  ],
};

export const PROGRAMS: Program[] = [RECORDED_BW, RECORDED_LDW];

export function legacyProgram(slug: Program["slug"]): Program {
  return slug === "bw" ? BW : LDW;
}

export function getProgram(slug: string): Program | undefined {
  return PROGRAMS.find((p) => p.slug === slug);
}

// ---------- derived schedule ----------

export type ScheduledExercise = {
  key: string;
  exercise: Exercise;
  role: Role;
  sets: number;
  reps: number;
  minutes: number;
};

export type ScheduledDay = {
  week: number;
  day: number;
  number: number;
  rest: boolean;
  title: string;
  focus: string;
  exercises: ScheduledExercise[];
  coreMinutes: number;
  optionalMinutes: number;
  totalMinutes: number;
};

export function buildSchedule(program: Program): ScheduledDay[] {
  const byId = new Map(program.exercises.map((e) => [e.id, e]));
  const days: ScheduledDay[] = [];

  for (let week = 1; week <= WEEKS; week++) {
    const scheme = program.weekSchemes[week - 1];

    for (let day = 1; day <= DAYS_PER_WEEK; day++) {
      const number = (week - 1) * DAYS_PER_WEEK + day;

      if (day > WORKOUT_DAYS_PER_WEEK) {
        days.push({
          week,
          day,
          number,
          rest: true,
          title: "Rest day",
          focus: "Recover and stretch lightly",
          exercises: [],
          coreMinutes: 0,
          optionalMinutes: 0,
          totalMinutes: 0,
        });
        continue;
      }

      const tpl = program.days[day - 1];

      const exercises: ScheduledExercise[] = tpl.items.map(
        ({ exerciseId, role }) => {
          const exercise = byId.get(exerciseId);

          if (!exercise) {
            throw new Error(
              `Unknown exercise ${exerciseId} in ${program.slug}`,
            );
          }

          return {
            key: `w${week}-d${day}-${exerciseId}`,
            exercise,
            role,
            sets: scheme.sets,
            reps: scheme.reps,
            minutes: Math.round(
              exercise.baseMinutes * scheme.minutesFactor,
            ),
          };
        },
      );

      const core = exercises
        .filter((e) => e.role === "core")
        .reduce((s, e) => s + e.minutes, 0);

      const opt = exercises
        .filter((e) => e.role === "accessory")
        .reduce((s, e) => s + e.minutes, 0);

      days.push({
        week,
        day,
        number,
        rest: false,
        title: tpl.title,
        focus: tpl.focus,
        exercises,
        coreMinutes: core,
        optionalMinutes: opt,
        totalMinutes: core + opt,
      });
    }
  }

  return days;
}

export function minutesRange(days: ScheduledDay[]): [number, number] {
  const m = days.filter((d) => !d.rest).map((d) => d.totalMinutes);
  return [Math.min(...m), Math.max(...m)];
}
