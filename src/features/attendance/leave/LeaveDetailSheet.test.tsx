/**
 * `LeaveDetailSheet`'s Epic 24 manager variant: a row the server says the
 * caller may not decide shows the quiet reason and NO action buttons (the
 * sheet is the manager's only decision surface, so the rule must hold here
 * as well as on the card), and the card's Decline opens straight at the
 * reason stage.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button, Sheet } from "../../../components/ui";
import type { LeaveRequestRow } from "../../../services/resources/attendanceLeave";
import { LeaveDetailSheet } from "./LeaveDetailSheet";
import { RevokeSheet } from "./RevokeSheet";
import { CancelSheet } from "./CancelSheet";

function makeRow(overrides: Partial<LeaveRequestRow> = {}): LeaveRequestRow {
  return {
    id: "r1",
    employeeId: "u-riya",
    employeeName: "Riya Nair",
    employeeCode: "EMP-004",
    startDate: "2026-12-07",
    endDate: "2026-12-07",
    part: "full_day",
    reason: "Family event",
    status: "pending",
    workingDays: 1,
    totalDays: 1,
    leaveTypeName: "Casual leave",
    decision: { canDecide: false, reason: "higher_manager" },
    dates: [],
    ...overrides,
  } as LeaveRequestRow;
}

function flatten(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flatten).join("");
  return "";
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAll((n) => n.type === Text)
    .map((node) => flatten(node.props.children));
}

function renderSheet(
  props: Partial<Parameters<typeof LeaveDetailSheet>[0]> = {}
) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <LeaveDetailSheet
        visible
        request={makeRow()}
        actionState={{ kind: "idle" }}
        onClose={jest.fn()}
        onApprove={jest.fn()}
        onReject={jest.fn()}
        onDismissHandled={jest.fn()}
        {...props}
      />
    );
  });
  return renderer;
}

function buttonLabels(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Button)
    .map((button) => button.props.children as string);
}

it("a read-only note replaces the action slot entirely", () => {
  const renderer = renderSheet({
    readOnlyNote: "Someone closer to Riya decides this.",
  });
  expect(texts(renderer.root)).toContain(
    "Someone closer to Riya decides this."
  );
  expect(buttonLabels(renderer)).not.toContain("Approve");
  expect(buttonLabels(renderer)).not.toContain("Reject");
});

it("without a note a decidable pending row still offers Reject and Approve", () => {
  const renderer = renderSheet({
    request: makeRow({ decision: { canDecide: true, reason: null } }),
  });
  expect(buttonLabels(renderer)).toContain("Approve");
  expect(buttonLabels(renderer)).toContain("Reject");
});

it("an approved row with a read-only note hides Revoke; without one it offers it", () => {
  const blocked = renderSheet({
    request: makeRow({ status: "approved" }),
    onRevoke: jest.fn(),
    readOnlyNote: "Someone closer to Riya decides this.",
  });
  expect(buttonLabels(blocked)).not.toContain("Revoke leave");
  expect(texts(blocked.root)).toContain("Someone closer to Riya decides this.");

  const open = renderSheet({
    request: makeRow({ status: "approved" }),
    onRevoke: jest.fn(),
  });
  expect(buttonLabels(open)).toContain("Revoke leave");
});

it('openStage="reject" opens straight at the reason input', () => {
  const renderer = renderSheet({
    request: makeRow({ decision: { canDecide: true, reason: null } }),
    openStage: "reject",
  });
  expect(buttonLabels(renderer)).toContain("Reject request");
  expect(buttonLabels(renderer)).not.toContain("Approve");
});

/**
 * Hardware back inside the sheet (2026-12-01 sweep). Back closes ONE layer
 * per press, innermost first: the reject reason field, then a revoke/cancel
 * stage, then the sheet itself. Never the list behind the sheet.
 */
describe("hardware back inside the sheet (2026-12-01 sweep)", () => {
  const sheetOf = (renderer: ReactTestRenderer.ReactTestRenderer) =>
    renderer.root.findAllByType(Sheet)[0];

  function press(renderer: ReactTestRenderer.ReactTestRenderer, label: string) {
    const button = renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === label)!;
    act(() => {
      button.props.onPress();
    });
  }

  it("the Revoke stage steps back to the request, not out of the sheet", () => {
    const renderer = renderSheet({
      request: makeRow({ status: "approved" }),
      onRevoke: jest.fn(),
    });
    press(renderer, "Revoke leave");
    expect(renderer.root.findAllByType(RevokeSheet)).toHaveLength(1);

    const back = sheetOf(renderer).props.onBackStep;
    expect(back).toBeDefined();
    act(() => {
      back();
    });

    expect(renderer.root.findAllByType(RevokeSheet)).toHaveLength(0);
    expect(buttonLabels(renderer)).toContain("Revoke leave");
  });

  it("the employee Cancel stage steps back to the request", () => {
    const renderer = renderSheet({
      readOnly: true,
      onCancelRequest: jest.fn(),
    });
    press(renderer, "Cancel request");
    expect(renderer.root.findAllByType(CancelSheet)).toHaveLength(1);

    act(() => {
      sheetOf(renderer).props.onBackStep();
    });

    expect(renderer.root.findAllByType(CancelSheet)).toHaveLength(0);
    expect(buttonLabels(renderer)).toContain("Cancel request");
  });

  it("the reject reason field closes first, then the sheet hands back to itself", () => {
    const renderer = renderSheet({
      request: makeRow({ decision: { canDecide: true, reason: null } }),
    });
    // Detail stage: the reason field is the innermost layer.
    press(renderer, "Reject");
    expect(buttonLabels(renderer)).toContain("Reject request");

    act(() => {
      sheetOf(renderer).props.onBackStep();
    });
    expect(buttonLabels(renderer)).toContain("Approve");

    // Nothing left inside: the next back belongs to the sheet (it closes).
    expect(sheetOf(renderer).props.onBackStep).toBeUndefined();
  });

  it("a write in flight swallows the press (nothing steps, nothing closes)", () => {
    const renderer = renderSheet({
      request: makeRow({ status: "approved" }),
      onRevoke: jest.fn(),
      actionState: { kind: "submitting", action: "revoke" },
    });
    expect(sheetOf(renderer).props.dismissible).toBe(false);
    expect(sheetOf(renderer).props.onBackStep).toBeUndefined();
  });
});
