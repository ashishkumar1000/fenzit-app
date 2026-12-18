/**
 * TechniciansScreen — screen-level wiring beyond the root posture suite:
 *
 *  - the search box filters the roster by name, phone and employee code,
 *    combines with the status chips, and shows the query-specific no-match
 *    copy;
 *  - the header back button pops the screen;
 *  - tapping an employee row (admin only) opens JobSettingsSheet with that
 *    employee, and closing the sheet clears the target;
 *  - the Add sheet's onSubmit forwards the invite input to the store `add`
 *    and lets a rejection through to the sheet (which surfaces it).
 */
jest.mock("../components/AddTechnicianSheet", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    AddTechnicianSheet: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, {
        testID: "add-technician-sheet",
        ...props,
      }),
  };
});

jest.mock("../components/JobSettingsSheet", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    JobSettingsSheet: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, {
        testID: "job-settings-sheet",
        ...props,
      }),
  };
});

const mockAdd = jest.fn();
const mockRoster = {
  technicians: [] as Array<Record<string, unknown>>,
};
jest.mock("../useTechnicians", () => ({
  useTechnicians: () => ({
    technicians: mockRoster.technicians,
    hasTechnicians: mockRoster.technicians.length > 0,
    count: mockRoster.technicians.length,
    add: (...args: unknown[]) => mockAdd(...args),
    remove: jest.fn(),
    refresh: jest.fn(),
    clear: jest.fn(),
  }),
}));

jest.mock("../../profile", () => ({
  useMyProfile: () => ({
    profile: { technicians: [] },
    isLoading: false,
    error: null,
    refresh: jest.fn().mockResolvedValue(undefined),
    dismissError: jest.fn(),
    clear: jest.fn(),
  }),
}));

let mockCanWrite = true;
let mockSessionRole = "company_admin";
jest.mock("../../auth/useRole", () => ({
  ...jest.requireActual("../../auth/useRole"),
  useCanWrite: () => mockCanWrite,
  useSessionRole: () => mockSessionRole,
}));

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Button, SectionList } from "react-native";
import TechniciansScreen from "../TechniciansScreen";

const mounted: ReactTestRenderer[] = [];

function technician(
  id: string,
  name: string,
  overrides: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    id,
    name,
    phone: "9876500000",
    employeeCode: "EMP-001",
    status: "active",
    invitedAt: "2026-09-20T10:00:00Z",
    skillIds: [],
    ...overrides,
  };
}

function renderScreen(autoOpenAdd?: boolean) {
  const navigation = { goBack: jest.fn(), navigate: jest.fn() };
  const route = {
    key: "Technicians",
    name: "Technicians",
    params: autoOpenAdd === undefined ? undefined : { autoOpenAdd },
  };
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TechniciansScreen
        navigation={navigation as never}
        route={route as never}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, navigation };
}

function rows(root: ReactTestInstance): Array<Record<string, unknown>> {
  const list = root.findByType(SectionList);
  return (
    list.props.sections as Array<{ data: Array<Record<string, unknown>> }>
  ).flatMap((section) => section.data);
}

function searchBox(root: ReactTestInstance) {
  return root.findAll(
    (node) =>
      node.props.placeholder === "Search employees..." &&
      typeof node.props.onChangeText === "function"
  )[0]!;
}

