import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import ProgramPropagation, {
  type ApprovedChange,
} from "../components/ProgramPropagation";
import {
  applyProgramAdaptations,
  previewProgramAdaptations,
} from "../lib/adaptiveEngine";

jest.mock("../lib/adaptiveEngine", () => ({
  previewProgramAdaptations: jest.fn(),
  applyProgramAdaptations: jest.fn(),
}));

const mockPreview = previewProgramAdaptations as jest.Mock;
const mockApply = applyProgramAdaptations as jest.Mock;

// Defined once: the component reloads its preview when this array changes.
const CHANGES: ApprovedChange[] = [
  {
    prescription_set_id: 397,
    adjustment_type: "reps",
    previous_value: 6,
    approved_value: 7,
  },
];

function candidate(setId: number, week: number, day: number) {
  return {
    prescription_id: 200 + week,
    prescription_set_id: setId,
    program_week: week,
    program_day: day,
    exercise_id: 930,
    set_number: 1,
    adjustment_type: "reps",
    phase_type: "training",
    current_value: 6,
    proposed_value: 7,
    requires_program_phase_review: true,
    status: "review_required",
  };
}

function preview(overrides: Record<string, any> = {}) {
  return {
    user_id: 1,
    program_instance_id: 12,
    source_approval_id: 55,
    program_slug: "bw",
    source_baseline_id: 3,
    source_prescription_id: 171,
    source_prescription_set_id: 397,
    adjustment_type: "reps",
    original_value: 6,
    approved_value: 7,
    delta: 1,
    status: "review_required",
    candidates: [candidate(410, 1, 2), candidate(420, 2, 1)],
    excluded: [
      { prescription_id: 301, program_week: 3, program_day: 1, reason: "deload_protected" },
    ],
    database_modified: false,
    ...overrides,
  };
}

function setup() {
  return render(
    <ProgramPropagation
      programInstanceId={12}
      sourcePrescriptionId={171}
      changes={CHANGES}
      exerciseNames={{ 930: "Push-Up" }}
    />
  );
}

describe("ProgramPropagation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(window, "confirm").mockReturnValue(true);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("previews the approved change and lists the later sets", async () => {
    mockPreview.mockResolvedValue(preview());

    setup();

    expect(await screen.findByText(/Week 1 · Day 2 · Set 1/)).toBeInTheDocument();
    expect(screen.getByText(/Week 2 · Day 1 · Set 1/)).toBeInTheDocument();
    expect(screen.getByText(/Push-Up: 6 → 7 reps/)).toBeInTheDocument();
    expect(screen.getByText(/1 deload week/)).toBeInTheDocument();

    expect(mockPreview).toHaveBeenCalledWith(12, {
      prescription_id: 171,
      prescription_set_id: 397,
      adjustment_type: "reps",
      previous_value: 6,
      approved_value: 7,
    });
  });

  test("applies only the selected sets with the reviewed values", async () => {
    mockPreview.mockResolvedValue(preview());
    mockApply.mockResolvedValue({
      program_instance_id: 12,
      program_adaptation_approval_id: 9,
      source_approval_id: 55,
      status: "updated",
      updated_set_count: 1,
      updated_sets: [],
    });

    setup();

    fireEvent.click(await screen.findByLabelText(/Week 2 · Day 1/));
    fireEvent.click(screen.getByRole("button", { name: "Apply to 1 later set" }));

    await waitFor(() => expect(mockApply).toHaveBeenCalledTimes(1));

    const [instanceId, body] = mockApply.mock.calls[0];
    expect(instanceId).toBe(12);
    expect(body.source_approval_id).toBe(55);
    expect(typeof body.request_key).toBe("string");
    expect(body.request_key.length).toBeGreaterThan(0);
    expect(body.selections).toEqual([
      {
        prescription_set_id: 420,
        expected_previous_value: 6,
        expected_proposed_value: 7,
      },
    ]);

    expect(await screen.findByText("1 later set updated.")).toBeInTheDocument();
  });

  test("does nothing until at least one set is selected", async () => {
    mockPreview.mockResolvedValue(preview());

    setup();

    const button = await screen.findByRole("button", {
      name: "Apply to 0 later sets",
    });

    expect(button).toBeDisabled();
    expect(mockApply).not.toHaveBeenCalled();
  });

  test("does not apply when the user cancels the confirmation", async () => {
    mockPreview.mockResolvedValue(preview());
    (window.confirm as jest.Mock).mockReturnValue(false);

    setup();

    fireEvent.click(await screen.findByLabelText("Select all 2"));
    fireEvent.click(screen.getByRole("button", { name: "Apply to 2 later sets" }));

    expect(mockApply).not.toHaveBeenCalled();
  });

  test("reuses the same request key when a failed apply is retried", async () => {
    mockPreview.mockResolvedValue(preview());
    mockApply
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        program_instance_id: 12,
        program_adaptation_approval_id: 9,
        source_approval_id: 55,
        status: "already_applied",
        updated_set_count: 2,
        updated_sets: [],
      });

    setup();

    fireEvent.click(await screen.findByLabelText("Select all 2"));
    fireEvent.click(screen.getByRole("button", { name: "Apply to 2 later sets" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Network error");

    fireEvent.click(screen.getByRole("button", { name: "Apply to 2 later sets" }));

    await waitFor(() => expect(mockApply).toHaveBeenCalledTimes(2));

    expect(mockApply.mock.calls[1][1].request_key).toBe(
      mockApply.mock.calls[0][1].request_key
    );

    expect(
      await screen.findByText("This change was already applied.")
    ).toBeInTheDocument();
  });

  test("explains why nothing can be changed when there are no candidates", async () => {
    mockPreview.mockResolvedValue(
      preview({
        candidates: [],
        excluded: [
          { prescription_id: 301, program_week: 3, program_day: 1, reason: "deload_protected" },
          { prescription_id: 302, program_week: 4, program_day: 1, reason: "assessment_protected" },
        ],
      })
    );

    setup();

    expect(
      await screen.findByText(
        /No later workout can take this change yet \(1 deload week, 1 assessment week\)\./
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Apply to/ })).not.toBeInTheDocument();
  });

  test("shows the server message when the preview fails", async () => {
    mockPreview.mockRejectedValue(new Error("Source approval not found."));

    setup();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Source approval not found."
    );
  });
});
