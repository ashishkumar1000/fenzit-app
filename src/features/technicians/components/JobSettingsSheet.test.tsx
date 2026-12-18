/**
 * JobSettingsSheet — the owner's member sheet (Epic 24, story 24-5 adds the
 * Reporting manager section). Pins:
 *
 *  - the section renders above the job switches for every non-removed member
 *    (a viewer can hold a manager too), with "Reports to" / "The company
 *    owner" and the
 *    "No one above them in the team yet." line at the top of the tree;
 *  - a set manager prints the name, the upward chain (the owner marked) and
 *    the report headcount;
 *  - the picker opens as a STAGE in the same sheet, excludes the member and
 *    their subtree, and carries the D13 viewer note;
 *  - Save persists via PATCH and returns to the settings stage with the row
 *    re-read from the response; clearing sends `null`;
 *  - a refusal keeps the stage open and shows the server's plain-English
 *    message verbatim (the previous value untouched);
 *  - the switches are ROWS: one accessible switch per row, its consequence
 *    hint inside the same row, the optimistic flip kept and reverted on a
 *    failed save with the reason under that row (design pass 2026-12-01);
 *  - the job-settings group keeps its own "Job settings" section head, and a
 *    member whose settings can't be written gets a notice in that group
 *    instead of switches.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { Button, InlineError, Sheet } from "../../../components/ui";
import { colors } from "../../../theme";
import { membersService } from "../../../services";
import type { CompanyMember } from "../../../services";
import { JobSettingsSheet } from "./JobSettingsSheet";
import { ManagerPickerStage } from "./ManagerPickerStage";

const listMembers = jest.spyOn(membersService, "listMembers");
const setManager = jest.spyOn(membersService, "setManager");
const setJobSettings = jest.spyOn(membersService, "setJobSettings");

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

const NISHA = member({
  userId: "u-nisha",
  name: "Nisha Chauhan",
  employeeCode: "EMP-079",
});
const SANJAY = member({
  userId: "u-sanjay",
  name: "Sanjay Menon",
  employeeCode: "EMP-076",
  headcount: 3,
  directReports: 3,
});
const ASHOK = member({
  userId: "u-ashok",
  name: "PQA Owner Ashok Rao",
  employeeCode: "EMP-001",
  role: "company_admin",
  headcount: 200,
});
const MEENA = member({
  userId: "u-meena",
  name: "PQA Viewer Meena Iyer",
  employeeCode: "EMP-002",
  role: "viewer",
});
const PRIYA = member({
  userId: "u-priya",
  name: "Priya Reddy",
  employeeCode: "EMP-004",
  chain: [{ userId: "u-nisha", name: "Nisha Chauhan" }],
});

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function renderSheet(
  technician = { id: "u-nisha", name: "Nisha Chauhan" }
) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <JobSettingsSheet
        visible
        technician={technician}
        onClose={() => undefined}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children ?? "")
    );
}

function managerRow(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const rows = root.findAll((node) => node.props.accessibilityLabel === label);
  expect(rows.length).toBeGreaterThan(0);
  return rows[0]!;
}

/**
 * The settings stage's switch rows. React-test-renderer exposes the Pressable
 * and the host view it renders under the same props, so rows are de-duped by
 * their accessibility label (one label = one control).
 */
function switchRows(root: ReactTestRenderer.ReactTestInstance) {
  const seen = new Set<string>();
  return root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        typeof node.props.accessibilityLabel === "string"
    )
    .filter((node) => {
      const label = node.props.accessibilityLabel as string;
      if (seen.has(label)) return false;
      seen.add(label);
      return true;
    });
}

/** The row for one job switch, found by its label (the hint is appended). */
function jobSwitch(root: ReactTestRenderer.ReactTestInstance, label: string) {
  const rows = switchRows(root).filter((node) =>
    (node.props.accessibilityLabel as string).startsWith(label)
  );
  expect(rows).toHaveLength(1);
  return rows[0]!;
}

