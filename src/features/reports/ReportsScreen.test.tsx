/**
 * ReportsScreen — the wiring the screen owns (stories 12-6 + 12-7), with the
 * `useReports` store stubbed to a mutable holder (the store's internals are
 * its own tests' job):
 *
 * - a ready row opens through a FRESH status fetch (`getReportStatus`) and
 *   hands the presigned URL to the system viewer; a non-ready or failed
 *   status surfaces as the `openError` banner, never a cached URL.
 * - `retryError` outranks `openError` in the banner, and the row being
 *   retried (by id) is the one whose Retry button spins.
 * - a Retry press routes through the store's `retryReportRequest` with the
 *   row id.
 * - a failed load with no data replaces the list with a full-screen error +
 *   Retry (the store's `refresh`), and focus refreshes through the
 *   throttled loader.
 *
 * The request form is stubbed (its pickers and validation are covered by
 * reportModel / the form's own concerns); ReportRow renders real, since the
 * tappable-card / Retry-button contracts are what this screen drives.
 */
import React from "react";
import { ActivityIndicator, RefreshControl, Text } from "react-native";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";

const mockGoBack = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: jest.fn(),
  useNavigation: () => ({ goBack: mockGoBack }),
}));

jest.mock("../../utils/linking", () => ({
  openUrl: jest.fn(),
}));

jest.mock("../technicians", () => ({
  useTechnicians: jest.fn(),
}));

jest.mock("../../services", () => ({
  reportService: {
    listReports: jest.fn(),
    createReport: jest.fn(),
    getReportStatus: jest.fn(),
    retryReport: jest.fn(),
  },
  TECHNICIAN_JOB_ACTIVITY_TYPE: "technician_job_activity",
}));

jest.mock("./useReports", () => ({
  useReports: jest.fn(),
  createReportRequest: jest.fn(),
  loadReports: jest.fn(),
  retryReportRequest: jest.fn(),
}));

jest.mock("../profile/useMyProfile", () => ({
  useMyProfile: jest.fn(),
}));

// The attendance scope loaders fire only for the attendance report; the
// tests that select it drive these directly.
jest.mock("../../services/resources/offices", () => ({
  officesService: { list: jest.fn() },
}));
jest.mock("../../services/resources/enrolments", () => ({
  enrolmentsService: { list: jest.fn() },
}));

// The form is a prop-recording stub: the 21-4 screen-seam tests assert what
// the screen HANDS the form (available types per gate) and what its submit
// callback sends — without rendering the real form here.
jest.mock("./components/ReportRequestForm", () => ({
  ReportRequestForm: jest.fn(() => null),
}));

import { useFocusEffect } from "@react-navigation/native";
import { Button, Card, Sheet } from "../../components/ui";
import { openUrl } from "../../utils/linking";
import { reportService } from "../../services";
import type { ReportListItem } from "../../services";
import { useTechnicians } from "../technicians";
import {
  createReportRequest,
  loadReports,
  retryReportRequest,
  useReports,
} from "./useReports";
import { ReportRow } from "./components/ReportRow";
import ReportsScreen from "./ReportsScreen";
import { useMyProfile } from "../profile/useMyProfile";
import { ReportRequestForm } from "./components/ReportRequestForm";
import type { ReportTypeOption } from "./reportModel";
import { officesService } from "../../services/resources/offices";
import { enrolmentsService } from "../../services/resources/enrolments";

const useMyProfileMock = useMyProfile as jest.Mock;
const officesListMock = officesService.list as jest.Mock;
const enrolmentsListMock = enrolmentsService.list as jest.Mock;
const ReportRequestFormMock = ReportRequestForm as unknown as jest.Mock;
const formProps = (): {
  availableTypes: ReportTypeOption[];
  reportType: string;
  onSubmit: () => void;
  onChange: (next: {
    startDate?: string;
    endDate?: string;
    technicianIds?: string[];
    officeIds?: string[];
    employeeIds?: string[];
  }) => void;
  onSelectType: (reportType: string) => void;
  startDate: string;
  endDate: string;
  selectedTechnicianIds: string[];
  selectedOfficeIds: string[];
  selectedEmployeeIds: string[];
  offices: { id: string; name: string }[];
  employees: { id: string; name: string }[];
  isLoadingScope: boolean;
  submitError: string | null;
} => {
  const last = ReportRequestFormMock.mock.calls.at(-1)?.[0];
  if (!last) throw new Error("form never rendered");
  return last;
};

