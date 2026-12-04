
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  cleanup,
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
  return function MockDynamic(props: {
    url: string;
    animation?: { url: string; clip?: string };
  }) {
    return <div data-testid="scan-viewer" data-url={props.url} data-animation={props.animation?.url} />;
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
      week: 1,
      number: 1,
      exercises: [
        {
          key: "push-up",
          role: "core",
          sets: 2,
          reps: 2,
          exercise: {
            id: "push-up",
            name: "Push Up",
            muscle: "Chest",
            equipment: "None",
          },
        },
      ],
    },
  ]),
  CATALOG_IDS: { "push-up": 101 },
  DUMMY_MODELS: {},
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

function setup(options?: { failSave?: boolean; spatialDemo?: boolean }) {
  mockAuth.mockReturnValue({
    user: { id: 7 },
    loading: false,
  });

  mockRouter.mockReturnValue({
    push: mockPush,
  });

  const [templateDay] = require("../app/programs/programsData").buildSchedule();
  const plannedSets = [1, 2].map((setNumber) => ({
    id: 500 + setNumber,
    exercise_id: 101,
    set_number: setNumber,
    target_reps: 2,
    target_duration_seconds: null,
    target_weight_kg: null,
    load_basis: "bodyweight",
    is_optional: false,
  }));

  mockPrescription.mockReturnValue({
    days: [
      {
        ...templateDay,
        week: 2,
        day: 1,
        number: 8,
        prescription: {
          id: 42,
          program_instance_id: 17,
          program_slug: "strength-builder",
          program_week: 2,
          program_day: 1,
          status: "planned",
          sets: plannedSets,
        },
        exercises: [{ ...templateDay.exercises[0], plannedSets }],
      },
    ],
    programInstanceId: 17,
    loading: false,
    error: "",
    refresh: jest.fn(),
  });

  mockApi.mockImplementation((path: string) => {
    if (path === "/adaptations/planned-prescriptions") {
      return Promise.resolve([]);
    }

    if (path.startsWith("/exercises?q=")) {
      return Promise.resolve({
        items: [{ id: 55, name: "Push Up" }],
      });
    }

    if (path === "/exercises/55/model") {
      return Promise.resolve(options?.spatialDemo
        ? { model_url: "/gym.glb", animation_url: "/motion.glb?version=1", animation_name: "exercise" }
        : {});
    }

    if (path === "/exercises/55/scans") {
      return Promise.resolve(options?.spatialDemo ? [
        { position: 2, label: "Finish", model_url: "/finish.glb" },
        { position: 1, label: "Start", model_url: "/start.glb" },
      ] : []);
    }

    if (path === "/exercises/101") {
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
      exKey="push-up"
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

  test("renders one animated room above two independent static scans", async () => {
    setup({ spatialDemo: true });

    const windows = await screen.findAllByTestId("scan-viewer");
    expect(windows.map((window) => window.getAttribute("data-url"))).toEqual([
      "/gym.glb", "/start.glb", "/finish.glb",
    ]);
    expect(windows[0]).toHaveAttribute("data-animation", "/motion.glb?version=1");
    expect(windows[1]).not.toHaveAttribute("data-animation");
    expect(windows[2]).not.toHaveAttribute("data-animation");
  });

  test("displays exercise information", async () => {
    setup();

    expect(await screen.findByText("Push Up")).toBeInTheDocument();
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

    await screen.findByText("Push Up");

    await completeSet();

    expect(
      screen.getByText("Set 2 of 2"),
    ).toBeInTheDocument();
  });

  test("saves completed sets and navigates after finishing", async () => {
    setup();

    await screen.findByText("Push Up");

    await waitFor(() => {
      expect(mockApi).toHaveBeenCalledWith(
        expect.stringContaining("/exercises?q="),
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
            exercise_id: 101,
            prescription_set_id: 501,
            set_number: 1,
            reps: 2,
            status: "completed",
          }),
          expect.objectContaining({
            exercise_id: 101,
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

  test("displays an error when workout saving fails", async () => {
    setup({ failSave: true });

    await screen.findByText("Push Up");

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
      user: null,
      loading: false,
    });

    mockRouter.mockReturnValue({
      push: mockPush,
    });

    mockPrescription.mockReturnValue({
      days: [],
      loading: false,
      error: "Prescription loading failed",
      refresh: jest.fn(),
    });

    render(
      <ExerciseWorkout
        slug="strength-builder"
        exKey="push-up"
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