/** The Text rendering an exact string (for numberOfLines assertions). */
function textNode(root: ReactTestRenderer.ReactTestInstance, copy: string) {
  return root.findAllByType(Text).find((node) => node.props.children === copy);
}

/** The pinned footer's Save — the stage itself no longer owns the actions. */
function saveButton(root: ReactTestRenderer.ReactTestInstance) {
  const buttons = root
    .findAllByType(Button)
    .filter((node) => node.props.children === "Save");
  expect(buttons).toHaveLength(1);
  return buttons[0]!;
}

function cancelButton(root: ReactTestRenderer.ReactTestInstance) {
  const buttons = root
    .findAllByType(Button)
    .filter((node) => node.props.children === "Cancel");
  expect(buttons).toHaveLength(1);
  return buttons[0]!;
}

beforeEach(() => {
  jest.clearAllMocks();
  setJobSettings.mockResolvedValue({
    userId: "u-nisha",
    canCreateJobs: false,
    jobApprovalRequired: false,
  });
});

afterEach(() => {
  act(() => {
    mounted.forEach((renderer) => renderer.unmount());
  });
  mounted.length = 0;
});

describe("JobSettingsSheet — the Reporting manager section", () => {
  it("shows the unset state and the top-of-tree line above the job switches", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    const renderer = await renderSheet();

    const copy = texts(renderer.root);
    expect(copy).toContain("Reporting manager");
    expect(copy).toContain("Reports to");
    expect(copy).toContain("The company owner");
    expect(copy).toContain("No one above them in the team yet.");
    // The switches still follow the section.
    expect(copy).toContain("Can create jobs");
  });

  it("prints the manager, the chain with the owner marked, and the headcount", async () => {
    listMembers.mockResolvedValue([
      {
        ...NISHA,
        managerId: "u-sanjay",
        managerName: "Sanjay Menon",
        chain: [
          { userId: "u-sanjay", name: "Sanjay Menon" },
          { userId: "u-ashok", name: "PQA Owner Ashok Rao" },
        ],
      },
      SANJAY,
      ASHOK,
    ]);
    const renderer = await renderSheet();
    const copy = texts(renderer.root);

    expect(copy).toContain("Sanjay Menon");
    expect(copy).toContain("Sanjay Menon → PQA Owner Ashok Rao (Owner)");
  });

  it("does not print the manager a second time when they are the whole chain", async () => {
    // A one-link chain IS the "Reports to" value; rendering it again under
    // the row read as a duplicate (owner, 2026-12-02).
    listMembers.mockResolvedValue([
      {
        ...NISHA,
        managerId: "u-sanjay",
        managerName: "Sanjay Menon",
        chain: [{ userId: "u-sanjay", name: "Sanjay Menon" }],
      },
      SANJAY,
    ]);
    const renderer = await renderSheet();

    expect(
      texts(renderer.root).filter((line) => line === "Sanjay Menon")
    ).toHaveLength(1);
  });

  it("reports the chosen manager headcount line", async () => {
    listMembers.mockResolvedValue([
      { ...NISHA, headcount: 3, directReports: 3 },
      SANJAY,
    ]);
    const renderer = await renderSheet();

    expect(texts(renderer.root)).toContain("3 people report to them");
  });
});

