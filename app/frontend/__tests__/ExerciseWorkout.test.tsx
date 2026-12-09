
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  cleanup,
  within,
} from "@testing-library/react";

import ExerciseWorkout from "../app/programs/[slug]/exercise/[key]/ExerciseWorkout";
import { api, useAuth } from "../lib/auth";
import { useRouter } from "next/navigation";
import { useProgramPrescription } from "../app/programs/useProgramPrescription";

jest.mock("../lib/auth", () => ({
  api: jest.fn(),
  useAuth: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));

jest.mock("next/link", () => {
  return function MockLink({ children, href }: any) {
    return <a href={href}>{children}</a>;
  };
});

jest.mock("next/dynamic", () => () => {
  return function MockDynamic(props: any) {
    if ("environmentUrl" in props) {
      return props.environmentUrl && props.animationUrl ? (
        <div
          data-testid="exercise-scene-viewer"
          data-environment={props.environmentUrl}
          data-animation={props.animationUrl}
        />
      ) : (
        <div>File not loaded</div>
      );
    }

    return props.url ? (
      <div
        data-testid="scan-viewer"
        data-url={props.url}
      />
    ) : (
      <div>File not loaded</div>
    );
  };
});

jest.mock("../components/Navbar", () => {
  return function MockNavbar() {
    return <nav>Navbar</nav>;
  };
});

jest.mock("../app/programs/useProgramPrescription", () => ({
  useProgramPrescription: jest.fn(),
}));

const mockProgram = { name: "Strength Builder", slug: "strength-builder" };

jest.mock("../app/programs/programsData", () => ({
  getProgram: jest.fn(() => mockProgram),
  buildSchedule: jest.fn(() => [
    {
      week: 2,
      day: 1,
      number: 8,
      exercises: [
        {
          key: "incline-push-up",
          role: "core",
          sets: 2,
          reps: 2,
          exercise: {
            id: "incline-push-up",
            name: "Incline Push-Up",
            muscle: "Chest",
            equipment: "Bench",
          },
        },
      ],
    },
  ]),
  CATALOG_IDS: {
    "incline-push-up": 100002,
    plank: 928,
  },
}));

jest.mock("../lib/programProgress", () => ({
  readProgress: jest.fn(() => ({ checked: {} })),
  writeProgress: jest.fn(),
  writeLast: jest.fn(),
}));

const mockApi = api as jest.Mock;
const mockAuth = useAuth as jest.Mock;
const mockRouter = useRouter as jest.Mock;
const mockPrescription = useProgramPrescription as jest.Mock;

const mockPush = jest.fn();

function setup(options?: {
  staticPosture?: boolean;
  failSave?: boolean;
  loadBasis?: "bodyweight" | "external" | "added" | "none";
  targetWeightKg?: number | null;
  model?: {
    model_url?: string | null;
    animation_url?: string | null;
    video_url?: string | null;
  };
  scans?: {
    position: number;
    label: string;
    model_url: string;
  }[];
}) {
  mockAuth.mockReturnValue({
    user: { id: 7 },
    loading: false,
  });

  mockRouter.mockReturnValue({
    push: mockPush,
  });

  const [baseDay] = require(
    "../app/programs/programsData"
  ).buildSchedule();

  const exerciseId = options?.staticPosture
    ? 928
    : 100002;

  const exerciseKey = options?.staticPosture
    ? "plank"
    : "incline-push-up";

  const templateDay = {
    ...baseDay,
    exercises: [
      {
        ...baseDay.exercises[0],
        key: exerciseKey,
        exercise: {
          ...baseDay.exercises[0].exercise,
          id: exerciseKey,
          name: options?.staticPosture
            ? "Plank"
            : "Incline Push-Up",
        },
      },
    ],
  };

  const plannedSets = [1, 2].map((setNumber) => ({
    id: 500 + setNumber,
    exercise_id: exerciseId,
    set_number: setNumber,
    target_reps: options?.staticPosture ? null : 2,
    target_duration_seconds: options?.staticPosture
      ? 30
      : null,
    target_weight_kg: options?.targetWeightKg ?? null,
    load_basis: options?.loadBasis ?? "bodyweight",
    is_optional: false,
  }));

  mockPrescription.mockReturnValue({
    days: [
      {
        ...templateDay,
        prescription: {
          id: 42,
          program_instance_id: 17,
          program_slug: "strength-builder",
          program_week: 2,
          program_day: 1,
          status: "planned",
          sets: plannedSets,
        },
        exercises: [
          {
            ...templateDay.exercises[0],
            plannedSets,
          },
        ],
      },
    ],
    programInstanceId: 17,
    loading: false,
    error: "",
    refresh: jest.fn(),
  });

  mockApi.mockImplementation((path: string) => {
    if (path === "/adaptations/planned-prescriptions") {
      return Promise.resolve([
        {
          program_instance_id: 17,
          program_slug: "strength-builder",
        },
      ]);
    }

    if (path === `/exercises/${exerciseId}/model`) {
      return Promise.resolve(options?.model ?? {});
    }

    if (path === `/exercises/${exerciseId}/scans`) {
      return Promise.resolve(options?.scans ?? []);
    }

    if (path === `/exercises/${exerciseId}`) {
      return Promise.resolve({});
    }

    if (path === "/workout-records") {
      if (options?.failSave) {
        return Promise.reject(new Error("Workout save failed"));
      }

      return Promise.resolve({});
    }

    return Promise.resolve({});
  });

  return render(
    <ExerciseWorkout
      slug="strength-builder"
      exKey={exerciseKey}
    />,
  );
}

async function completeSet() {
  fireEvent.click(
    screen.getByRole("button", { name: "Count one rep" }),
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Count one rep" }),
  );

  fireEvent.click(
    screen.getByRole("button", { name: "Finish sets" }),
  );
}

describe("Exercise Workout", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    jest.useRealTimers();
  });

  test.each([
    {
      model_url: "https://example.com/room.glb",
      animation_url: null,
    },
    {
      model_url: null,
      animation_url: "https://example.com/movement.glb",
    },
  ])(
    "rejects an incomplete interactive GLB pair: %j",
    async (model) => {
      setup({ model });

      const demonstration = await screen.findByRole(
        "region",
        { name: "Exercise demonstration" },
      );

      fireEvent.click(
        screen.getByRole("button", {
          name: "Interactive 3D",
        }),
      );

      expect(
        await within(demonstration).findByText(
          "File not loaded",
        ),
      ).toBeInTheDocument();

      expect(
        screen.queryByTestId("exercise-scene-viewer"),
      ).not.toBeInTheDocument();
    },
  );

  test("displays a placeholder when video playback fails", async () => {
    setup({
      model: {
        video_url: "https://example.com/video.mp4",
      },
    });

    const demonstration = await screen.findByRole(
      "region",
      { name: "Exercise demonstration" },
    );

    await waitFor(() => {
      expect(
        demonstration.querySelector("video"),
      ).toBeInTheDocument();
    });

    const video = demonstration.querySelector("video")!;

    fireEvent.error(video);

    expect(
      within(demonstration).getByText("File not loaded"),
    ).toBeInTheDocument();

    expect(
      demonstration.querySelector("video"),
    ).not.toBeInTheDocument();

    expect(
      screen.getByRole("button", {
        name: "Interactive 3D",
      }),
    ).toBeEnabled();
  });

  test("displays a single static posture scan for Plank", async () => {
    setup({
      staticPosture: true,
      scans: [
        {
          position: 1,
          label: "Static position",
          model_url: "https://example.com/Plank.spz",
        },
      ],
    });

    expect(
      await screen.findByText("Plank"),
    ).toBeInTheDocument();

    const viewer = await screen.findByTestId("scan-viewer");

    expect(viewer).toHaveAttribute(
      "data-url",
      "https://example.com/Plank.spz",
    );

    expect(
      screen.getAllByTestId("scan-viewer"),
    ).toHaveLength(1);

    expect(
      screen.getByText("Static position"),
    ).toBeInTheDocument();

    expect(
      screen.queryByText("1 Top position"),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText("2 Bottom position"),
    ).not.toBeInTheDocument();
  });

  test("retrieves media using the catalog exercise ID", async () => {
    setup();

    await screen.findByText("Incline Push-Up");

    expect(mockApi).toHaveBeenCalledWith(
      "/exercises/100002/model",
    );

    expect(mockApi).toHaveBeenCalledWith(
      "/exercises/100002/scans",
    );

    expect(mockApi).not.toHaveBeenCalledWith(
      expect.stringContaining("/exercises?q="),
    );
  });

  test("switches between video and interactive 3D", async () => {
    setup({
      model: {
        model_url: "https://example.com/room.glb",
        animation_url: "https://example.com/movement.glb",
        video_url: "https://example.com/video.mp4",
      },
    });

    await screen.findByText("Incline Push-Up");

    const videoButton = screen.getByRole("button", {
      name: "Video", // if there're unexpected errors, replace with /^Video$/
    });

    const interactiveButton = screen.getByRole("button", {
      name: "Interactive 3D",
    });

    expect(videoButton).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(interactiveButton);

    expect(
      await screen.findByTestId("exercise-scene-viewer"),
    ).toBeInTheDocument();

    expect(interactiveButton).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    fireEvent.click(videoButton);

    expect(
      screen.queryByTestId("exercise-scene-viewer"),
    ).not.toBeInTheDocument();
  });

  test("allows demonstration mode selection when media is missing", async () => {
    setup();

    await screen.findByText("Incline Push-Up");

    const interactiveButton = screen.getByRole("button", {
      name: "Interactive 3D",
    });

    expect(interactiveButton).toBeEnabled();

    fireEvent.click(interactiveButton);

    expect(interactiveButton).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(
      screen.getAllByText("File not loaded").length,
    ).toBeGreaterThan(0);

    expect(
      screen.getByRole("button", {
        name: "Count one rep",
      }),
    ).toBeEnabled();
  });

  test("keeps a bottom-only scan in the bottom position", async () => {
    setup({
      scans: [
        {
          position: 2,
          label: "Bottom position",
          model_url: "https://example.com/bottom.spz",
        },
      ],
    });

    const viewer = await screen.findByTestId("scan-viewer");

    const bottomCard = screen
      .getByText("2 Bottom position")
      .parentElement?.parentElement;

    const topCard = screen
      .getByText("1 Top position")
      .parentElement?.parentElement;

    expect(bottomCard).toContainElement(viewer);

    expect(viewer).toHaveAttribute(
      "data-url",
      "https://example.com/bottom.spz",
    );

    expect(topCard).toHaveTextContent(
      "File not loaded",
    );
  });

  test("displays exercise information", async () => {
    setup();

    expect(await screen.findByText("Incline Push-Up")).toBeInTheDocument();
    expect(screen.getByText(/2 prescribed sets/)).toBeInTheDocument();
    expect(screen.getByText(/Chest/)).toBeInTheDocument();
  });

  test("starts, pauses, resumes, and resets the timer", async () => {
    jest.useFakeTimers();

    setup();

    const start = await screen.findByRole("button", {
      name: "Start",
    });

    fireEvent.click(start);

    expect(
      screen.getByRole("button", { name: "Pause" }),
    ).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(1200);
    });

    expect(screen.getByRole("timer")).toHaveTextContent("00:01");

    fireEvent.click(
      screen.getByRole("button", { name: "Pause" }),
    );

    expect(
      screen.getByRole("button", { name: "Resume" }),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Resume" }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Reset" }),
    );

    expect(screen.getByRole("timer")).toHaveTextContent("00:00");
  });

  test("increments and decrements the rep counter", async () => {
    setup();

    const reps = await screen.findByRole("status");

    fireEvent.click(
      screen.getByRole("button", { name: "Count one rep" }),
    );

    expect(reps).toHaveTextContent("1 / 2 reps");

    fireEvent.click(
      screen.getByRole("button", { name: "Remove one rep" }),
    );

    expect(reps).toHaveTextContent("0 / 2 reps");
  });

  test("advances to the next set after completing the target reps", async () => {
    setup();

    await screen.findByText("Incline Push-Up");

    await completeSet();

    expect(
      screen.getByText("Set 2 of 2"),
    ).toBeInTheDocument();
  });

  test("saves completed sets and navigates after finishing", async () => {
    setup();

    await screen.findByText("Incline Push-Up");

    await waitFor(() => {
      expect(mockApi).toHaveBeenCalledWith(
        "/exercises/100002/model",
      );

      expect(mockApi).toHaveBeenCalledWith(
        "/exercises/100002/scans",
      );
    });

    // Complete the first set.
    await completeSet();

    // Complete the second set.
    await completeSet();

    fireEvent.click(
      screen.getByRole("button", { name: /Mark done/i }),
    );

    await waitFor(() => {
      expect(mockApi).toHaveBeenCalledWith(
        "/workout-records",
        expect.objectContaining({
          method: "POST",
          body: expect.any(String),
        }),
      );
    });

    const saveCall = mockApi.mock.calls.find(
      ([path]) => path === "/workout-records",
    );

    const submittedData = JSON.parse(saveCall[1].body);

    expect(submittedData).toEqual(
      expect.objectContaining({
        program_slug: "strength-builder",
        program_week: 2,
        program_day: 1,
        entries: expect.arrayContaining([
          expect.objectContaining({
            exercise_id: 100002,
            prescription_set_id: 501,
            set_number: 1,
            reps: 2,
            status: "completed",
          }),
          expect.objectContaining({
            exercise_id: 100002,
            prescription_set_id: 502,
            set_number: 2,
            reps: 2,
            status: "completed",
          }),
        ]),
      }),
    );

    expect(mockPush).toHaveBeenCalledWith(
      "/programs/strength-builder",
    );
  });

  test("displays weight input for an established external target", async () => {
    setup({
      loadBasis: "external",
      targetWeightKg: 20,
    });

    await screen.findByText("Incline Push-Up");

    expect(
      screen.getByLabelText("Actual weight used (kg)"),
    ).toBeInTheDocument();

    expect(
      screen.getByText("Target: 20 kg"),
    ).toBeInTheDocument();
  });

  test("displays weight input for a pending external target", async () => {
    setup({
      loadBasis: "external",
      targetWeightKg: null,
    });

    await screen.findByText("Incline Push-Up");

    expect(
      screen.getByLabelText("Actual weight used (kg)"),
    ).toBeInTheDocument();

    expect(
      screen.getByText(/No prescribed weight yet/i),
    ).toBeInTheDocument();
  });

  test.each(["bodyweight", "none"] as const)(
    "does not require weight input for %s loading",
    async (loadBasis) => {
      setup({
        loadBasis,
        targetWeightKg: null,
      });

      await screen.findByText("Incline Push-Up");

      expect(
        screen.queryByLabelText("Actual weight used (kg)"),
      ).not.toBeInTheDocument();
    },
  );

  test.each([null, 20])(
    "requires actual resistance for an external target of %s",
    async (targetWeightKg) => {
      setup({
        loadBasis: "external",
        targetWeightKg,
      });

      await screen.findByText("Incline Push-Up");

      await completeSet();

      expect(
        screen.getByRole("alert"),
      ).toHaveTextContent(
        "Enter the actual weight used, between 0 and 2000 kg.",
      );

      expect(
        screen.getByText("Set 1 of 2"),
      ).toBeInTheDocument();

      expect(mockApi).not.toHaveBeenCalledWith(
        "/workout-records",
        expect.anything(),
      );
    },
  );

