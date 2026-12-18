/**
 * YourTeamScreen — pins what the screen owns (Epic 24, story 24-5):
 *
 *  - the gate is the server's headcount: an admin, or a person with no
 *    reports, is bounced straight back (no second, narrower owner console);
 *  - the header line is the EXPERIENCE.md copy (`3 people in your team`,
 *    with " · You report to …" only when the caller has a manager);
 *  - the three segments swap the panes, and only an employee manager can
 *    apply on behalf (a viewer manager lacks the right);
 *  - a segment arriving as a route param (a notification tap) is read ONCE
 *    and cleared, so a later focus cannot re-fire it;
 *  - a job tap opens the technician shell for an employee manager and the
 *    owner shell for anyone else.
 *
 * The panes are stubbed prop-capturers — their own behaviour has its own
 * coverage (`useTeam*Queue`, `teamModel`, `LeaveRequestCard`).
 */
jest.mock("../profile", () => {
  const holder: {
    profile: Record<string, unknown> | null;
    error: string | null;
    isLoading: boolean;
  } = { profile: null, error: null, isLoading: false };
  return {
    __esModule: true,
    useMyProfile: () => ({
      profile: holder.profile,
      error: holder.error,
      isLoading: holder.isLoading,
    }),
    __holder: holder,
  };
});

jest.mock("../appModules", () => ({
  useModuleVisible: jest.fn(() => true),
}));

jest.mock("./components/TeamLeavePane", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    TeamLeavePane: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "leave-pane", ...props }),
  };
});

jest.mock("./components/TeamJobsPane", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    TeamJobsPane: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "jobs-pane", ...props }),
  };
});

jest.mock("./components/TeamPeoplePane", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    TeamPeoplePane: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "people-pane", ...props }),
  };
});

import React from "react";
import { Text } from "react-native";
import { act, create } from "react-test-renderer";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";
import { Button, InlineError, SegmentedControl } from "../../components/ui";
import { useModuleVisible } from "../appModules";
import YourTeamScreen from "./YourTeamScreen";

const holder = (
  jest.requireMock("../profile") as {
    __holder: {
      profile: Record<string, unknown> | null;
      error: string | null;
      isLoading: boolean;
    };
  }
).__holder;
const moduleVisibleMock = useModuleVisible as jest.Mock;

function profile(overrides: Record<string, unknown> = {}) {
  return {
    id: "me",
    role: "employee",
    team: {
      managerId: null,
      managerName: null,
      chain: [],
      headcount: 3,
      directReports: 3,
      members: [],
    },
    ...overrides,
  };
}

const mounted: ReactTestRenderer[] = [];

function render(
  params?: { segment?: "leave" | "jobs" | "people" },
  canGoBack = true
) {
  const navigation = {
    goBack: jest.fn(),
    navigate: jest.fn(),
    setParams: jest.fn(),
    canGoBack: jest.fn(() => canGoBack),
  };
  const route = { key: "YourTeam", name: "YourTeam", params };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <YourTeamScreen navigation={navigation as never} route={route as never} />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, renderer, navigation };
}

beforeEach(() => {
  holder.error = null;
  holder.isLoading = false;
  moduleVisibleMock.mockReturnValue(true);
});

afterEach(() => {
  act(() => {
    mounted.forEach((renderer) => renderer.unmount());
  });
  mounted.length = 0;
});

function pane(root: ReactTestInstance, name: "leave" | "jobs" | "people") {
  return root.findAllByProps({ testID: `${name}-pane` })[0];
}

function hasPane(root: ReactTestInstance, name: "leave" | "jobs" | "people") {
  return root.findAllByProps({ testID: `${name}-pane` }).length > 0;
}

describe("the gate", () => {
  it("bounces an admin out (the owner console is the whole-company surface)", () => {
    holder.profile = profile({ role: "company_admin" });
    const { root, navigation } = render();

    expect(navigation.goBack).toHaveBeenCalled();
    expect(
      root.findAllByType(Text).map((node) => node.props.children)
    ).not.toContain("Your team");
  });

  it("bounces a person with no reports out", () => {
    holder.profile = profile({
      team: { ...(profile().team as object), headcount: 0 },
    });
    const { navigation } = render();

    expect(navigation.goBack).toHaveBeenCalled();
  });

  it("shows a spinner while the profile is still loading", () => {
    holder.profile = null;
    const { root } = render();

    expect(hasPane(root, "leave")).toBe(false);
  });
});

