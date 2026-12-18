/**
 * MyJobsDetails — the "My jobs" record body. Behaviour contracts:
 *  - 7/30 window control converts the string segment to the numeric hook
 *    contract; 30/7 boundaries;
 *  - five outcome tiles: Pending/Rejected are tappable links to the Jobs tab,
 *    the other three stay plain; the Assigned lane deep-links Today;
 *  - approval-rate / wait formatters handle null, boundaries and rounding;
 *  - rejection reasons show at most three, a truthful "+ N more" count, and
 *    a missing reason reads honestly;
 *  - loading, error banner + Retry, and a loaded report surviving a failed
 *    refresh behind the banner.
 */
import React from "react";
import { Text, View } from "react-native";
import { act, create, type ReactTestInstance } from "react-test-renderer";

const mockDispatch = jest.fn();
jest.mock("@react-navigation/native", () => ({
  ...jest.requireActual("@react-navigation/native"),
  useNavigation: () => ({ dispatch: mockDispatch }),
}));

jest.mock("../../jobs/icons", () => ({
  ChevronRightIcon: () => null,
}));

import { StackActions } from "@react-navigation/native";
import { Skeleton } from "../../../components/ui";
import { colors } from "../../../theme";
import MyJobsDetails from "./MyJobsDetails";
import type { MyJobReportState } from "../useMyJobReport";
import type {
  EmployeeReportRejection,
  EmployeeReportResponse,
} from "../../../services";

function report(
  overrides: Partial<EmployeeReportResponse> = {}
): EmployeeReportResponse {
  return {
    range: { from: "2026-11-04", to: "2026-12-03" },
    created: {
      created: 12,
      approved: 5,
      autoApproved: 2,
      rejected: 1,
      pending: 4,
      cancelled: 0,
    },
    approvalRate: 0.8333,
    averageMinutesToDecision: 130,
    medianMinutesToDecision: 90,
    assignedNow: 3,
    completedInRange: 6,
    rejectionReasons: [
      {
        jobId: "job-r1",
        jobNumber: "JB-2026-0011",
        reason: "Too far",
        decidedAt: "2026-11-13T10:00:00.000Z",
      },
    ],
    rejectionReasonsTotal: 1,
    ...overrides,
  };
}

function state(overrides: Partial<MyJobReportState> = {}): MyJobReportState {
  return {
    report: report(),
    rangeDays: 30,
    isLoading: false,
    error: null,
    setRangeDays: jest.fn(),
    refresh: jest.fn(),
    ...overrides,
  };
}

const rendered: Array<{ unmount: () => void }> = [];
afterEach(() => {
  act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
});

function renderDetails(s: MyJobReportState) {
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(<MyJobsDetails state={s} />);
  });
  rendered.push(renderer);
  return renderer;
}

function flattenStyle(style: unknown): Record<string, unknown> {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.reduce<Record<string, unknown>>(
      (acc, item) => ({ ...acc, ...flattenStyle(item) }),
      {}
    );
  }
  if (typeof style === "object") return style as Record<string, unknown>;
  return {};
}

function texts(root: ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.filter((c: unknown) => c != null).join("")
        : String(node.props.children)
    );
}

function textContent(children: unknown): string {
  if (Array.isArray(children)) return children.map(textContent).join("");
  return children == null ? "" : String(children);
}

function textNode(root: ReactTestInstance, value: string): ReactTestInstance {
  const found = root.findAll(
    (n) => n.type === Text && textContent(n.props.children) === value
  );
  if (!found.length) throw new Error(`text not found: ${value}`);
  return found[0];
}

function rateDot(root: ReactTestInstance): ReactTestInstance | undefined {
  return root.findAllByType(View).find((node) => {
    const style = flattenStyle(node.props.style);
    return (
      style.width === 8 &&
      style.height === 8 &&
      typeof style.backgroundColor === "string"
    );
  });
}

beforeEach(() => {
  mockDispatch.mockReset();
});

describe("MyJobsDetails — window control", () => {
  it("shows the active range and converts a segment choice to its numeric day count", () => {
    const setRangeDays = jest.fn();
    const renderer = renderDetails(state({ rangeDays: 30, setRangeDays }));
    const option = renderer.root
      .findAllByProps({ accessibilityLabel: "7 days" })
      .find((n) => typeof n.props.onPress === "function");
    expect(option).toBeDefined();
    act(() => option!.props.onPress());
    expect(setRangeDays).toHaveBeenCalledWith(7);

    const setRangeDays2 = jest.fn();
    const renderer2 = renderDetails(
      state({ rangeDays: 7, setRangeDays: setRangeDays2 })
    );
    const thirty = renderer2.root
      .findAllByProps({ accessibilityLabel: "30 days" })
      .find((n) => typeof n.props.onPress === "function");
    act(() => thirty!.props.onPress());
    expect(setRangeDays2).toHaveBeenCalledWith(30);
  });

  it("states the chosen window in the count note", () => {
    const a = renderDetails(state({ rangeDays: 7 }));
    expect(texts(a.root)).toContain("Counts cover the last 7 days.");
    const b = renderDetails(state({ rangeDays: 30 }));
    expect(texts(b.root)).toContain("Counts cover the last 30 days.");
  });
});