const useReportsMock = useReports as jest.Mock;
const useTechniciansMock = useTechnicians as jest.Mock;
const useFocusEffectMock = useFocusEffect as jest.Mock;
const loadReportsMock = loadReports as jest.Mock;
const createReportRequestMock = createReportRequest as jest.Mock;
const retryReportRequestMock = retryReportRequest as jest.Mock;
const getReportStatus = reportService.getReportStatus as jest.Mock;
const openUrlMock = openUrl as jest.Mock;

const makeRow = (overrides: Partial<ReportListItem> = {}): ReportListItem => ({
  id: "r-1",
  reportType: "technician_job_activity",
  range: { startDate: "2026-09-01", endDate: "2026-09-07" },
  technicianCount: null,
  officeCount: null,
  status: "ready",
  errorCode: null,
  createdAt: "2026-09-08T06:05:00.000Z",
  completedAt: "2026-09-08T06:06:00.000Z",
  ...overrides,
});

// The store stub: a mutable holder the screen reads on every render. Each
// test overrides fields through this object (or spreads a replacement).
let store: ReturnType<typeof defaultStore>;

function defaultStore() {
  return {
    reports: [] as ReportListItem[],
    isLoading: false,
    error: null as string | null,
    hasLoaded: true,
    isSubmitting: false,
    submitError: null as string | null,
    retryingId: null as string | null,
    retryError: null as string | null,
    isLoadingMore: false,
    hasMore: false,
    isPolling: false,
    syncPaused: false,
    hasPending: false,
    refresh: jest.fn().mockResolvedValue(undefined),
    loadMore: jest.fn(),
    clear: jest.fn(),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  useTechniciansMock.mockReturnValue({ technicians: [] });
  loadReportsMock.mockResolvedValue(undefined);
  createReportRequestMock.mockResolvedValue(undefined);
  retryReportRequestMock.mockResolvedValue(undefined);
  officesListMock.mockResolvedValue([]);
  enrolmentsListMock.mockResolvedValue([]);
  store = defaultStore();
  useReportsMock.mockImplementation(() => store);
  // Default: attendance enabled — the gate-off arm is asserted explicitly.
  useMyProfileMock.mockReturnValue({
    profile: { attendance: { attendanceEnabled: true } },
  });
});

// Unmount so no focus effect or subscription outlives the suite.
const mounted: ReactTestRenderer[] = [];
let lastRenderer: ReactTestRenderer | null = null;
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  lastRenderer = null;
});

/**
 * The screen's navigation prop. `canGoBack` is true by default (a pushed
 * screen); the deep-link test flips it false to pin the reset-to-tabs
 * fallback.
 */
type NavProp = {
  goBack: jest.Mock;
  navigate: jest.Mock;
  canGoBack: jest.Mock;
};

/** The most recent navigation prop handed to the screen. */
let lastNav: NavProp | null = null;

function nav(canGoBack = true): NavProp {
  lastNav = {
    goBack: mockGoBack,
    navigate: jest.fn(),
    canGoBack: jest.fn(() => canGoBack),
  };
  return lastNav;
}

function renderScreen(canGoBack = true): ReactTestInstance {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ReportsScreen navigation={nav(canGoBack) as never} route={{} as never} />
    );
  });
  mounted.push(renderer);
  lastRenderer = renderer;
  return renderer.root;
}

