import { render, screen } from "@testing-library/react";
import ProfileForm from "../components/ProfileForm";
import { api } from "../lib/auth";
import { useRouter } from "next/navigation";

jest.mock("../lib/auth", () => ({
  api: jest.fn(),
  displayName: jest.fn(() => "Test User"),
}));

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));

jest.mock("next/link", () => {
  return function MockLink({ children, href, className }: any) {
    return (
      <a href={href} className={className}>
        {children}
      </a>
    );
  };
});

const mockApi = api as jest.Mock;

function setup(props: any = {}) {
  mockApi.mockImplementation((path: string) => {
    if (path === "/equipment") return Promise.resolve([]);
    return Promise.resolve({
      goals: [],
      experience_level: null,
      days_per_week: null,
      session_minutes: null,
      physical_constraints: null,
      equipment_ids: [],
    });
  });

  return render(
    <ProfileForm
      user={null}
      kicker="Profile"
      title="Your profile"
      lead="Update your fitness information."
      submitLabel="Save changes"
      {...props}
    />
  );
}

describe("Profile assessment link", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ replace: jest.fn() });
  });

  test("links to the assessment page when assessmentHref is given", async () => {
    setup({ assessmentHref: "/assessment" });

    const link = await screen.findByRole("link", {
      name: /establish your baseline/i,
    });

    expect(link).toHaveAttribute("href", "/assessment");
  });

  test("shows no assessment link when assessmentHref is not given", async () => {
    setup();

    await screen.findByRole("heading", { name: /Your goal/i });

    expect(
      screen.queryByRole("link", { name: /establish your baseline/i })
    ).not.toBeInTheDocument();
  });
});
