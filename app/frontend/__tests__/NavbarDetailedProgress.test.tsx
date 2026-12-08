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

describe("Navbar menu: Detailed progress", () => {
  beforeEach(() => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
  });

  test("the MORE section links to the detailed progress page", () => {
    render(<Navbar />);

    fireEvent.click(
      screen.getByRole("button", { name: /open navigation menu/i })
    );

    // If MORE is a dropdown, open it first.
    const more = screen.queryByRole("button", { name: "MORE" });
    if (more && more.getAttribute("aria-expanded") === "false") {
      fireEvent.click(more);
    }

    const link = screen.getByRole("link", { name: /detailed progress/i });
    expect(link).toHaveAttribute("href", "/progress");
  });
});