describe("the header + segments", () => {
  beforeEach(() => {
    holder.profile = profile();
  });

  it("prints the headcount line and the caller own manager when there is one", () => {
    holder.profile = profile({
      team: {
        ...(profile().team as object),
        managerName: "PQA Owner Ashok Rao",
      },
    });
    const { root } = render();

    const texts = root.findAllByType(Text).map((node) => node.props.children);
    expect(texts).toContain("Your team");
    expect(texts).toContain(
      "3 people in your team · You report to PQA Owner Ashok Rao"
    );
  });

  it("lands on Leave and swaps panes with the segment control", () => {
    const { root } = render();
    expect(hasPane(root, "leave")).toBe(true);
    expect(hasPane(root, "jobs")).toBe(false);

    act(() => {
      root.findByType(SegmentedControl).props.onChange("jobs");
    });
    expect(hasPane(root, "jobs")).toBe(true);
    expect(hasPane(root, "leave")).toBe(false);

    act(() => {
      root.findByType(SegmentedControl).props.onChange("people");
    });
    expect(hasPane(root, "people")).toBe(true);
  });

  it("an employee manager can apply on behalf; a viewer manager cannot", () => {
    const employee = render();
    act(() => {
      employee.root.findByType(SegmentedControl).props.onChange("people");
    });
    expect(pane(employee.root, "people").props.canApply).toBe(true);

    holder.profile = profile({ role: "viewer" });
    const viewer = render();
    act(() => {
      viewer.root.findByType(SegmentedControl).props.onChange("people");
    });
    expect(pane(viewer.root, "people").props.canApply).toBe(false);
  });

  it("a job tap opens TechJobDetail for an employee and JobDetail for a viewer", () => {
    const employee = render();
    act(() => {
      employee.root.findByType(SegmentedControl).props.onChange("jobs");
    });
    act(() => {
      pane(employee.root, "jobs").props.onOpenJob("job-1");
    });
    expect(employee.navigation.navigate).toHaveBeenCalledWith("TechJobDetail", {
      jobId: "job-1",
    });

    holder.profile = profile({ role: "viewer" });
    const viewer = render();
    act(() => {
      viewer.root.findByType(SegmentedControl).props.onChange("jobs");
    });
    act(() => {
      pane(viewer.root, "jobs").props.onOpenJob("job-2");
    });
    expect(viewer.navigation.navigate).toHaveBeenCalledWith("JobDetail", {
      jobId: "job-2",
    });
  });
});

describe("the segment route param (a notification tap)", () => {
  it("opens that segment and clears the param so it cannot re-fire", () => {
    holder.profile = profile();
    const { root, navigation } = render({ segment: "jobs" });

    expect(hasPane(root, "jobs")).toBe(true);
    expect(navigation.setParams).toHaveBeenCalledWith({ segment: undefined });

    // A later re-render with the param already cleared stays on the user's
    // choice — the read is one-shot.
    act(() => {
      root.findByType(SegmentedControl).props.onChange("leave");
    });
    expect(hasPane(root, "leave")).toBe(true);
  });
});

/**
 * Back with no history (2026-12-01 sweep): a leave notification lands here
 * directly, and a bare goBack() would strand the person on a dead screen.
 * The fallback is the tab group of the tree the screen belongs to — Your team
 * is registered on BOTH stacks.
 */
describe("back with no history", () => {
  it("a manager bounced with no history lands on the technician tabs", () => {
    holder.profile = profile({
      role: "employee",
      team: { ...(profile().team as object), headcount: 0 },
    });
    const { navigation } = render(undefined, false);

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(navigation.navigate).toHaveBeenCalledWith("TechnicianTabs");
  });

  it("an owner-tree landing with no history lands on the main tabs", () => {
    // The header's back (the only control in this branch) takes the same path.
    holder.profile = profile({ role: "viewer" });
    const { root, navigation } = render(undefined, false);
    const back = root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => {
      back.props.onPress();
    });

    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(navigation.navigate).toHaveBeenCalledWith("MainTabs");
  });

  it("with history every back control pops, as before", () => {
    holder.profile = profile();
    const { root, navigation } = render();
    const back = root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => {
      back.props.onPress();
    });

    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(navigation.navigate).not.toHaveBeenCalled();
  });
});

