
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  act,
} from "@testing-library/react";

import { Suspense } from "react";

import ExercisePage from "../app/exercises/[id]/page";
import { api } from "../lib/auth";

jest.mock("../lib/auth", () => ({
  api: jest.fn(),
}));

jest.mock("../components/Navbar", () => {
  return function MockNavbar() {
    return <nav>Navbar</nav>;
  };
});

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

const mockApi = api as jest.Mock;

type Model = {
  model_url?: string | null;
  animation_url?: string | null;
  video_url?: string | null;
};

type Scan = {
  position: number;
  label: string;
  model_url: string;
};

async function setup(options?: {
  id?: number;
  model?: Model;
  scans?: Scan[];
  failMedia?: boolean;
}) {
  const id = options?.id ?? 100009;

  mockApi.mockImplementation((path: string) => {
    if (path === `/exercises/${id}/model`) {
      if (options?.failMedia) {
        return Promise.reject(new Error("Media unavailable"));
      }

      return Promise.resolve(options?.model ?? {});
    }

    if (path === `/exercises/${id}/scans`) {
      if (options?.failMedia) {
        return Promise.reject(new Error("Scans unavailable"));
      }

      return Promise.resolve(options?.scans ?? []);
    }

    if (path === `/exercises/${id}`) {
      return Promise.resolve({
        id,
        name: id === 928 ? "Plank" : "Box Squat",
        description: "Exercise demonstration.",
        primary_muscles: ["Core"],
        equipment: [],
      });
    }

    return Promise.reject(
      new Error(`Unexpected API request: ${path}`),
    );
  });

    const params = Promise.resolve({
    id: String(id),
    });

    let result!: ReturnType<typeof render>;

    await act(async () => {
    result = render(
        <Suspense fallback={<div>Loading exercise...</div>}>
        <ExercisePage params={params} />
        </Suspense>,
    );
    });

    return result;
}

describe("Exercise Library Media", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  test("retrieves exercise media using its catalog ID", async () => {
    setup();

    expect(
      await screen.findByText("Box Squat"),
    ).toBeInTheDocument();

    expect(mockApi).toHaveBeenCalledWith(
      "/exercises/100009/model",
    );

    expect(mockApi).toHaveBeenCalledWith(
      "/exercises/100009/scans",
    );
  });

  test("switches between video and interactive 3D", async () => {
    const { container } = await setup({
      model: {
        model_url: "https://example.com/room.glb",
        animation_url: "https://example.com/movement.glb",
        video_url: "https://example.com/video.mp4",
      },
    });

    await waitFor(() => {
      expect(
        container.querySelector("video"),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Interactive 3D",
      }),
    );

    const viewer = await screen.findByTestId(
      "exercise-scene-viewer",
    );

    expect(viewer).toHaveAttribute(
      "data-environment",
      "https://example.com/room.glb",
    );

    expect(viewer).toHaveAttribute(
      "data-animation",
      "https://example.com/movement.glb",
    );

    expect(
      container.querySelector("video"),
    ).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", {
        name: /^Video$/,
      }),
    );

    expect(
      screen.queryByTestId("exercise-scene-viewer"),
    ).not.toBeInTheDocument();

    expect(
      container.querySelector("video"),
    ).toBeInTheDocument();
  });

  test("preserves mode selection when media is unavailable", async () => {
    setup();

    await waitFor(() => {
      expect(
        screen.getAllByText("File not loaded"),
      ).toHaveLength(3);
    });

    const interactiveButton = screen.getByRole(
      "button",
      { name: "Interactive 3D" },
    );

    expect(interactiveButton).toBeEnabled();

    fireEvent.click(interactiveButton);

    expect(interactiveButton).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    expect(
      screen.getAllByText("File not loaded"),
    ).toHaveLength(3);
  });

  test("places a bottom-only scan in the correct window", async () => {
    setup({
      id: 100004,
      scans: [
        {
          position: 2,
          label: "Bottom position",
          model_url: "https://example.com/bottom.spz",
        },
      ],
    });

    const viewer = await screen.findByTestId(
      "scan-viewer",
    );

    const topCard = screen
      .getByText("1 Top position")
      .parentElement?.parentElement;

    const bottomCard = screen
      .getByText("2 Bottom position")
      .parentElement?.parentElement;

    expect(topCard).toHaveTextContent(
      "File not loaded",
    );

    expect(bottomCard).toContainElement(viewer);
  });

  test("displays one static posture scan for Plank", async () => {
    setup({
      id: 928,
      scans: [
        {
          position: 1,
          label: "Static position",
          model_url: "https://example.com/Plank.spz",
        },
      ],
    });

    expect(
      await screen.findByText("Static position"),
    ).toBeInTheDocument();

    const viewer = await screen.findByTestId(
      "scan-viewer",
    );

    expect(viewer).toHaveAttribute(
      "data-url",
      "https://example.com/Plank.spz",
    );

    expect(
      screen.getAllByTestId("scan-viewer"),
    ).toHaveLength(1);

    expect(
      screen.queryByText("1 Top position"),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByText("2 Bottom position"),
    ).not.toBeInTheDocument();
  });

  test("handles video playback failure", async () => {
    const { container } = await setup({
      model: {
        video_url: "https://example.com/video.mp4",
      },
    });

    await waitFor(() => {
      expect(
        container.querySelector("video"),
      ).toBeInTheDocument();
    });

    fireEvent.error(
      container.querySelector("video")!,
    );

    expect(
      container.querySelector("video"),
    ).not.toBeInTheDocument();

    expect(
      screen.getAllByText("File not loaded"),
    ).toHaveLength(3);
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
    "rejects incomplete interactive GLB pair: %j",
    async (model) => {
      setup({ model });

      await waitFor(() => {
        expect(
          screen.getAllByText("File not loaded"),
        ).toHaveLength(3);
      });

      fireEvent.click(
        screen.getByRole("button", {
          name: "Interactive 3D",
        }),
      );

      expect(
        screen.queryByTestId("exercise-scene-viewer"),
      ).not.toBeInTheDocument();

      expect(
        screen.getAllByText("File not loaded"),
      ).toHaveLength(3);
    },
  );

  test("preserves exercise details when media requests fail", async () => {
    setup({ failMedia: true });

    expect(
      await screen.findByText("Box Squat"),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(
        screen.getAllByText("File not loaded"),
      ).toHaveLength(3);
    });

    expect(
      screen.getByRole("link", {
        name: "Add to workout",
      }),
    ).toBeInTheDocument();
  });
});