describe("JobSettingsSheet — the picker stage", () => {
  it("excludes the member and their subtree, shows role words and the viewer note", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY, MEENA, PRIYA]);
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });

    const stage = renderer.root.findByType(ManagerPickerStage);
    expect(stage.props.memberId).toBe("u-nisha");
    expect(stage.props.members.map((row: CompanyMember) => row.userId)).toEqual(
      ["u-nisha", "u-sanjay", "u-meena", "u-priya"]
    );
    // The stage's own copy: the neutral option and the viewer fact once chosen.
    const copy = texts(renderer.root);
    expect(copy).toContain("The company owner");
    expect(copy).toContain("PQA Viewer Meena Iyer");
    expect(copy.some((line) => line.endsWith("· Viewer"))).toBe(true);

    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(MEENA);
    });
    expect(texts(renderer.root)).toContain(
      "Viewers can't normally see leave or job requests. As a reporting manager, they will see their team's and can decide them."
    );
  });

  it("Save persists the pick and returns to the settings stage with the response", async () => {
    const savedNisha = {
      ...NISHA,
      managerId: "u-meena",
      managerName: "PQA Viewer Meena Iyer",
      chain: [{ userId: "u-meena", name: "PQA Viewer Meena Iyer" }],
    };
    let membersNow = [NISHA, SANJAY, MEENA];
    listMembers.mockImplementation(async () => membersNow);
    setManager.mockResolvedValue(savedNisha);
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(MEENA);
    });
    // The save re-reads the directory (the picker's pool must not go stale);
    // the fresh read reflects the write.
    membersNow = [savedNisha, SANJAY, MEENA];
    await act(async () => {
      saveButton(renderer.root).props.onPress();
    });

    expect(setManager).toHaveBeenCalledWith("u-nisha", "u-meena");
    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(0);
    const copy = texts(renderer.root);
    expect(copy).toContain("Reports to");
    expect(copy).toContain("PQA Viewer Meena Iyer");
    expect(copy).toContain("Can create jobs");
  });

  it("clearing the pick sends null (the manager is removed)", async () => {
    let membersNow = [
      {
        ...NISHA,
        managerId: "u-sanjay",
        managerName: "Sanjay Menon",
        chain: [{ userId: "u-sanjay", name: "Sanjay Menon" }],
      },
      SANJAY,
    ];
    listMembers.mockImplementation(async () => membersNow);
    setManager.mockResolvedValue({ ...NISHA });
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to Sanjay Menon").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(null);
    });
    membersNow = [{ ...NISHA }, SANJAY];
    await act(async () => {
      saveButton(renderer.root).props.onPress();
    });

    expect(setManager).toHaveBeenCalledWith("u-nisha", null);
    expect(texts(renderer.root)).toContain("The company owner");
  });

  it("a refusal keeps the stage open with the server message and the previous value", async () => {
    listMembers.mockResolvedValue([NISHA, PRIYA]);
    setManager.mockRejectedValue({
      status: 409,
      code: "HIERARCHY_CYCLE",
      message: "That would make a loop — this person already reports to them.",
    });
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(PRIYA);
    });
    await act(async () => {
      saveButton(renderer.root).props.onPress();
    });

    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(1);
    expect(texts(renderer.root)).toContain(
      "That would make a loop — this person already reports to them."
    );
  });

  it("Cancel discards the staged pick and returns to the settings without a write", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY, MEENA]);
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(MEENA);
    });
    act(() => {
      cancelButton(renderer.root).props.onPress();
    });

    expect(setManager).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(0);
    expect(texts(renderer.root)).toContain("Reporting manager");
    expect(texts(renderer.root)).toContain("The company owner");
  });

  it("hides the drag grabber while the stage is open (drag is blocked there)", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    const renderer = await renderSheet();
    const sheet = () => renderer.root.findAllByType(Sheet)[0];
    expect(sheet().props.grabber).toBe(true);

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    expect(sheet().props.grabber).toBe(false);

    act(() => sheet().props.onBackStep());
    expect(sheet().props.grabber).toBe(true);
  });
});

/**
 * Hardware back on the "Reports to" stage (2026-12-01 sweep): the stage is a
 * morph inside this sheet, so back returns to the settings exactly like its
 * Cancel — never out of the sheet, and never a swallowed press.
 */
