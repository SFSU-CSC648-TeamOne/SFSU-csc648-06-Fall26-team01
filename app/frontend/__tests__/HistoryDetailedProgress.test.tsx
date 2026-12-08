import { render, screen } from "@testing-library/react";
import HistoryPage from "../app/history/page";
import { api } from "../lib/auth";

jest.mock("../lib/auth", () => ({
  api: jest.fn(),
  useRequireAuth: jest.fn(() => ({ user: { id: "user-1" }, loading: false })),
}));

jest.mock("../components/Navbar", () => {
  return function MockNavbar() {
    return <nav>Navbar</nav>;
  };
});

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

describe("History page Detailed progress button", () => {
  beforeEach(() => {
    mockApi.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 });
  });

  test("is a button-styled link to the progress page", async () => {
    render(<HistoryPage />);

    const link = await screen.findByRole("link", {
      name: /detailed progress/i,
    });

    expect(link).toHaveAttribute("href", "/progress");
    expect(link.className).toContain("btn");
  });
});