function chip(root: ReactTestInstance, word: "All" | "Active" | "Offline") {
  return root.findAll(
    (node) =>
      node.props.accessibilityRole === "button" &&
      typeof node.props.onPress === "function" &&
      String(node.props.accessibilityLabel ?? "").startsWith(`${word},`)
  )[0]!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCanWrite = true;
  mockSessionRole = "company_admin";
  mockRoster.technicians = [
    technician("t-ravi", "Ravi Kumar", {
      phone: "9876500001",
      employeeCode: "EMP-001",
      status: "active",
    }),
    technician("t-sunil", "Sunil Verma", {
      phone: "9876500002",
      employeeCode: "EMP-077",
      status: "offline",
    }),
  ];
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("search and filters", () => {
  it("filters by name, phone digits and employee code, and restores when cleared", () => {
    const { root } = renderScreen();
    expect(rows(root).map((r) => r.name)).toEqual([
      "Ravi Kumar",
      "Sunil Verma",
    ]);

    act(() => searchBox(root).props.onChangeText("sunil"));
    expect(rows(root).map((r) => r.name)).toEqual(["Sunil Verma"]);

    act(() => searchBox(root).props.onChangeText("98765 00001"));
    expect(rows(root).map((r) => r.name)).toEqual(["Ravi Kumar"]);

    act(() => searchBox(root).props.onChangeText("EMP-077"));
    expect(rows(root).map((r) => r.name)).toEqual(["Sunil Verma"]);

    act(() => searchBox(root).props.onChangeText(""));
    expect(rows(root).map((r) => r.name)).toEqual([
      "Ravi Kumar",
      "Sunil Verma",
    ]);
  });

  it("combines search with the status chip and shows a query-specific empty line", () => {
    const { root } = renderScreen();
    act(() => {
      chip(root, "Active").props.onPress();
      searchBox(root).props.onChangeText("Sunil");
    });
    expect(rows(root)).toEqual([]);
    const copy = root
      .findAll((node) => typeof node.props.children === "string")
      .map((node) => node.props.children);
    expect(copy).toContain('No employees match "Sunil".');
  });

  it("shows status-specific empty copy when a chip excludes everyone", () => {
    mockRoster.technicians = [
      technician("t-ravi", "Ravi Kumar", { status: "active" }),
    ];
    const { root } = renderScreen();
    act(() => chip(root, "Offline").props.onPress());
    const copy = () =>
      root
        .findAll((node) => typeof node.props.children === "string")
        .map((node) => node.props.children);
    expect(copy()).toContain("No offline employees.");

    act(() => chip(root, "Active").props.onPress());
    expect(copy()).toContain("Ravi Kumar");
  });
});

describe("navigation and row actions", () => {
  it("the header back button pops the screen", () => {
    const { root, navigation } = renderScreen();
    const back = root.findAll(
      (node) =>
        node.props.hitSlop === 8 && typeof node.props.onPress === "function"
    )[0];
    expect(back).toBeDefined();
    act(() => {
      back.props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("tapping an employee row opens the settings sheet for that employee, and closing clears it", () => {
    const { root } = renderScreen();
    const sheet = () => root.findByProps({ testID: "job-settings-sheet" });
    expect(sheet().props.visible).toBe(false);
    expect(sheet().props.technician).toBeNull();

    const row = root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        node.props.accessibilityRole === "button" &&
        String(node.props.accessibilityLabel ?? "").startsWith("Ravi Kumar")
    )[0];
    expect(row).toBeDefined();
    act(() => {
      row.props.onPress();
    });
    expect(sheet().props.visible).toBe(true);
    expect(sheet().props.technician).toEqual({
      id: "t-ravi",
      name: "Ravi Kumar",
    });

    act(() => {
      sheet().props.onClose();
    });
    expect(sheet().props.visible).toBe(false);
    expect(sheet().props.technician).toBeNull();
  });

  it("a viewer's rows are not pressable for settings", () => {
    mockCanWrite = false;
    const { root } = renderScreen();
    expect(
      root.findAll(
        (node) =>
          typeof node.props.onPress === "function" &&
          node.props.accessibilityRole === "button" &&
          String(node.props.accessibilityLabel ?? "").startsWith("Ravi Kumar")
      )
    ).toHaveLength(0);
  });
});

describe("add sheet submit wiring", () => {
  it("forwards the invite input to the store add and resolves when it resolves", async () => {
    mockAdd.mockResolvedValueOnce({ id: "invite_1" });
    const { root } = renderScreen();
    const input = {
      name: "Vel Murugan",
      phone: "9123456780",
      skillIds: ["s1"],
    };
    await act(async () => {
      await root
        .findByProps({ testID: "add-technician-sheet" })
        .props.onSubmit(input);
    });
    expect(mockAdd).toHaveBeenCalledWith(input);
  });

  it("lets a rejected invite propagate to the sheet", async () => {
    mockAdd.mockRejectedValueOnce(new Error("already in team"));
    const { root } = renderScreen();
    await expect(
      root.findByProps({ testID: "add-technician-sheet" }).props.onSubmit({
        name: "Vel Murugan",
        phone: "9123456780",
        skillIds: [],
      })
    ).rejects.toThrow("already in team");
  });
});