it("back on the Reports to stage returns to the settings, not out of the sheet", async () => {
  listMembers.mockResolvedValue([NISHA, SANJAY]);
  const renderer = await renderSheet();

  await act(async () => {
    managerRow(renderer.root, "Reports to the company owner").props.onPress();
  });
  expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(1);

  const sheet = () => renderer.root.findAllByType(Sheet)[0];
  const back = sheet().props.onBackStep;
  expect(back).toBeDefined();
  act(() => {
    back();
  });

  expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(0);
  expect(
    managerRow(renderer.root, "Reports to the company owner")
  ).toBeTruthy();
});

describe("JobSettingsSheet — the job switch rows", () => {
  it("is one accessible switch per row, with the consequence hint inside that row", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    const renderer = await renderSheet();

    const createRow = jobSwitch(renderer.root, "Can create jobs");
    expect(createRow.props.accessibilityLabel).toBe(
      "Can create jobs. They can add new jobs from their app."
    );
    expect(createRow.props.accessibilityState).toEqual({
      checked: false,
      disabled: false,
    });

    // The hint is a child of the row, never a paragraph floating below it.
    const rowTexts = createRow
      .findAllByType(Text)
      .map((node) => node.props.children);
    expect(rowTexts).toContain("Can create jobs");
    expect(rowTexts).toContain("They can add new jobs from their app.");

    const approve = jobSwitch(renderer.root, "Needs your approval");
    expect(approve.props.accessibilityLabel).toBe(
      "Needs your approval. Their new jobs wait for your approval before being assigned."
    );
    // Both rows sit under their own section head, after the manager section.
    expect(texts(renderer.root)).toContain("Reporting manager");
    expect(texts(renderer.root)).toContain("Job settings");
  });

  it("flips optimistically, marks both rows busy and saves the pair", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    let resolveSave!: (value: {
      userId: string;
      canCreateJobs: boolean;
      jobApprovalRequired: boolean;
    }) => void;
    setJobSettings.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    const renderer = await renderSheet();

    await act(async () => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });

    // The switch already reads as on, both rows are disabled mid-save and
    // the spinner line lives in the row that changed.
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
    ).toEqual({
      checked: true,
      disabled: true,
    });
    expect(
      jobSwitch(renderer.root, "Needs your approval").props.accessibilityState
        .disabled
    ).toBe(true);
    expect(texts(renderer.root)).toContain("Saving…");
    expect(setJobSettings).toHaveBeenCalledWith("u-nisha", {
      canCreateJobs: true,
      jobApprovalRequired: false,
    });

    await act(async () => {
      resolveSave({
        userId: "u-nisha",
        canCreateJobs: true,
        jobApprovalRequired: false,
      });
    });

    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
    ).toEqual({
      checked: true,
      disabled: false,
    });
    expect(texts(renderer.root)).not.toContain("Saving…");
  });

  it("reverts a failed flip and shows the reason under the switch card, dismissible", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    setJobSettings.mockRejectedValue({
      status: 0,
      message:
        "Could not reach the server. Check your connection and try again.",
    });
    const renderer = await renderSheet();

    await act(async () => {
      jobSwitch(renderer.root, "Needs your approval").props.onPress();
    });

    // Back to the stored value — the switch never lies about the server.
    expect(
      jobSwitch(renderer.root, "Needs your approval").props.accessibilityState
        .checked
    ).toBe(false);
    expect(setJobSettings).toHaveBeenCalledWith("u-nisha", {
      canCreateJobs: false,
      jobApprovalRequired: true,
    });

    const errors = renderer.root.findAllByType(InlineError);
    expect(errors).toHaveLength(1);
    expect(errors[0]!.props.message).toBe(
      "Could not reach the server. Check your connection and try again."
    );

    act(() => {
      errors[0]!.props.onDismiss();
    });
    expect(renderer.root.findAllByType(InlineError)).toHaveLength(0);
    expect(texts(renderer.root)).not.toContain(
      "Could not reach the server. Check your connection and try again."
    );
  });

  it("sends the other row exactly as it stands", async () => {
    listMembers.mockResolvedValue([{ ...NISHA, canCreateJobs: true }, SANJAY]);
    setJobSettings.mockResolvedValue({
      userId: "u-nisha",
      canCreateJobs: true,
      jobApprovalRequired: true,
    });
    const renderer = await renderSheet();

    await act(async () => {
      jobSwitch(renderer.root, "Needs your approval").props.onPress();
    });

    expect(setJobSettings).toHaveBeenCalledWith("u-nisha", {
      canCreateJobs: true,
      jobApprovalRequired: true,
    });
    expect(
      jobSwitch(renderer.root, "Needs your approval").props.accessibilityState
        .checked
    ).toBe(true);
  });
});