describe("MyJobsDetails — tiles, lanes, and deep links", () => {
  it("renders all five outcome tiles with their counts and the two lanes", () => {
    const renderer = renderDetails(state());
    const text = texts(renderer.root);
    for (const label of [
      "Created",
      "Approved",
      "Auto-approved",
      "Pending",
      "Rejected",
    ]) {
      expect(text).toContain(label);
    }
    expect(text).toContain("12");
    expect(text).toContain("5");
    expect(text).toContain("2");
    expect(text).toContain("4");
    expect(text).toContain("1");
    expect(text).toContain("Active 3");
    expect(text).toContain("Done 6");
  });

  it("only Pending and Rejected tiles are tappable; Pending flows into Jobs with a PENDING push", () => {
    const renderer = renderDetails(state());
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: "Created: 12" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: "Approved: 5" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: "Auto-approved: 2" })
    ).toHaveLength(0);

    const pending = renderer.root
      .findAllByProps({ accessibilityLabel: "Pending: 4" })
      .find((n) => typeof n.props.onPress === "function");
    expect(pending).toBeDefined();
    act(() => pending!.props.onPress());
    expect(mockDispatch).toHaveBeenCalledWith(
      StackActions.push("TechnicianTabs", {
        screen: "History",
        params: { scope: "pending" },
        initialTab: "History",
      })
    );
  });

  it("Rejected tile and the Assigned lane dispatch the documented destinations", () => {
    const renderer = renderDetails(state());
    const rejected = renderer.root
      .findAllByProps({ accessibilityLabel: "Rejected: 1" })
      .find((n) => typeof n.props.onPress === "function");
    act(() => rejected!.props.onPress());
    expect(mockDispatch).toHaveBeenLastCalledWith(
      StackActions.push("TechnicianTabs", {
        screen: "History",
        params: { scope: "history", filter: "rejected" },
        initialTab: "History",
      })
    );

    const assigned = renderer.root
      .findAllByProps({ accessibilityLabel: "Assigned now" })
      .find((n) => typeof n.props.onPress === "function");
    act(() => assigned!.props.onPress());
    expect(mockDispatch).toHaveBeenLastCalledWith(
      StackActions.push("TechnicianTabs", {
        screen: "Today",
        initialTab: "Today",
      })
    );
  });

  it("zero completions wear the neutral pill, non-zero wear the done pill", () => {
    const zero = renderDetails(
      state({ report: report({ completedInRange: 0 }) })
    );
    const zeroDone = textNode(zero.root, "Done 0");
    expect(flattenStyle(zeroDone.parent?.props.style).backgroundColor).toBe(
      colors.surfaceSunken
    );

    const some = renderDetails(state());
    const someDone = textNode(some.root, "Done 6");
    expect(flattenStyle(someDone.parent?.props.style).backgroundColor).toBe(
      colors.status.done.bg
    );
  });
});

describe("MyJobsDetails — approval rate and wait", () => {
  it("null rate and null wait read as an em dash with no rate dot", () => {
    const renderer = renderDetails(
      state({
        report: report({
          approvalRate: null,
          averageMinutesToDecision: null,
        }),
      })
    );
    expect(texts(renderer.root)).toContain("—");
    expect(texts(renderer.root).filter((t) => t === "—")).toHaveLength(2);
    expect(rateDot(renderer.root)).toBeUndefined();
  });

  it("rate boundary dots: 90% green, 50% neutral, below 50% red", () => {
    const green = renderDetails(
      state({ report: report({ approvalRate: 0.9 }) })
    );
    expect(flattenStyle(rateDot(green.root)!.props.style).backgroundColor).toBe(
      colors.status.done.solid
    );

    const neutral = renderDetails(
      state({ report: report({ approvalRate: 0.5 }) })
    );
    expect(
      flattenStyle(rateDot(neutral.root)!.props.style).backgroundColor
    ).toBe(colors.textDisabled);

    const red = renderDetails(
      state({ report: report({ approvalRate: 0.49 }) })
    );
    expect(flattenStyle(rateDot(red.root)!.props.style).backgroundColor).toBe(
      colors.status.rejected.solid
    );
  });

  it("approval rate rounds to a whole percentage", () => {
    const half = renderDetails(
      state({ report: report({ approvalRate: 0.755 }) })
    );
    expect(texts(half.root)).toContain("76%");

    const zero = renderDetails(state({ report: report({ approvalRate: 0 }) }));
    expect(texts(zero.root)).toContain("0%");
  });

  it.each([
    [0, "0m"],
    [45, "45m"],
    [59.7, "1h 0m"],
    [130, "2h 10m"],
    [1439, "23h 59m"],
    [1440, "1d 0h"],
    [1504, "1d 1h"],
  ])("wait %s minutes renders %s", (minutes, expected) => {
    const renderer = renderDetails(
      state({ report: report({ averageMinutesToDecision: minutes }) })
    );
    expect(texts(renderer.root)).toContain(expected);
  });
});