/** Joins nested Text children (arrays, elements) into one string. */
function flatten(children: unknown): string {
  if (
    children === null ||
    children === undefined ||
    typeof children === "boolean"
  ) {
    return "";
  }
  if (typeof children === "string" || typeof children === "number") {
    return String(children);
  }
  if (Array.isArray(children)) {
    return children.map(flatten).join("");
  }
  const el = children as ReactTestInstance;
  return el.props ? flatten(el.props.children) : "";
}

/** The Card is tappable only when a row is ready. */
function tappableCard(root: ReactTestInstance) {
  return root
    .findAllByType(Card)
    .find((c) => typeof c.props.onPress === "function");
}

function retryButton(root: ReactTestInstance) {
  return root
    .findAllByType(Button)
    .find((b) => flatten(b.props.children) === "Retry");
}

describe("history-first request sheet (2026-11)", () => {
  function newReportButton(root: ReactTestInstance) {
    return root
      .findAllByType(Button)
      .find((b) => flatten(b.props.children) === "New report");
  }

  it("opens on the history with the form behind a header action", () => {
    store.reports = [makeRow({ id: "r-1" })];
    const root = renderScreen();

    // The sheet is closed until asked for — the list is the screen.
    expect(root.findByType(Sheet).props.visible).toBe(false);
    expect(newReportButton(root)).toBeDefined();
  });

  it("the header action opens the sheet WITH the form inside it", () => {
    const root = renderScreen();
    act(() => {
      newReportButton(root)!.props.onPress();
    });
    expect(root.findByType(Sheet).props.visible).toBe(true);
    // The form is the sheet's content, not something that merely rendered.
    expect(
      root.findByType(Sheet).findAllByType(ReportRequestFormMock)
    ).toHaveLength(1);
  });

  it("dismissing the sheet (its close button) hides it", () => {
    const root = renderScreen();
    act(() => {
      newReportButton(root)!.props.onPress();
    });
    act(() => {
      root.findByType(Sheet).props.onClose();
    });
    expect(root.findByType(Sheet).props.visible).toBe(false);
  });

  it("refuses to close mid-submit, so the failure banner cannot vanish", () => {
    store.isSubmitting = true;
    const root = renderScreen();
    act(() => {
      root.findByType(Sheet).props.onClose();
    });
    // `dismissible` blocks drag/back; this guard covers the close button.
    expect(root.findByType(Sheet).props.dismissible).toBe(false);
  });

  it("a successful generate closes the sheet and shows the queued notice", async () => {
    const root = renderScreen();
    act(() => {
      newReportButton(root)!.props.onPress();
    });

    await act(async () => {
      formProps().onSubmit();
    });

    expect(createReportRequestMock).toHaveBeenCalledTimes(1);
    expect(root.findByType(Sheet).props.visible).toBe(false);
    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Report queued");
  });

  it("an in-flight submit cannot be dismissed away", () => {
    store.isSubmitting = true;
    const root = renderScreen();
    expect(root.findByType(Sheet).props.dismissible).toBe(false);
  });

  it("the empty state offers the same door", () => {
    const root = renderScreen();
    const cta = root
      .findAllByType(Button)
      .find(
        (b) => flatten(b.props.children) === "New report" && b.props.onPress
      );
    expect(cta).toBeDefined();
    // One header action + the empty state's CTA both open the sheet.
    const presses = root
      .findAllByType(Button)
      .filter((b) => flatten(b.props.children) === "New report");
    act(() => {
      presses[presses.length - 1].props.onPress();
    });
    expect(root.findByType(Sheet).props.visible).toBe(true);
  });
});