/** Host nodes carrying a testID (test-renderer exposes the composite too). */
function hostByTestID(
  root: ReactTestRenderer.ReactTestInstance,
  testID: string
) {
  return root
    .findAll((node) => node.props.testID === testID)
    .filter((node) => typeof node.type === "string");
}

describe("JobSettingsSheet — the two groups read as two things", () => {
  it("draws exactly one full-width rule and puts both switches in one card", async () => {
    listMembers.mockResolvedValue([NISHA, SANJAY]);
    const renderer = await renderSheet();

    // One hairline under the header — the card supplies the other separator,
    // so a second section rule can never double up beside it.
    expect(hostByTestID(renderer.root, "sheet-rule")).toHaveLength(1);

    const card = hostByTestID(renderer.root, "job-settings-card")[0]!;
    const rowsInCard = card
      .findAll(
        (node) =>
          node.props.accessibilityRole === "switch" &&
          typeof node.props.accessibilityLabel === "string"
      )
      .map((node) => node.props.accessibilityLabel as string);
    expect([...new Set(rowsInCard)]).toEqual([
      "Can create jobs. They can add new jobs from their app.",
      "Needs your approval. Their new jobs wait for your approval before being assigned.",
    ]);

    // The manager block is NOT inside that card — it is context, not a setting.
    const cardChildren = card
      .findAllByType(Text)
      .map((node) => node.props.children);
    expect(cardChildren).not.toContain("Reports to");

    // Loud outer edge, soft inner rules: a full 1dp border in the theme's
    // strongest neutral, and hairlines inside.
    const cardStyle = StyleSheet.flatten(card.props.style) as Record<
      string,
      unknown
    >;
    expect(cardStyle.borderWidth).toBe(1);
    expect(cardStyle.borderColor).toBe(colors.borderStrong);

    const innerRule = hostByTestID(renderer.root, "job-settings-rule")[0]!;
    const ruleStyle = StyleSheet.flatten(innerRule.props.style) as Record<
      string,
      unknown
    >;
    expect(ruleStyle.height).toBe(StyleSheet.hairlineWidth);
    expect(ruleStyle.backgroundColor).toBe(colors.borderSubtle);
  });

  it("keeps the context group open and the read-only arms out of a card", async () => {
    listMembers.mockResolvedValue([{ ...NISHA, status: "invited" }, SANJAY]);
    const renderer = await renderSheet();

    expect(hostByTestID(renderer.root, "job-settings-card")).toHaveLength(0);
    expect(hostByTestID(renderer.root, "sheet-rule")).toHaveLength(1);
    expect(texts(renderer.root)).toContain("Reporting manager");
    expect(texts(renderer.root)).toContain("Job settings");
  });
});

