/**
 * ManagerPickerStage — error state, search fallbacks, blank-name/employee
 * code rendering, the default-owner row's press, and viewer-note presence.
 */
import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Text } from "react-native";
import { InlineError } from "../../../components/ui";
import type { CompanyMember } from "../../../services";
import { roleWord } from "../../team/teamModel";
import { ManagerPickerStage } from "./ManagerPickerStage";

function member(
  overrides: Partial<CompanyMember> & { userId: string; name: string }
): CompanyMember {
  return {
    countryCode: "+91",
    phoneNumber: "7700000000",
    employeeCode: "EMP-000",
    role: "employee",
    status: "active",
    createdAt: "2026-11-20T00:00:00Z",
    avatarUrl: null,
    canCreateJobs: false,
    jobApprovalRequired: false,
    managerId: null,
    managerName: null,
    chain: [],
    headcount: 0,
    directReports: 0,
    ...overrides,
  };
}

const MEENA = member({
  userId: "u-meena",
  name: "Meena Iyer",
  role: "viewer",
});
const SANJAY = member({
  userId: "u-sanjay",
  name: "Sanjay Menon",
  employeeCode: "EMP-077",
});

function render(
  overrides: Partial<React.ComponentProps<typeof ManagerPickerStage>> = {}
) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ManagerPickerStage
        members={[MEENA, SANJAY]}
        loading={false}
        loadError={null}
        onRetry={jest.fn()}
        memberId={null}
        selected={null}
        onSelect={jest.fn()}
        {...overrides}
      />
    );
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children ?? "")
    );
}

function search(renderer: ReactTestRenderer, query: string) {
  const input = renderer.root.findAll(
    (node) =>
      node.props.label === "Search your team" &&
      typeof node.props.onChangeText === "function"
  )[0]!;
  act(() => input.props.onChangeText(query));
}

function radioRows(renderer: ReactTestRenderer) {
  const seen = new Set<string>();
  return renderer.root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "radio" &&
        typeof node.props.accessibilityLabel === "string"
    )
    .filter((node) => {
      const label = node.props.accessibilityLabel as string;
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });
}

describe("ManagerPickerStage", () => {
  it("shows the load error and Retry calls onRetry", () => {
    const onRetry = jest.fn();
    const renderer = render({
      loadError: "Team list down",
      onRetry,
    });
    expect(renderer.root.findAllByType(InlineError)[0]!.props.message).toBe(
      "Team list down"
    );
    // Find the Retry button by walking from its label.
    const retryLabel = renderer.root
      .findAllByType(Text)
      .find((node) => node.props.children === "Retry")!;
    let node: ReactTestInstance | null = retryLabel;
    while (node && typeof node.props.onPress !== "function") node = node.parent;
    expect(node).not.toBeNull();
    act(() => node!.props.onPress());
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows Loading your team… while loading", () => {
    const renderer = render({ loading: true });
    expect(texts(renderer)).toContain("Loading your team…");
  });

  it("default row calls onSelect(null) and shows no viewer note for an employee selection", () => {
    const onSelect = jest.fn();
    const renderer = render({ selected: SANJAY, onSelect });
    const ownerRow = radioRows(renderer).find((row) =>
      row.props.accessibilityLabel.startsWith("The company owner")
    )!;
    expect(ownerRow.props.accessibilityState).toEqual({ checked: false });
    act(() => ownerRow.props.onPress());
    expect(onSelect).toHaveBeenLastCalledWith(null);
    // Sanjay is an employee (not a viewer), so no viewer note appears.
    expect(texts(renderer)).not.toContain(
      "Viewers can't normally see leave or job requests."
    );
  });

  it("marks the non-null selection radio checked and shows the viewer note", () => {
    const renderer = render({ selected: MEENA });
    const meenaRow = radioRows(renderer).find((row) =>
      row.props.accessibilityLabel.startsWith("Meena Iyer")
    )!;
    expect(meenaRow.props.accessibilityState).toEqual({ checked: true });
    expect(texts(renderer).join(" ")).toContain(
      "Viewers can't normally see leave or job requests."
    );
  });

  it("uses Team member for a blank name and omits the code prefix when absent", () => {
    const blank = member({
      userId: "u-blank",
      name: "   ",
      employeeCode: "",
      phoneNumber: "9111111111",
    });
    const renderer = render({ members: [blank] });
    const row = radioRows(renderer).find(
      (node) => node.props.accessibilityLabel === "Team member, Employee"
    );
    expect(row).toBeDefined();
    expect(texts(renderer)).toContain("Team member");
    expect(texts(renderer).join(" | ")).not.toContain(" · Employee");
  });

  it("matches search on phone, code and name and sorts by name with blank names last-safe", () => {
    const blank = member({
      userId: "u-a",
      name: "   ",
      employeeCode: "EMP-999",
      phoneNumber: "9111111111",
    });
    const zed = member({
      userId: "u-z",
      name: "Zed",
      employeeCode: "EMP-002",
      phoneNumber: "9222222222",
    });
    const renderer = render({
      members: [zed, blank],
    });

    // Sorted by name, with the blank name sorting safely before Zed.
    expect(
      radioRows(renderer).map((row) => row.props.accessibilityLabel)
    ).toEqual([
      "The company owner, default when nobody else is picked",
      "Team member, EMP-999 · Employee",
      "Zed, EMP-002 · Employee",
    ]);

    search(renderer, "9111111111");
    expect(
      radioRows(renderer).map((row) => row.props.accessibilityLabel)
    ).toContain("Team member, EMP-999 · Employee");
    expect(
      radioRows(renderer).some((row) =>
        String(row.props.accessibilityLabel).startsWith("Zed")
      )
    ).toBe(false);

    search(renderer, "EMP-002");
    expect(
      radioRows(renderer).some((row) =>
        String(row.props.accessibilityLabel).startsWith("Zed")
      )
    ).toBe(true);

    search(renderer, "zed");
    expect(
      radioRows(renderer).some((row) =>
        String(row.props.accessibilityLabel).startsWith("Zed")
      )
    ).toBe(true);
    expect(
      radioRows(renderer).some((row) =>
        String(row.props.accessibilityLabel).startsWith("Team member")
      )
    ).toBe(false);

    search(renderer, "zzz-nope");
    expect(texts(renderer)).toContain("No one matches that search.");
  });

  it("says No one can be picked right now when the roster is empty", () => {
    const renderer = render({ members: [] });
    expect(texts(renderer)).toContain("No one can be picked right now.");
  });

  it("uses roleWord for an unknown role fallback", () => {
    const unknown = member({
      userId: "u-unknown",
      name: "Guest User",
      employeeCode: "EMP-500",
      role: "guest" as never,
    });
    const renderer = render({ members: [unknown] });
    expect(
      texts(renderer).some((line) =>
        line.includes(`EMP-500 · ${roleWord("guest" as never)}`)
      )
    ).toBe(true);
  });
});
