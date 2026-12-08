import { render, screen } from "@testing-library/react";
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

describe("Navbar logo", () => {
  beforeEach(() => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
  });

  test("shows the Ascenda logo mark next to the name in the bar and in the menu", () => {
    const { container } = render(<Navbar />);

    const marks = container.ownerDocument.querySelectorAll(
      'img[src="/brand/ascenda-mark.png"]'
    );

    // one in the top bar, one in the side menu header
    expect(marks.length).toBe(2);
    expect(screen.getAllByText(/ascenda/i).length).toBeGreaterThan(0);
  });
});
