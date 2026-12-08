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

describe("Navbar menu: Progress", () => {
  beforeEach(() => {
    (usePathname as jest.Mock).mockReturnValue("/dashboard");
  });

  test("the main menu has a Progress link to the progress page", () => {
    render(<Navbar />);

    fireEvent.click(
      screen.getByRole("button", { name: /open navigation menu/i })
    );

    // Progress is a main menu item, so MORE does not need to be opened.
    const link = screen.getByRole("link", { name: /progress/i });
    expect(link).toHaveAttribute("href", "/progress");
  });
});