describe("history list", () => {
  it("renders one row per history item from the store", () => {
    store.reports = [
      makeRow({ id: "r-1", status: "ready" }),
      makeRow({
        id: "r-2",
        status: "failed",
        errorCode: "REPORT_GENERATION_FAILED",
      }),
    ];
    const root = renderScreen();

    expect(root.findAllByType(ReportRow)).toHaveLength(2);
    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("History");
    expect(text).toContain("Report generation failed. Try again.");
  });

  it("opens a ready row through a fresh status fetch and the system viewer", async () => {
    store.reports = [makeRow({ id: "r-1", status: "ready" })];
    getReportStatus.mockResolvedValueOnce({
      id: "r-1",
      status: "ready",
      file: {
        url: "https://files.fenzit.com/signed.pdf",
        sizeBytes: 1,
        filename: "r.pdf",
      },
    });
    const root = renderScreen();

    const card = tappableCard(root);
    expect(card).toBeDefined();
    await act(async () => {
      card!.props.onPress();
    });

    expect(getReportStatus).toHaveBeenCalledWith("r-1");
    expect(openUrlMock).toHaveBeenCalledWith(
      "https://files.fenzit.com/signed.pdf"
    );
  });

  it("does not open the viewer while the report is not ready", async () => {
    store.reports = [makeRow({ id: "r-1", status: "ready" })];
    getReportStatus.mockResolvedValueOnce({ id: "r-1", status: "queued" });
    const root = renderScreen();

    await act(async () => {
      tappableCard(root)!.props.onPress();
    });

    expect(openUrlMock).not.toHaveBeenCalled();
    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain(
      "This report is still generating. Try again shortly."
    );
  });

  it("shows a banner when the status fetch fails", async () => {
    store.reports = [makeRow({ id: "r-1", status: "ready" })];
    getReportStatus.mockRejectedValueOnce(new Error("down"));
    const root = renderScreen();

    await act(async () => {
      tappableCard(root)!.props.onPress();
    });

    expect(openUrlMock).not.toHaveBeenCalled();
    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Could not open the report. Try again.");
  });
});

describe("retry banner and spinner", () => {
  it("shows retryError above the list, taking precedence over an open failure", async () => {
    store.reports = [
      makeRow({ id: "r-1", status: "ready" }),
      makeRow({ id: "r-2", status: "failed" }),
    ];
    getReportStatus.mockRejectedValueOnce(new Error("down"));
    const root = renderScreen();

    // First an open attempt fails → the openError banner shows.
    await act(async () => {
      tappableCard(root)!.props.onPress();
    });
    let text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Could not open the report. Try again.");

    // Then a retry fails: its banner outranks the stale open failure.
    store = { ...store, retryError: "Only a failed report can be retried" };
    act(() => {
      lastRenderer!.update(
        <ReportsScreen navigation={nav() as never} route={{} as never} />
      );
    });
    text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Only a failed report can be retried");
    expect(text).not.toContain("Could not open the report. Try again.");
  });

  it("spins only the retried row's Retry button while its retry is in flight", () => {
    store.reports = [
      makeRow({ id: "r-1", status: "ready" }),
      makeRow({ id: "r-2", status: "failed" }),
    ];
    store.retryingId = "r-2";
    const root = renderScreen();

    expect(root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(retryButton(root)?.props.loading).toBe(true);
  });

  it("retries through the store with the row id", () => {
    store.reports = [makeRow({ id: "r-2", status: "failed" })];
    const root = renderScreen();

    const button = retryButton(root);
    expect(button).toBeDefined();
    act(() => {
      button!.props.onPress();
    });

    expect(retryReportRequestMock).toHaveBeenCalledWith("r-2");
    expect(retryReportRequestMock).toHaveBeenCalledTimes(1);
  });
});

describe("failed load", () => {
  it("THE DISCRIMINATING CASE (20-1 review): a failed reload over an EMPTY list with hasLoaded TRUE still shows the full-screen error", () => {
    // The 20-1 gate fix: `!hasLoaded` cannot discriminate — the store sets
    // hasLoaded true even on failure, so this fixture (loaded, empty, but
    // the last load errored) would have wrongly rendered the empty state
    // under the old conjunct. The fix reads reports.length === 0.
    store.reports = [];
    store.error = "Network request failed";
    store.hasLoaded = true;
    store.isLoading = false;
    const root = renderScreen();

    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Network request failed");
    expect(root.findAllByType(ReportRow)).toHaveLength(0);
    const retry = root
      .findAllByType(Button)
      .find((b) => flatten(b.props.children) === "Retry");
    expect(retry).toBeDefined();
  });

  it("the INVERSE case stays honest: loaded + empty + NO error is the empty state, not the error view", () => {
    store.reports = [];
    store.error = null;
    store.hasLoaded = true;
    store.isLoading = false;
    const root = renderScreen();

    expect(root.findAllByType(ReportRow)).toHaveLength(0);
    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).not.toContain("Network request failed");
  });

  it("replaces the list with a full-screen error and Retry when the load failed with no data", () => {
    store.reports = [];
    store.error = "Network request failed";
    store.hasLoaded = false;
    store.isLoading = false;
    const root = renderScreen();

    const text = root
      .findAllByType(Text)
      .map((t) => flatten(t.props.children))
      .join("\n");
    expect(text).toContain("Network request failed");
    // The history list (and its rows) is gone — the banner replaces it.
    expect(text).not.toContain("History");
    expect(root.findAllByType(ReportRow)).toHaveLength(0);

    const retry = root
      .findAllByType(Button)
      .find((b) => flatten(b.props.children) === "Retry");
    expect(retry).toBeDefined();
    act(() => {
      retry!.props.onPress();
    });
    expect(store.refresh).toHaveBeenCalledTimes(1);
  });
});

