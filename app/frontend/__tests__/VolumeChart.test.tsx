/// <reference types="jest" />
import { render, screen } from "@testing-library/react";
import VolumeChart from "../components/progress/VolumeChart";
import type { VolumePoint } from "../lib/volumeSeries";

function series(values: number[]): VolumePoint[] {
  return values.map((value, i) => {
    const iso = `2026-12-${String(i + 1).padStart(2, "0")}T15:12:00Z`;
    return {
      id: i + 1,
      performedAt: iso,
      label: new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      value,
    };
  });
}

const titles = (container: HTMLElement) =>
  [...container.querySelectorAll("circle > title")].map((t) => t.textContent ?? "");

const xLabels = (container: HTMLElement, points: VolumePoint[]) =>
  [...container.querySelectorAll("text")]
    .map((t) => t.textContent)
    .filter((text) => points.some((p) => p.label === text));

describe("VolumeChart", () => {
  test("renders one circle per point and a line for 2+ points", () => {
    const points = series([200, 400, 350]);
    const { container } = render(<VolumeChart points={points} />);

    expect(container.querySelectorAll("circle")).toHaveLength(3);
    expect(container.querySelectorAll("path")).toHaveLength(1);
  });

  test("a single point draws a centered circle and no line", () => {
    const { container } = render(<VolumeChart points={series([400])} />);

    const circles = container.querySelectorAll("circle");
    expect(circles).toHaveLength(1);
    expect(container.querySelector("path")).toBeNull();
    // viewBox is 600 wide with 52 left / 24 right padding: center = 52 + 524 / 2
    expect(circles[0].getAttribute("cx")).toBe("314");
  });

  test.each([
    ["all-zero", [0, 0, 0, 0]],
    ["single point", [400]],
    ["normal", [200, 400, 350, 900]],
  ])("no NaN anywhere in the output for %s data", (_name, values) => {
    const { container } = render(<VolumeChart points={series(values)} />);

    expect(container.innerHTML).not.toContain("NaN");
    expect(container.innerHTML).not.toContain("Infinity");
  });

  test("all-zero data still draws a flat line at 0 with visible dots on a 0-100 axis", () => {
    const { container } = render(<VolumeChart points={series([0, 0, 0])} />);

    const circles = [...container.querySelectorAll("circle")];
    expect(circles).toHaveLength(3);
    expect(container.querySelector("path")).not.toBeNull();

    const ys = new Set(circles.map((c) => c.getAttribute("cy")));
    expect(ys.size).toBe(1);
    circles.forEach((c) => expect(Number(c.getAttribute("r"))).toBeGreaterThan(0));

    const axis = [...container.querySelectorAll("text")].map((t) => t.textContent);
    expect(axis).toContain("0");
    expect(axis).toContain("100");
  });

  test("y axis starts at 0 and rounds the max up (400 -> 500)", () => {
    const { container } = render(<VolumeChart points={series([200, 400])} />);
    const axis = [...container.querySelectorAll("text")].map((t) => t.textContent);

    expect(axis).toEqual(expect.arrayContaining(["0", "125", "250", "375", "500", "kg·reps"]));
  });

  test("has role img with a descriptive aria-label", () => {
    const points = series([200, 400, 350]);
    render(<VolumeChart points={points} />);

    const chart = screen.getByRole("img");
    const label = chart.getAttribute("aria-label") ?? "";
    expect(label).toContain("Training volume per workout");
    expect(label).toContain("3 workouts");
    expect(label).toContain(points[0].label);
    expect(label).toContain(points[2].label);
    expect(label).toContain("350 kg·reps");
  });

  test("tooltips show the full date/time and the value in kg·reps", () => {
    const points = series([200, 400]);
    const { container } = render(<VolumeChart points={points} />);

    const full = new Date(points[1].performedAt).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });

    expect(titles(container)).toEqual([
      expect.stringContaining("200 kg·reps"),
      `${full}: 400 kg·reps`,
    ]);
  });

  test("labels every point when there are 5 or fewer", () => {
    const points = series([1, 2, 3, 4, 5]);
    const { container } = render(<VolumeChart points={points} />);

    expect(xLabels(container, points)).toEqual(points.map((p) => p.label));
  });

  test("labels only the first and last point when there are more than 5", () => {
    const points = series([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const { container } = render(<VolumeChart points={points} />);

    expect(xLabels(container, points)).toEqual([points[0].label, points[9].label]);
  });

  test("renders nothing for no points", () => {
    const { container } = render(<VolumeChart points={[]} />);
    expect(container.innerHTML).toBe("");
  });
});