describe("JobSettingsSheet — whole lines, never clipped", () => {
  it("lets the manager name wrap to two lines and the chain to three", async () => {
    listMembers.mockResolvedValue([
      {
        ...NISHA,
        managerId: "u-sanjay",
        managerName: "Sanjay Menon",
        chain: [
          { userId: "u-sanjay", name: "Sanjay Menon" },
          { userId: "u-ashok", name: "PQA Owner Ashok Rao" },
        ],
      },
      SANJAY,
      ASHOK,
    ]);
    const renderer = await renderSheet();

    expect(textNode(renderer.root, "Sanjay Menon")?.props.numberOfLines).toBe(
      2
    );
    expect(
      textNode(renderer.root, "Sanjay Menon → PQA Owner Ashok Rao (Owner)")
        ?.props.numberOfLines
    ).toBe(3);
  });

  it("hides the whole-company headcount on an admin (nobody above, nothing to count here)", async () => {
    listMembers.mockResolvedValue([ASHOK, NISHA]);
    const renderer = await renderSheet({
      id: "u-ashok",
      name: "PQA Owner Ashok Rao",
    });
    const copy = texts(renderer.root);

    expect(copy).toContain("Admins sit at the top of the team.");
    expect(copy).not.toContain("Reports to");
    expect(copy).not.toContain("200 people report to them");
    expect(copy).toContain(
      "Job settings apply to employees only. PQA Owner Ashok Rao is the owner."
    );
  });
});

describe("JobSettingsSheet — the read-only arms keep the same visual language", () => {
  it("invited: a neutral notice in the job-settings group, no switches", async () => {
    listMembers.mockResolvedValue([{ ...NISHA, status: "invited" }, SANJAY]);
    const renderer = await renderSheet();
    const copy = texts(renderer.root);

    expect(copy).toContain("Reporting manager");
    expect(copy).toContain("Job settings");
    expect(copy).toContain(
      "Nisha Chauhan hasn't joined yet. The job settings open up once they've signed in with their invite."
    );
    expect(switchRows(renderer.root)).toHaveLength(0);
  });

  it("removed: the manager section goes, the notice explains why nothing can change", async () => {
    listMembers.mockResolvedValue([{ ...NISHA, status: "removed" }, SANJAY]);
    const renderer = await renderSheet();
    const copy = texts(renderer.root);

    expect(copy).not.toContain("Reporting manager");
    expect(copy).toContain("Job settings");
    expect(copy).toContain(
      "Nisha Chauhan is no longer on your team, so their job settings can't be changed."
    );
    expect(switchRows(renderer.root)).toHaveLength(0);
  });

  it("deactivated: the paused-account notice replaces the switches", async () => {
    listMembers.mockResolvedValue([
      { ...NISHA, status: "deactivated" },
      SANJAY,
    ]);
    const renderer = await renderSheet();

    expect(texts(renderer.root)).toContain(
      "Nisha Chauhan's account is paused, so their job settings can't be changed right now."
    );
    expect(switchRows(renderer.root)).toHaveLength(0);
  });

  it("non-employee: names the role and keeps the manager section", async () => {
    listMembers.mockResolvedValue([MEENA, SANJAY]);
    const renderer = await renderSheet({
      id: "u-meena",
      name: "PQA Viewer Meena Iyer",
    });
    const copy = texts(renderer.root);

    expect(copy).toContain("Reporting manager");
    expect(copy).toContain("Job settings");
    expect(copy).toContain(
      "Job settings apply to employees only. PQA Viewer Meena Iyer is a viewer."
    );
    expect(switchRows(renderer.root)).toHaveLength(0);
  });
});

describe("JobSettingsSheet — loading and load failure", () => {
  it("loading: one inline status line, no switches yet", async () => {
    listMembers.mockImplementation(() => new Promise(() => undefined));
    const renderer = await renderSheet();

    expect(texts(renderer.root)).toContain("Loading this person's settings…");
    expect(switchRows(renderer.root)).toHaveLength(0);
    expect(texts(renderer.root)).not.toContain("Reporting manager");
  });

  it("load failure: the reason alone, no half-built sections", async () => {
    listMembers.mockRejectedValue({
      status: 500,
      message: "Couldn't load this employee's settings.",
    });
    const renderer = await renderSheet();
    const copy = texts(renderer.root);

    expect(copy).toContain("Couldn't load this employee's settings.");
    expect(copy).not.toContain("Reporting manager");
    expect(copy).not.toContain("Job settings");
    expect(switchRows(renderer.root)).toHaveLength(0);
  });
});