test("submits actual resistance for pending external targets", async () => {
  setup({
    loadBasis: "external",
    targetWeightKg: null,
  });

  await screen.findByText("Incline Push-Up");

  // First set: 15 kg.
  fireEvent.change(
    screen.getByLabelText("Actual weight used (kg)"),
    {
      target: { value: "15" },
    },
  );

  await completeSet();

  expect(
    screen.getByText("Set 2 of 2"),
  ).toBeInTheDocument();

  // Second set: 12.5 kg.
  fireEvent.change(
    screen.getByLabelText("Actual weight used (kg)"),
    {
      target: { value: "12.5" },
    },
  );

  await completeSet();

  fireEvent.click(
    screen.getByRole("button", { name: /Mark done/i }),
  );

  await waitFor(() => {
    expect(mockApi).toHaveBeenCalledWith(
      "/workout-records",
      expect.objectContaining({
        method: "POST",
        body: expect.any(String),
      }),
    );
  });

  const saveCall = mockApi.mock.calls.find(
    ([path]) => path === "/workout-records",
  );

  const submittedData = JSON.parse(saveCall[1].body);

  expect(submittedData.entries).toEqual([
    expect.objectContaining({
      prescription_set_id: 501,
      set_number: 1,
      reps: 2,
      weight_kg: 15,
      load_basis: "external",
      status: "completed",
    }),
    expect.objectContaining({
      prescription_set_id: 502,
      set_number: 2,
      reps: 2,
      weight_kg: 12.5,
      load_basis: "external",
      status: "completed",
    }),
  ]);

  expect(mockPush).toHaveBeenCalledWith(
    "/programs/strength-builder",
  );
});