describe("segment counts and apply-on-behalf", () => {
  it("announces actionable counts on the labels and ignores duplicate updates", () => {
    holder.profile = profile();
    const { root } = render();
    const labelOf = (value: "leave" | "jobs" | "people") =>
      root
        .findByType(SegmentedControl)
        .props.options.find(
          (option: { value: string }) => option.value === value
        )?.accessibilityLabel;

    act(() => {
      pane(root, "leave").props.onCountChange(2);
    });
    expect(labelOf("leave")).toBe("Leave, 2");
    // Same count again: no label change, the state updater returns the cache.
    act(() => {
      pane(root, "leave").props.onCountChange(2);
    });
    expect(labelOf("leave")).toBe("Leave, 2");
    act(() => {
      pane(root, "leave").props.onCountChange(null);
    });
    expect(labelOf("leave")).toBeUndefined();
    act(() => {
      pane(root, "leave").props.onCountChange(3);
    });
    expect(labelOf("leave")).toBe("Leave, 3");

    act(() => {
      root.findByType(SegmentedControl).props.onChange("jobs");
    });
    act(() => {
      pane(root, "jobs").props.onCountChange(1);
    });
    expect(labelOf("jobs")).toBe("Jobs, 1");
    act(() => {
      pane(root, "jobs").props.onCountChange(1);
    });
    expect(labelOf("jobs")).toBe("Jobs, 1");
    act(() => {
      pane(root, "jobs").props.onCountChange(4);
    });
    expect(labelOf("jobs")).toBe("Jobs, 4");
  });

  it("routes Apply for leave with the picked member or to the picker when none", () => {
    holder.profile = profile({ role: "employee" });
    const { root, navigation } = render({ segment: "people" });
    const people = pane(root, "people");

    act(() => {
      people.props.onApplyFor(null);
    });
    expect(navigation.navigate).toHaveBeenCalledWith("ApplyOnBehalf");

    act(() => {
      people.props.onApplyFor({
        userId: "u-riya",
        name: "  Riya Nair  ",
        employeeCode: "EMP-004",
        status: "active",
        avatarUrl: null,
      });
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith("ApplyOnBehalf", {
      employeeId: "u-riya",
      employeeName: "Riya Nair",
      officeName: null,
    });

    act(() => {
      people.props.onApplyFor({
        userId: "u-blank",
        name: "   ",
        employeeCode: null,
        status: "active",
        avatarUrl: null,
      });
    });
    expect(navigation.navigate).toHaveBeenLastCalledWith("ApplyOnBehalf", {
      employeeId: "u-blank",
      employeeName: "Team member",
      officeName: null,
    });
  });
});

describe("profile load failure", () => {
  it("shows the error with a Back that leaves the screen", () => {
    holder.profile = null;
    holder.error = "Network request failed";
    holder.isLoading = false;
    const { root, navigation } = render();

    expect(
      root.findAllByType(InlineError).map((e) => e.props.message)
    ).toContain("Network request failed");
    const texts = root.findAllByType(Text).map((node) => node.props.children);
    expect(texts).toContain("Your team");

    const back = root
      .findAllByType(Button)
      .find((button) => button.props.children === "Back");
    expect(back).toBeDefined();
    act(() => {
      back!.props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("stays on the spinner while the profile is still loading even with an error", () => {
    holder.profile = null;
    holder.error = "boom";
    holder.isLoading = true;
    const { root } = render();

    expect(root.findAllByType(InlineError)).toHaveLength(0);
    expect(root.findAllByType(Text)).toHaveLength(0);
  });
});

describe("your_team app module off", () => {
  it("hides the People segment but keeps both approval queues", () => {
    moduleVisibleMock.mockReturnValue(false);
    holder.profile = profile();
    const { root } = render();

    expect(
      root
        .findByType(SegmentedControl)
        .props.options.map((option: { value: string }) => option.value)
    ).toEqual(["leave", "jobs"]);
    expect(hasPane(root, "leave")).toBe(true);

    act(() => {
      root.findByType(SegmentedControl).props.onChange("jobs");
    });
    expect(hasPane(root, "jobs")).toBe(true);
  });

  it("a notification landing on People falls back to Leave when People is hidden", () => {
    moduleVisibleMock.mockReturnValue(false);
    holder.profile = profile();
    const { root, navigation } = render({ segment: "people" });

    expect(root.findByType(SegmentedControl).props.value).toBe("leave");
    expect(hasPane(root, "leave")).toBe(true);
    expect(hasPane(root, "people")).toBe(false);
    expect(navigation.setParams).toHaveBeenCalledWith({ segment: undefined });
  });
});