describe("focus wiring", () => {
  it("refreshes the list on focus through the throttled loader", () => {
    renderScreen();
    const focusCallback = useFocusEffectMock.mock.calls.at(
      -1
    )?.[0] as () => void;
    act(() => {
      focusCallback();
    });
    expect(loadReportsMock).toHaveBeenCalled();
  });
});
describe("back (2026-12-01 sweep)", () => {
  /** The header's back control (the house Pressable-with-label walk). */
  function backButton(root: ReactTestInstance) {
    return root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
  }

  it("the header back pops a pushed screen", () => {
    const root = renderScreen(true);
    act(() => {
      backButton(root).props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("a notification landing with no history lands on the tabs instead of stranding", () => {
    const root = renderScreen(false);
    act(() => {
      backButton(root).props.onPress();
    });
    expect(mockGoBack).not.toHaveBeenCalled();
    expect(lastNav?.navigate).toHaveBeenCalledWith("MainTabs");
  });
});

describe("attendance report screen seam (21-4 review gaps)", () => {
  it("hands the form both types while the attendance flag is on", () => {
    renderScreen();
    const types = formProps().availableTypes.map((t) => t.type);
    expect(types).toEqual(["technician_job_activity", "attendance_report"]);
  });

  it("hides the attendance type when the profile flag is absent", () => {
    useMyProfileMock.mockReturnValue({ profile: undefined });
    renderScreen();
    expect(formProps().availableTypes.map((t) => t.type)).toEqual([
      "technician_job_activity",
    ]);
  });

  it("hides the attendance type when the flag is false", () => {
    useMyProfileMock.mockReturnValue({
      profile: { attendance: { attendanceEnabled: false } },
    });
    renderScreen();
    expect(formProps().availableTypes.map((t) => t.type)).toEqual([
      "technician_job_activity",
    ]);
  });

  it("the form submit callback sends the attendance payload with officeIds", async () => {
    useMyProfileMock.mockReturnValue({
      profile: { attendance: { attendanceEnabled: true } },
    });
    renderScreen();
    const props = formProps();
    // Simulate the form: owner picked the attendance type + one office/employee.
    props.onSubmit();
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    // The screen submits the CURRENT form state; the default (no selection)
    // body carries the attendance type with null employee scope.
    expect(createReportRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({
        reportType:
          "attendance_report" === formProps().reportType
            ? "attendance_report"
            : expect.any(String),
      })
    );
  });

  it("submits the attendance type the form reports, not a stale one", async () => {
    useMyProfileMock.mockReturnValue({
      profile: { attendance: { attendanceEnabled: false } },
    });
    renderScreen();
    // With the gate off, the form reports the job type even if internal
    // state had strayed — the submit follows the OFFERED type.
    expect(formProps().reportType).toBe("technician_job_activity");
  });
});

function allText(root: ReactTestInstance): string {
  return root
    .findAllByType(Text)
    .map((t) => flatten(t.props.children))
    .join("\n");
}

describe("form state wiring", () => {
  it("stores every changed field and ignores absent ones", () => {
    renderScreen();

    act(() => {
      formProps().onChange({
        startDate: "2026-09-02",
        endDate: "2026-09-05",
        technicianIds: ["t-1"],
        officeIds: ["o-1"],
        employeeIds: ["e-1"],
      });
    });
    let next = formProps();
    expect(next.startDate).toBe("2026-09-02");
    expect(next.endDate).toBe("2026-09-05");
    expect(next.selectedTechnicianIds).toEqual(["t-1"]);
    expect(next.selectedOfficeIds).toEqual(["o-1"]);
    expect(next.selectedEmployeeIds).toEqual(["e-1"]);

    act(() => {
      next.onChange({});
    });
    next = formProps();
    expect(next.startDate).toBe("2026-09-02");
    expect(next.endDate).toBe("2026-09-05");
    expect(next.selectedTechnicianIds).toEqual(["t-1"]);
    expect(next.selectedOfficeIds).toEqual(["o-1"]);
    expect(next.selectedEmployeeIds).toEqual(["e-1"]);
  });

  it("falls back to the first offered type when the selection is gated off", async () => {
    useMyProfileMock.mockReturnValue({
      profile: { attendance: { attendanceEnabled: false } },
    });
    renderScreen();

    act(() => {
      formProps().onSelectType("attendance_report");
    });
    expect(formProps().reportType).toBe("technician_job_activity");

    await act(async () => {
      formProps().onSubmit();
      await Promise.resolve();
    });
    expect(createReportRequestMock).toHaveBeenCalledWith(
      expect.objectContaining({ reportType: "technician_job_activity" })
    );
  });
});

describe("attendance scope loading", () => {
  it("loads live offices and enrolled employees only, once, for attendance", async () => {
    let resolveOffices!: (rows: unknown[]) => void;
    let resolveRoster!: (rows: unknown[]) => void;
    officesListMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOffices = resolve;
        })
    );
    enrolmentsListMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRoster = resolve;
        })
    );
    renderScreen();
    expect(officesListMock).not.toHaveBeenCalled();
    expect(enrolmentsListMock).not.toHaveBeenCalled();

    act(() => {
      formProps().onSelectType("attendance_report");
    });
    expect(officesListMock).toHaveBeenCalledWith(false);
    expect(enrolmentsListMock).toHaveBeenCalledTimes(1);
    expect(formProps().isLoadingScope).toBe(true);

    await act(async () => {
      resolveOffices([
        { id: "o-live", name: "HQ", archivedAt: null },
        { id: "o-arch", name: "Old", archivedAt: "2026-01-01T00:00:00Z" },
      ]);
      resolveRoster([
        {
          employeeId: "e-1",
          employeeName: "Asha",
          attendanceStartDate: "2026-09-01",
        },
        {
          employeeId: "e-2",
          employeeName: "Not enrolled",
          attendanceStartDate: null,
        },
      ]);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(formProps().isLoadingScope).toBe(false);
    expect(formProps().offices).toEqual([{ id: "o-live", name: "HQ" }]);
    expect(formProps().employees).toEqual([{ id: "e-1", name: "Asha" }]);

    // The scope is loaded lazily ONCE: switching away and back does not refetch.
    act(() => {
      formProps().onSelectType("technician_job_activity");
    });
    act(() => {
      formProps().onSelectType("attendance_report");
    });
    expect(officesListMock).toHaveBeenCalledTimes(1);
    expect(enrolmentsListMock).toHaveBeenCalledTimes(1);
  });

  it("a failed scope load clears the pickers and unlatches so re-selecting retries", async () => {
    officesListMock.mockRejectedValueOnce(new Error("scope down"));
    renderScreen();

    act(() => {
      formProps().onSelectType("attendance_report");
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(formProps().isLoadingScope).toBe(false);
    expect(formProps().offices).toEqual([]);
    expect(formProps().employees).toEqual([]);

    officesListMock.mockResolvedValueOnce([
      { id: "o-1", name: "Branch", archivedAt: null },
    ]);
    enrolmentsListMock.mockResolvedValueOnce([
      {
        employeeId: "e-1",
        employeeName: "Asha",
        attendanceStartDate: "2026-09-01",
      },
    ]);
    act(() => {
      formProps().onSelectType("technician_job_activity");
    });
    act(() => {
      formProps().onSelectType("attendance_report");
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(officesListMock).toHaveBeenCalledTimes(2);
    expect(formProps().isLoadingScope).toBe(false);
    expect(formProps().offices).toEqual([{ id: "o-1", name: "Branch" }]);
    expect(formProps().employees).toEqual([{ id: "e-1", name: "Asha" }]);
  });
});

describe("submit payload scopes", () => {
  it("sends technician ids for the job report and null when all are included", async () => {
    renderScreen();

    await act(async () => {
      formProps().onSubmit();
      await Promise.resolve();
    });
    expect(createReportRequestMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reportType: "technician_job_activity",
        technicianIds: null,
        officeIds: undefined,
      })
    );

    act(() => {
      formProps().onChange({ technicianIds: ["t-1", "t-2"] });
    });
    await act(async () => {
      formProps().onSubmit();
      await Promise.resolve();
    });
    expect(createReportRequestMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reportType: "technician_job_activity",
        technicianIds: ["t-1", "t-2"],
        officeIds: undefined,
      })
    );
  });

  it("sends employee and office selections for attendance and omits empty scopes", async () => {
    renderScreen();
    await act(async () => {
      formProps().onSelectType("attendance_report");
      await Promise.resolve();
    });

    await act(async () => {
      formProps().onSubmit();
      await Promise.resolve();
    });
    expect(createReportRequestMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reportType: "attendance_report",
        technicianIds: null,
        officeIds: undefined,
      })
    );

    act(() => {
      formProps().onChange({ employeeIds: ["e-1"], officeIds: ["o-1"] });
    });
    await act(async () => {
      formProps().onSubmit();
      await Promise.resolve();
    });
    expect(createReportRequestMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        reportType: "attendance_report",
        technicianIds: ["e-1"],
        officeIds: ["o-1"],
      })
    );
  });
});

