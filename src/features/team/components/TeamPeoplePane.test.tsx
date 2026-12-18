/**
 * TeamPeoplePane — the People segment's directory (Epic 24, 24-5): every
 * status carries its badge word exactly once, the caption explains why an
 * inactive row cannot be picked, and the apply action exists only for an
 * employee manager.
 */
import { act, create } from "react-test-renderer";
import type ReactTestRenderer from "react-test-renderer";
import { Text } from "react-native";
import { Button } from "../../../components/ui";
import type { TeamSummary } from "../../../services";
import { TeamPeoplePane } from "./TeamPeoplePane";

const team: TeamSummary = {
  managerId: "u-owner",
  managerName: "PQA Owner Ashok Rao",
  chain: [],
  headcount: 3,
  directReports: 3,
  members: [
    {
      userId: "u-riya",
      name: "Riya Nair",
      employeeCode: "EMP-004",
      status: "active",
      avatarUrl: null,
    },
    {
      userId: "u-dee",
      name: "Deepa Rao",
      employeeCode: "EMP-005",
      status: "invited",
      avatarUrl: null,
    },
    {
      userId: "u-amit",
      name: "Amit Shah",
      employeeCode: "EMP-006",
      status: "deactivated",
      avatarUrl: null,
    },
  ],
};

function texts(renderer: ReactTestRenderer.ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children)
    );
}

async function renderPane(
  canApply: boolean,
  onApplyFor = jest.fn(),
  teamData: TeamSummary | null = team
): Promise<ReactTestRenderer.ReactTestRenderer> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <TeamPeoplePane
        team={teamData ?? undefined}
        canApply={canApply}
        onApplyFor={onApplyFor}
      />
    );
  });
  return renderer;
}

it("prints each status word once, with the explanation in the caption", async () => {
  const renderer = await renderPane(true);
  const copy = texts(renderer);

  // `EXPERIENCE` wants a badge on every row — never the word twice: the
  // badge owns the status word, the caption owns the explanation.
  expect(copy.filter((line) => line === "Active")).toHaveLength(1);
  expect(copy).toContain("Invited");
  expect(copy.some((line) => line.includes("Not joined yet"))).toBe(true);
  expect(copy).toContain("Deactivated");
  expect(copy.some((line) => line.includes("No longer active"))).toBe(true);
  // The status word is not repeated in the caption line.
  expect(copy).toContain("EMP-004");
  expect(copy).not.toContain("EMP-004 · Active");
});

it("an employee manager gets the apply action and pickable active rows only", async () => {
  const onApplyFor = jest.fn();
  const renderer = await renderPane(true, onApplyFor);

  const apply = renderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Apply for leave");
  expect(apply).toBeDefined();

  const rows = renderer.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      String(node.props.accessibilityLabel ?? "").startsWith(
        "Apply for leave for"
      )
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].props.accessibilityLabel).toBe(
    "Apply for leave for Riya Nair"
  );

  await act(async () => {
    rows[0].props.onPress();
  });
  expect(onApplyFor).toHaveBeenCalledWith(team.members![0]);
});

it("a viewer manager sees no apply action and no pickable rows", async () => {
  const renderer = await renderPane(false);

  expect(
    renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Apply for leave")
  ).toBeUndefined();
  expect(
    renderer.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          "Apply for leave for"
        )
    )
  ).toHaveLength(0);
});

it("empty and missing teams show the honest empty line", async () => {
  const empty = await renderPane(true, jest.fn(), {
    ...team,
    members: [],
  });
  expect(texts(empty)).toContain(
    "No one in your team can be listed right now."
  );

  const missing = await renderPane(true, jest.fn(), null);
  expect(texts(missing)).toContain(
    "No one in your team can be listed right now."
  );
});

it("labels removed and unknown statuses honestly and still lists them", async () => {
  const customTeam: TeamSummary = {
    ...team,
    members: [
      {
        userId: "u-removed",
        name: "Zed",
        employeeCode: "EMP-009",
        status: "removed",
        avatarUrl: null,
      },
      {
        userId: "u-future",
        name: "Ana",
        employeeCode: "EMP-010",
        status: "suspended",
        avatarUrl: null,
      },
    ],
  };
  const renderer = await renderPane(false, jest.fn(), customTeam);
  const copy = texts(renderer);

  expect(copy).toContain("Deactivated");
  expect(copy).toContain("EMP-009 · No longer active");
  expect(copy).toContain("Not active");
  // The unknown status is never mislabelled as deactivated.
  expect(copy).toContain("EMP-010");
  expect(copy).not.toContain("EMP-010 · No longer active");
});

it("removed and unknown statuses are not pickable rows even when canApply is true", async () => {
  const customTeam: TeamSummary = {
    ...team,
    members: [
      {
        userId: "u-removed",
        name: "Zed",
        employeeCode: "EMP-009",
        status: "removed",
        avatarUrl: null,
      },
      {
        userId: "u-future",
        name: "Ana",
        employeeCode: "EMP-010",
        status: "unknown_status",
        avatarUrl: null,
      },
    ],
  };
  const onApplyFor = jest.fn();
  const renderer = await renderPane(true, onApplyFor, customTeam);

  expect(
    renderer.root
      .findAllByType(Button)
      .find((button) => button.props.children === "Apply for leave")
  ).toBeDefined();
  expect(
    renderer.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        String(node.props.accessibilityLabel ?? "").startsWith(
          "Apply for leave for"
        )
    )
  ).toHaveLength(0);
  expect(onApplyFor).not.toHaveBeenCalled();
});

it("falls back to neutral member copy and still offers the pickable row", async () => {
  const onApplyFor = jest.fn();
  const namelessMember = {
    userId: "u-noname",
    name: null as unknown as string,
    employeeCode: null as unknown as string,
    status: "active",
    avatarUrl: "https://cdn.example/avatar.png",
  };
  const customTeam: TeamSummary = {
    ...team,
    members: [
      namelessMember,
      {
        userId: "u-zed",
        name: "Zed",
        employeeCode: "EMP-009",
        status: "active",
        avatarUrl: null,
      },
    ],
  };
  const renderer = await renderPane(true, onApplyFor, customTeam);
  const copy = texts(renderer);
  expect(copy).toContain("Team member");
  // null names sort first (treated as empty string).
  const pickable = renderer.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      String(node.props.accessibilityLabel ?? "").startsWith(
        "Apply for leave for"
      )
  );
  expect(pickable.map((node) => node.props.accessibilityLabel)).toEqual([
    "Apply for leave for this person",
    "Apply for leave for Zed",
  ]);

  await act(async () => {
    pickable[0].props.onPress();
  });
  expect(onApplyFor).toHaveBeenCalledWith(namelessMember);
});

it("the Apply for leave button asks the host to open the person picker", async () => {
  const onApplyFor = jest.fn();
  const renderer = await renderPane(true, onApplyFor);
  const apply = renderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Apply for leave");
  expect(apply).toBeDefined();
  act(() => {
    apply!.props.onPress();
  });
  expect(onApplyFor).toHaveBeenCalledWith(null);
});

it("the pickable row style responds to pressed feedback", async () => {
  const renderer = await renderPane(true);
  const pressable = renderer.root.findAll(
    (node) =>
      typeof node.props.style === "function" &&
      node.props.accessibilityLabel === "Apply for leave for Riya Nair"
  )[0];
  expect(pressable).toBeDefined();
  expect(pressable.props.style({ pressed: true })[0]).not.toBeNull();
  expect(pressable.props.style({ pressed: false })[0]).toBeNull();
});