test("allows pending external sets to be skipped without weight", async () => {
  setup({
    loadBasis: "external",
    targetWeightKg: null,
  });

  await screen.findByText("Incline Push-Up");

  // Skip the first set without entering measurements.
  fireEvent.click(
    screen.getByRole("button", { name: "Skip set" }),
  );

  expect(
    screen.getByText("Set 2 of 2"),
  ).toBeInTheDocument();

  // Complete the second set.
  fireEvent.change(
    screen.getByLabelText("Actual weight used (kg)"),
    {
      target: { value: "10" },
    },
  );

  await completeSet();

  fireEvent.click(
    screen.getByRole("button", { name: /Mark done/i }),
  );

  await waitFor(() => {
    expect(mockApi).toHaveBeenCalledWith(
      "/workout-records",
      expect.objectContaining({
        method: "POST",
        body: expect.any(String),
      }),
    );
  });

  const saveCall = mockApi.mock.calls.find(
    ([path]) => path === "/workout-records",
  );

  const submittedData = JSON.parse(saveCall[1].body);

  expect(submittedData.entries).toEqual([
    expect.objectContaining({
      prescription_set_id: 501,
      set_number: 1,
      reps: null,
      weight_kg: null,
      load_basis: "external",
      status: "skipped",
    }),
    expect.objectContaining({
      prescription_set_id: 502,
      set_number: 2,
      reps: 2,
      weight_kg: 10,
      load_basis: "external",
      status: "completed",
    }),
  ]);
});

  test("displays an error when workout saving fails", async () => {
    setup({ failSave: true });

    await screen.findByText("Incline Push-Up");

    await completeSet();

    fireEvent.click(
      screen.getByRole("button", { name: "Count one rep" }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Count one rep" }),
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Mark done/i }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Workout save failed",
    );

    expect(mockPush).not.toHaveBeenCalled();
  });

  test("displays an error when prescription loading fails", async () => {
    mockAuth.mockReturnValue({
      user: { id: 7 },
      loading: false,
    });

    mockRouter.mockReturnValue({
      push: mockPush,
    });

    mockPrescription.mockReturnValue({
      days: [],
      programInstanceId: null,
      loading: false,
      error: "Prescription loading failed",
      refresh: jest.fn(),
    });

mockApi.mockImplementation((path: string) => {
  if (path === "/adaptations/planned-prescriptions") {
    return Promise.resolve([
      {
        program_instance_id: 17,
        program_slug: "strength-builder",
      },
    ]);
  }

  if (path.endsWith("/scans")) {
    return Promise.resolve([]);
  }

  return Promise.resolve({});
});

    render(
      <ExerciseWorkout
        slug="strength-builder"
        exKey="incline-push-up"
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Prescription loading failed",
    );

    expect(
      screen.getByRole("button", { name: "Try Again" }),
    ).toBeInTheDocument();
  });
});