describe("MyJobsDetails — rejection reasons", () => {
  const reason = (
    i: number,
    overrides: Partial<EmployeeReportRejection> = {}
  ): EmployeeReportRejection => ({
    jobId: `job-r${i}`,
    jobNumber: `JB-2026-00${10 + i}`,
    reason: `Reason ${i}`,
    decidedAt: "2026-11-13T10:00:00.000Z",
    ...overrides,
  });

  it("shows at most three reasons and a truthful '+ N more' link counted from total", () => {
    const renderer = renderDetails(
      state({
        report: report({
          rejectionReasons: [reason(1), reason(2), reason(3), reason(4)],
          rejectionReasonsTotal: 9,
        }),
      })
    );
    const text = texts(renderer.root);
    expect(text).toContain("JB-2026-0011");
    expect(text).toContain("JB-2026-0012");
    expect(text).toContain("JB-2026-0013");
    expect(text).not.toContain("JB-2026-0014");
    expect(text).toContain("+ 6 more in your Jobs history");

    const more = renderer.root
      .findAllByProps({ accessibilityLabel: "See all 6 rejected jobs" })
      .find((n) => typeof n.props.onPress === "function");
    act(() => more!.props.onPress());
    expect(mockDispatch).toHaveBeenLastCalledWith(
      StackActions.push("TechnicianTabs", {
        screen: "History",
        params: { scope: "history", filter: "rejected" },
        initialTab: "History",
      })
    );
  });

  it("omits the '+ N more' link when every rejection is already shown", () => {
    const renderer = renderDetails(
      state({
        report: report({
          rejectionReasons: [reason(1), reason(2)],
          rejectionReasonsTotal: 2,
        }),
      })
    );
    expect(
      texts(renderer.root).some((t) => t.includes("more in your Jobs history"))
    ).toBe(false);
  });

  it("a null reason reads 'No reason given' and dates render in IST", () => {
    const renderer = renderDetails(
      state({
        report: report({
          rejectionReasons: [reason(1, { reason: null })],
          rejectionReasonsTotal: 1,
        }),
      })
    );
    const text = texts(renderer.root);
    expect(text).toContain("No reason given");
    expect(text.some((t) => /13 Nov/.test(t))).toBe(true);
  });

  it("hides the rejection section entirely when there are no reasons", () => {
    const renderer = renderDetails(
      state({
        report: report({ rejectionReasons: [], rejectionReasonsTotal: 0 }),
      })
    );
    expect(texts(renderer.root)).not.toContain("Rejection reasons");
  });
});

describe("MyJobsDetails — loading, error and loaded-behind-banner", () => {
  it("shows the skeleton while loading and no report body", () => {
    const renderer = renderDetails(state({ isLoading: true }));
    expect(renderer.root.findAllByType(Skeleton).length).toBeGreaterThan(0);
    expect(texts(renderer.root)).not.toContain("Approval rate");
  });

  it("renders no report body when report is null and not loading", () => {
    const renderer = renderDetails(state({ report: null }));
    expect(texts(renderer.root)).not.toContain("Approval rate");
    expect(texts(renderer.root)).not.toContain("Created");
  });

  it("error banner offers Retry → refresh", () => {
    const refresh = jest.fn();
    const renderer = renderDetails(
      state({ report: null, error: "Network down", refresh })
    );
    expect(texts(renderer.root)).toContain("Network down");
    const retry = renderer.root
      .findAllByProps({ accessibilityRole: "button" })
      .find((n) => {
        const children = n.findAllByType(Text);
        return (
          typeof n.props.onPress === "function" &&
          children.some((c) => c.props.children === "Retry")
        );
      });
    expect(retry).toBeDefined();
    act(() => retry!.props.onPress());
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("a loaded report stays on screen behind a failed-refresh banner", () => {
    const renderer = renderDetails(
      state({ report: report(), error: "Refresh failed" })
    );
    const text = texts(renderer.root);
    expect(text).toContain("Refresh failed");
    expect(text).toContain("Retry");
    expect(text).toContain("Approval rate");
    expect(text).toContain("Created");
  });
});