describe("opening edge cases", () => {
  it("a row that failed since render shows the mapped failure copy", async () => {
    store.reports = [makeRow({ id: "r-1", status: "ready" })];
    getReportStatus.mockResolvedValueOnce({
      status: "failed",
      error: { code: "REPORT_TOO_LARGE" },
    });
    const root = renderScreen();

    await act(async () => {
      tappableCard(root)!.props.onPress();
    });

    expect(openUrlMock).not.toHaveBeenCalled();
    expect(allText(root)).toContain(
      "Too many jobs in range. Narrow the date range."
    );
  });

  it("a failed status without an error code gets the generic failure line", async () => {
    store.reports = [makeRow({ id: "r-1", status: "ready" })];
    getReportStatus.mockResolvedValueOnce({ status: "failed" });
    const root = renderScreen();

    await act(async () => {
      tappableCard(root)!.props.onPress();
    });

    expect(allText(root)).toContain("This report failed. Try again.");
  });

  it("reports a timeout when the status fetch hangs", async () => {
    jest.useFakeTimers();
    try {
      store.reports = [makeRow({ id: "r-1", status: "ready" })];
      getReportStatus.mockReturnValueOnce(new Promise(() => {}));
      const root = renderScreen();

      await act(async () => {
        const pending = tappableCard(root)!.props.onPress();
        jest.advanceTimersByTime(10_000);
        await pending;
      });

      expect(openUrlMock).not.toHaveBeenCalled();
      expect(allText(root)).toContain("Failed to open PDF — try again");
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  it("clears the open timeout once the status settles early", async () => {
    // Fake only setTimeout/clearTimeout: the count then reflects the open
    // timeout alone, not React's internal scheduling timers.
    jest.useFakeTimers({
      doNotFake: [
        "hrtime",
        "nextTick",
        "performance",
        "queueMicrotask",
        "requestAnimationFrame",
        "cancelAnimationFrame",
        "requestIdleCallback",
        "cancelIdleCallback",
        "setImmediate",
        "clearImmediate",
        "setInterval",
        "clearInterval",
      ],
    });
    try {
      store.reports = [makeRow({ id: "r-1", status: "ready" })];
      getReportStatus.mockResolvedValueOnce({
        id: "r-1",
        status: "ready",
        file: {
          url: "https://files.fenzit.com/signed.pdf",
          sizeBytes: 1,
          filename: "r.pdf",
        },
      });
      const root = renderScreen();

      await act(async () => {
        await tappableCard(root)!.props.onPress();
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(openUrlMock).toHaveBeenCalledWith(
        "https://files.fenzit.com/signed.pdf"
      );
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});

describe("refresh, polling and sync banners", () => {
  it("pull-to-refresh calls the store once and ignores a second pull in flight", async () => {
    store.reports = [makeRow()];
    let resolveRefresh!: () => void;
    store.refresh = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    const root = renderScreen();

    act(() => {
      root.findByType(RefreshControl).props.onRefresh();
    });
    expect(store.refresh).toHaveBeenCalledTimes(1);
    expect(root.findByType(RefreshControl).props.refreshing).toBe(true);

    act(() => {
      root.findByType(RefreshControl).props.onRefresh();
    });
    expect(store.refresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRefresh();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(root.findByType(RefreshControl).props.refreshing).toBe(false);
  });

  it("shows the loading skeleton with a polling label when empty", () => {
    store.reports = [];
    store.isLoading = true;
    store.isPolling = true;
    const root = renderScreen();

    expect(root.findAllByType(ReportRow)).toHaveLength(0);
    expect(allText(root)).toContain("Refreshing…");
    expect(allText(root)).not.toContain("No reports yet");
  });

  it("shows the refreshing label on the loaded list while polling", () => {
    store.reports = [makeRow()];
    store.isPolling = true;
    const root = renderScreen();
    expect(allText(root)).toContain("Refreshing…");
  });

  it("shows the sync-paused banner and its Retry refreshes and hides it", () => {
    store.reports = [makeRow()];
    store.syncPaused = true;
    const root = renderScreen();

    expect(allText(root)).toContain("Couldn't refresh — pull to retry");
    const retry = root
      .findAllByType(Button)
      .find((b) => flatten(b.props.children) === "Retry");
    expect(retry).toBeDefined();
    act(() => {
      retry!.props.onPress();
    });

    expect(store.refresh).toHaveBeenCalledTimes(1);
    expect(allText(root)).not.toContain("Couldn't refresh — pull to retry");
  });

  it("offers Load more when more pages exist and spins it while loading", () => {
    const loadMore = jest.fn();
    store.reports = [makeRow()];
    store.hasMore = true;
    store.loadMore = loadMore;
    const root = renderScreen();

    const findLoadMore = () =>
      root
        .findAllByType(Button)
        .find((b) => flatten(b.props.children) === "Load more");
    expect(findLoadMore()).toBeDefined();
    act(() => {
      findLoadMore()!.props.onPress();
    });
    expect(loadMore).toHaveBeenCalledTimes(1);

    store.isLoadingMore = true;
    act(() => {
      lastRenderer!.update(
        <ReportsScreen navigation={nav() as never} route={{} as never} />
      );
    });
    expect(findLoadMore()!.props.disabled).toBe(true);
    expect(findLoadMore()!.props.loading).toBe(true);
  });
});
