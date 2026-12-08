import { render, screen, fireEvent } from "@testing-library/react";
import Navbar from "../components/Navbar";
import { usePathname } from "next/navigation";

jest.mock("../lib/auth", () => ({
  useAuth: () => ({ user: null, loading: false, logout: jest.fn() }),
}));

jest.mock("next/navigation", () => ({
  usePathname: jest.fn(),
}));

jest.mock("next/link", () => {
  return function MockLink({ children, href, className, onClick }: any) {
    return (
      <a href={href} className={className} onClick={onClick}>
        {children}
      </a>
    );
  };
});

function openMenu() {
  fireEvent.click(
    screen.getByRole("button", { name: /open navigation menu/i })
  );
}

describe("Navbar MORE dropdown", () => {
  beforeEach(() => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
  });

  test("MORE is collapsed by default and its links are not shown", () => {
    render(<Navbar />);
    openMenu();

    expect(screen.getByRole("button", { name: "MORE" })).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.queryByText("Program library")).not.toBeInTheDocument();
    expect(screen.queryByText("Exercises")).not.toBeInTheDocument();
  });

  test("clicking MORE shows its links and clicking again hides them", () => {
    render(<Navbar />);
    openMenu();

    const toggle = screen.getByRole("button", { name: "MORE" });

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Programs")).toBeInTheDocument();
    expect(screen.getByText("Program library")).toBeInTheDocument();
    expect(screen.getByText("Exercises")).toBeInTheDocument();
    expect(screen.getByText("Workouts")).toBeInTheDocument();
    expect(screen.getByText("Team")).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Program library")).not.toBeInTheDocument();
  });

  test("the main menu links stay visible while MORE is collapsed", () => {
    render(<Navbar />);
    openMenu();

    expect(screen.getByText("Profile")).toBeInTheDocument();
    expect(screen.getByText("Training history")).toBeInTheDocument();
  });

  test("MORE starts open when the current page is one of its links", () => {
    (usePathname as jest.Mock).mockReturnValue("/workouts");
    render(<Navbar />);
    openMenu();

    expect(screen.getByRole("button", { name: "MORE" })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    expect(screen.getByText("Workouts")).toBeInTheDocument();
  });
});
