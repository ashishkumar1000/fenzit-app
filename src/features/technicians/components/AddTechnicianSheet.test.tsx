/**
 * AddTechnicianSheet wiring tests.
 *
 * 1. Skill picker (story 5.1 review follow-up): the sheet must load from the
 *    shared `useSkills` store when it opens — never run a private fetch — and
 *    must not fetch while closed.
 *
 * 2. Submit contract (inline-add review follow-up): the sheet owns the
 *    submit UX — a resolved `onSubmit` closes and resets the form, a
 *    rejected one maps the error to copy and stays open. No screen suite
 *    exercises this path (both consumers stub the sheet), so this suite is
 *    the only place the real `handleSubmit` runs.
 */
jest.mock("../../skills", () => ({
  loadSkills: jest.fn().mockResolvedValue(undefined),
  useSkills: jest.fn(),
}));

import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button, Input, MultiSelect, Sheet } from "../../../components/ui";
import { loadSkills, useSkills } from "../../skills";
import { membersService } from "../../../services";
import type { CompanyMember } from "../../../services";
import { ManagerPickerStage } from "./ManagerPickerStage";
import { AddTechnicianSheet } from "./AddTechnicianSheet";

const loadSkillsMock = loadSkills as jest.Mock;
const useSkillsMock = useSkills as jest.Mock;

function mockStore(overrides: Record<string, unknown> = {}) {
  useSkillsMock.mockReturnValue({
    skills: [],
    isLoading: false,
    error: null,
    ...overrides,
  });
}

type SheetProps = {
  visible?: boolean;
  onClose?: () => void;
  onSubmit?: (input: unknown) => Promise<void>;
};

function renderSheet(props: SheetProps = {}) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <AddTechnicianSheet
        visible={props.visible ?? true}
        onClose={props.onClose ?? (() => {})}
        onSubmit={props.onSubmit ?? (async () => {})}
      />
    );
  });
  return renderer.root;
}

/** The pinned footer's Save — the stage itself no longer owns the actions. */
function saveButton(root: ReactTestRenderer.ReactTestInstance) {
  const buttons = root
    .findAllByType(Button)
    .filter((node) => node.props.children === "Save");
  expect(buttons).toHaveLength(1);
  return buttons[0]!;
}

/** Fills the form through the real inputs so `canSubmit` gates honestly. */
function fillValidForm(root: ReactTestRenderer.ReactTestInstance) {
  const inputs = root.findAllByType(Input);
  act(() => inputs[0].props.onChangeText("Vel Murugan"));
  act(() => inputs[1].props.onChangeText("9123456780"));
  act(() => root.findByType(MultiSelect).props.onChange(["s1"]));
}

beforeEach(() => {
  jest.clearAllMocks();
  mockStore();
});

it("loads skills from the shared store when the sheet opens, not while closed", () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <AddTechnicianSheet
        visible={false}
        onClose={() => {}}
        onSubmit={async () => {}}
      />
    );
  });
  // The sheet stays mounted while hidden — the hook's own first-mount load
  // must be silenced (`autoLoad: false`) or merely rendering Technicians
  // would fire the GET before any sheet is opened.
  expect(useSkillsMock).toHaveBeenCalledWith({ autoLoad: false });
  expect(loadSkillsMock).not.toHaveBeenCalled();

  act(() => {
    renderer.update(
      <AddTechnicianSheet
        visible
        onClose={() => {}}
        onSubmit={async () => {}}
      />
    );
  });
  expect(loadSkillsMock).toHaveBeenCalledTimes(1);

  act(() => {
    renderer.update(
      <AddTechnicianSheet
        visible={false}
        onClose={() => {}}
        onSubmit={async () => {}}
      />
    );
  });
  expect(loadSkillsMock).toHaveBeenCalledTimes(1);
});

it("offers exactly the skills the shared store holds", () => {
  // `pinned` marks the catch-all "Others" skill; these skills are not it.
  const options = [
    { value: "s1", label: "AC repair", pinned: false },
    { value: "s2", label: "Wiring", pinned: false },
  ];
  mockStore({
    skills: [
      { id: "s1", name: "AC repair" },
      { id: "s2", name: "Wiring" },
    ],
  });
  const root = renderSheet({ visible: true });
  const multiSelect = root.findByType(MultiSelect);
  expect(multiSelect.props.options).toEqual(options);
  expect(multiSelect.props.disabled).toBe(false);
});

// --- Submit contract ---------------------------------------------------------

it("closes and resets after a successful submit", async () => {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const onClose = jest.fn();
  const onSubmit = jest.fn().mockResolvedValue(undefined);
  const root = renderSheet({ visible: true, onClose, onSubmit });

  fillValidForm(root);
  const button = root.findByType(Button);
  expect(button.props.disabled).toBe(false);

  await act(async () => {
    button.props.onPress();
  });

  expect(onSubmit).toHaveBeenCalledWith({
    name: "Vel Murugan",
    phone: "9123456780",
    skillIds: ["s1"],
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  // Reset on success — reopening shows a blank form, not the sent values.
  expect(root.findAllByType(Input)[0].props.value).toBe("");
});

it("stays open with the mapped error when the invite fails", async () => {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const onClose = jest.fn();
  const onSubmit = jest
    .fn()
    .mockRejectedValue(
      Object.assign(new Error("conflict"), { code: "ALREADY_IN_TEAM" })
    );
  const root = renderSheet({ visible: true, onClose, onSubmit });

  fillValidForm(root);
  await act(async () => {
    root.findByType(Button).props.onPress();
  });

  expect(onClose).not.toHaveBeenCalled();
  const hasErrorText = root
    .findAllByType(Text)
    .some((t) => t.props.children === "This person is already in your team.");
  expect(hasErrorText).toBe(true);
  // The failed submit must not wipe the form — the owner only fixes what's
  // wrong (the phone), not retypes everything.
  expect(root.findAllByType(Input)[0].props.value).toBe("Vel Murugan");
});

// --- Invite error copy -------------------------------------------------------

/** Submits a valid form whose `onSubmit` rejects with the given error. */
async function submitRejectingWith(err: unknown) {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const onSubmit = jest.fn().mockRejectedValue(err);
  const root = renderSheet({ visible: true, onSubmit });
  fillValidForm(root);
  await act(async () => {
    root.findByType(Button).props.onPress();
  });
  return root;
}

/** Every text node on screen, so a test can assert the exact copy shown. */
function visibleText(root: ReactTestRenderer.ReactTestInstance): unknown[] {
  return root.findAllByType(Text).map((t) => t.props.children);
}

it.each([
  [
    "a number already in another company",
    { code: "DUPLICATE_RESOURCE", message: "x" },
    "This number already belongs to a company.",
  ],
  [
    "a Fenzit staff number",
    { code: "PLATFORM_STAFF_NOT_MEMBER", message: "x" },
    "This number belongs to Fenzit staff and cannot join a company.",
  ],
  [
    "an invalid phone or skill",
    { code: "VALIDATION_ERROR", message: "x" },
    "Check the phone number and skills — one of them looks invalid.",
  ],
  [
    "a caller without invite rights",
    { status: 403, code: "FORBIDDEN", message: "x" },
    "You don't have permission to invite employees.",
  ],
])("shows the right copy for %s", async (_label, err, copy) => {
  const root = await submitRejectingWith(Object.assign(new Error("x"), err));
  expect(visibleText(root)).toContain(copy);
});

it("shows plain copy for an unknown error, never the raw message or code", async () => {
  // Story 21-4 AC5: no screen shows error.message or a raw code.
  const root = await submitRejectingWith(
    Object.assign(new Error("Network request failed"), {
      code: "SOMETHING_NEW",
    })
  );
  expect(visibleText(root)).toContain("Could not send the invite. Try again.");
  expect(visibleText(root)).not.toContain("Network request failed");
  expect(visibleText(root)).not.toContain("SOMETHING_NEW");
});

it("keeps the team message for a same-company duplicate, not the company one", async () => {
  const root = await submitRejectingWith(
    Object.assign(new Error("x"), { code: "ALREADY_IN_TEAM" })
  );
  expect(visibleText(root)).toContain("This person is already in your team.");
  expect(visibleText(root)).not.toContain(
    "This number already belongs to a company."
  );
});

// --- Send invite gating ------------------------------------------------------
// No reason copy is shown under the button (owner request). The button is the
// only signal: off until name and a full 10-digit phone are in; skills optional.

/** The "Send invite" button's disabled flag. */
function sendDisabled(root: ReactTestRenderer.ReactTestInstance): boolean {
  return root.findByType(Button).props.disabled as boolean;
}

it("keeps Send invite off until name and a full phone number are entered", () => {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const root = renderSheet({ visible: true });
  const inputs = root.findAllByType(Input);
  expect(sendDisabled(root)).toBe(true);

  // Name only: phone still missing.
  act(() => inputs[0].props.onChangeText("Vel Murugan"));
  expect(sendDisabled(root)).toBe(true);

  // Name and a full phone: enabled, with no skill chosen (skills are optional).
  act(() => inputs[1].props.onChangeText("9123456780"));
  expect(sendDisabled(root)).toBe(false);
});

it("treats a whitespace-only name as missing, and a 9-digit phone as incomplete", () => {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const root = renderSheet({ visible: true });
  const inputs = root.findAllByType(Input);

  act(() => inputs[0].props.onChangeText("   "));
  act(() => inputs[1].props.onChangeText("9123456780"));
  expect(sendDisabled(root)).toBe(true);

  act(() => inputs[0].props.onChangeText("Vel Murugan"));
  act(() => inputs[1].props.onChangeText("912345678"));
  expect(sendDisabled(root)).toBe(true);
});

it("shows the server error and no reason copy when the invite fails", async () => {
  const root = await submitRejectingWith(
    Object.assign(new Error("x"), { code: "DUPLICATE_RESOURCE" })
  );
  expect(visibleText(root)).toContain(
    "This number already belongs to a company."
  );
  expect(visibleText(root)).not.toContain(
    "Enter the person's name to continue"
  );
});
// --- A stale server error clears on the next edit ----------------------------

it("clears a server error when the name is emptied, and shows the name reason again", async () => {
  const root = await submitRejectingWith(
    Object.assign(new Error("x"), { code: "DUPLICATE_RESOURCE" })
  );
  expect(visibleText(root)).toContain(
    "This number already belongs to a company."
  );

  act(() => root.findAllByType(Input)[0].props.onChangeText(""));
  expect(visibleText(root)).not.toContain(
    "This number already belongs to a company."
  );
  expect(sendDisabled(root)).toBe(true);
});

it("clears a server error when the skills change, and shows the skill reason again", async () => {
  const root = await submitRejectingWith(
    Object.assign(new Error("x"), { code: "VALIDATION_ERROR" })
  );
  expect(visibleText(root)).toContain(
    "Check the phone number and skills — one of them looks invalid."
  );

  act(() => root.findByType(MultiSelect).props.onChange([]));
  expect(visibleText(root)).not.toContain(
    "Check the phone number and skills — one of them looks invalid."
  );
  // Skills are optional, so clearing them keeps Send invite on.
  expect(sendDisabled(root)).toBe(false);
});

it("clears a server error when the phone is edited", async () => {
  const root = await submitRejectingWith(
    Object.assign(new Error("x"), { code: "DUPLICATE_RESOURCE" })
  );
  act(() => root.findAllByType(Input)[1].props.onChangeText("912345678"));
  expect(visibleText(root)).not.toContain(
    "This number already belongs to a company."
  );
  expect(sendDisabled(root)).toBe(true);
});

it("drops an invite error that arrives after the owner changed the form", async () => {
  let rejectInvite!: (err: unknown) => void;
  const onSubmit = jest.fn(
    () => new Promise<void>((_resolve, reject) => (rejectInvite = reject))
  );
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const root = renderSheet({ visible: true, onSubmit });
  fillValidForm(root);

  let pending!: Promise<void>;
  act(() => {
    pending = root.findByType(Button).props.onPress();
  });
  // The owner edits the name while the invite is still running.
  act(() => root.findAllByType(Input)[0].props.onChangeText("Vel M"));
  await act(async () => {
    rejectInvite(Object.assign(new Error("x"), { code: "DUPLICATE_RESOURCE" }));
    await pending;
  });

  // That error describes the old form, so it must not show.
  expect(visibleText(root)).not.toContain(
    "This number already belongs to a company."
  );
});

it("keeps only the digits of the phone, capped at 10, whatever is typed", () => {
  mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  const root = renderSheet({ visible: true });
  act(() =>
    root.findAllByType(Input)[1].props.onChangeText("ab 91234-56780 99")
  );
  expect(root.findAllByType(Input)[1].props.value).toBe("9123456780");
});

it("allows 20 skills and blocks the 21st", () => {
  const skills = Array.from({ length: 21 }, (_, i) => ({
    id: `s${i}`,
    name: `Skill ${i}`,
  }));
  mockStore({ skills });
  const root = renderSheet({ visible: true });
  const inputs = root.findAllByType(Input);
  act(() => inputs[0].props.onChangeText("Vel Murugan"));
  act(() => inputs[1].props.onChangeText("9123456780"));

  act(() =>
    root
      .findByType(MultiSelect)
      .props.onChange(skills.slice(0, 20).map((s) => s.id))
  );
  expect(root.findByType(Button).props.disabled).toBe(false);

  act(() =>
    root.findByType(MultiSelect).props.onChange(skills.map((s) => s.id))
  );
  expect(root.findByType(Button).props.disabled).toBe(true);
});

// --- Epic 24 (24-5): the optional "Reports to" -------------------------------

describe("AddTechnicianSheet — the optional Reports to (24-5)", () => {
  const meena: CompanyMember = {
    userId: "u-meena",
    name: "PQA Viewer Meena Iyer",
    countryCode: "+91",
    phoneNumber: "7700099001",
    employeeCode: "EMP-002",
    role: "viewer",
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
  };

  beforeEach(() => {
    mockStore({ skills: [{ id: "s1", name: "AC repair" }] });
  });

  it("starts unset and omits managerId from the invite when never picked", async () => {
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const root = renderSheet({ visible: true, onSubmit });

    expect(
      root.findAll(
        (n) => n.props.accessibilityLabel === "Reports to the company owner"
      ).length
    ).toBeGreaterThan(0);

    fillValidForm(root);
    await act(async () => {
      root.findByType(Button).props.onPress();
    });

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Vel Murugan",
      phone: "9123456780",
      skillIds: ["s1"],
    });
  });

  it("opens the picker when the row is tapped, loads the directory once, and sends the picked id", async () => {
    const listMembers = jest
      .spyOn(membersService, "listMembers")
      .mockResolvedValue([meena]);
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const root = renderSheet({ visible: true, onSubmit });

    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });
    // The picker stage renders inside the same sheet (no nested native sheet).
    expect(listMembers).toHaveBeenCalledTimes(1);
    const stage = root.findByType(ManagerPickerStage);
    expect(stage.props.memberId).toBeNull();
    expect(stage.props.members).toEqual([meena]);

    act(() => {
      stage.props.onSelect(meena);
    });
    act(() => {
      saveButton(root).props.onPress();
    });

    // Back on the form, with the choice visible.
    expect(
      root.findAllByProps({
        accessibilityLabel: "Reports to PQA Viewer Meena Iyer",
      }).length
    ).toBeGreaterThan(0);

    fillValidForm(root);
    await act(async () => {
      root.findByType(Button).props.onPress();
    });

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Vel Murugan",
      phone: "9123456780",
      skillIds: ["s1"],
      managerId: "u-meena",
    });
  });

  it("a cleared pick sends no managerId (never null on the wire)", async () => {
    jest.spyOn(membersService, "listMembers").mockResolvedValue([meena]);
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    const root = renderSheet({ visible: true, onSubmit });

    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });
    act(() => {
      root.findByType(ManagerPickerStage).props.onSelect(meena);
    });
    act(() => {
      saveButton(root).props.onPress();
    });
    act(() => {
      root
        .findAllByProps({
          accessibilityLabel: "Reports to PQA Viewer Meena Iyer",
        })[0]!
        .props.onPress();
    });
    act(() => {
      root.findByType(ManagerPickerStage).props.onSelect(null);
    });
    act(() => {
      saveButton(root).props.onPress();
    });

    fillValidForm(root);
    await act(async () => {
      root.findByType(Button).props.onPress();
    });

    expect(onSubmit).toHaveBeenCalledWith({
      name: "Vel Murugan",
      phone: "9123456780",
      skillIds: ["s1"],
    });
  });

  // --- The picker's own affordances (2026-12-01 polish) ---------------------

  /** A row of the stage by its accessible name. */
  function personRow(root: ReactTestRenderer.ReactTestInstance, label: string) {
    const rows = root.findAll(
      (node) => node.props.accessibilityLabel === label
    );
    expect(rows.length).toBeGreaterThan(0);
    return rows[0]!;
  }

  it("marks the choice as a radio: the default is checked, then the pick", async () => {
    jest.spyOn(membersService, "listMembers").mockResolvedValue([meena]);
    const root = renderSheet({ visible: true });

    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });

    const owner = personRow(
      root,
      "The company owner, default when nobody else is picked"
    );
    const picked = personRow(root, "PQA Viewer Meena Iyer, EMP-002 · Viewer");
    expect(owner.props.accessibilityRole).toBe("radio");
    expect(owner.props.accessibilityState).toEqual({ checked: true });
    expect(picked.props.accessibilityState).toEqual({ checked: false });

    act(() => {
      picked.props.onPress();
    });

    expect(
      personRow(root, "The company owner, default when nobody else is picked")
        .props.accessibilityState
    ).toEqual({ checked: false });
    expect(
      personRow(root, "PQA Viewer Meena Iyer, EMP-002 · Viewer").props
        .accessibilityState
    ).toEqual({ checked: true });
  });

  it("filters the list by name, code or phone, and says when nothing matches", async () => {
    const colleague: CompanyMember = {
      ...meena,
      userId: "u-suresh",
      name: "Suresh Kumar",
      employeeCode: "EMP-009",
      phoneNumber: "9123400011",
      role: "employee",
    };
    jest
      .spyOn(membersService, "listMembers")
      .mockResolvedValue([meena, colleague]);
    const root = renderSheet({ visible: true });
    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });

    const search = () =>
      root
        .findAllByType(Input)
        .find((node) => node.props.label === "Search your team")!;
    const personLabels = () =>
      Array.from(
        new Set(
          root
            .findAll(
              (node) =>
                node.props.accessibilityRole === "radio" &&
                node.props.accessibilityLabel
            )
            .map((node) => node.props.accessibilityLabel as string)
            .filter(
              (label) =>
                label !==
                "The company owner, default when nobody else is picked"
            )
        )
      );

    act(() => search().props.onChangeText("EMP-009"));
    expect(personLabels()).toEqual(["Suresh Kumar, EMP-009 · Employee"]);

    act(() => search().props.onChangeText("9123400011"));
    expect(personLabels()).toEqual(["Suresh Kumar, EMP-009 · Employee"]);

    act(() => search().props.onChangeText("nobody"));
    expect(personLabels()).toEqual([]);
    expect(root.findAllByType(Text).map((t) => t.props.children)).toContain(
      "No one matches that search."
    );
  });

  it("keeps Save off while the directory is still loading", async () => {
    jest
      .spyOn(membersService, "listMembers")
      .mockReturnValue(new Promise(() => {}));
    const root = renderSheet({ visible: true });
    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });

    expect(saveButton(root).props.disabled).toBe(true);
    expect(root.findAllByType(Text).map((t) => t.props.children)).toContain(
      "Loading your team…"
    );
  });

  it("hides the drag grabber on the stage (drag is blocked there) and restores it on the form", async () => {
    jest.spyOn(membersService, "listMembers").mockResolvedValue([meena]);
    const root = renderSheet({ visible: true });
    const sheet = () => root.findAllByType(Sheet)[0];
    expect(sheet().props.grabber).toBe(true);

    await act(async () => {
      root
        .findAll(
          (n) => n.props.accessibilityLabel === "Reports to the company owner"
        )[0]!
        .props.onPress();
    });
    expect(sheet().props.grabber).toBe(false);

    act(() => sheet().props.onBackStep());
    expect(sheet().props.grabber).toBe(true);
  });
});

/**
 * Hardware back on the "Reports to" stage (2026-12-01 sweep): the stage
 * lives inside the same sheet, so back returns to the employee form exactly
 * like its Cancel — it must not dismiss the sheet and lose the filled form,
 * and it must not do nothing (the sheet used to pin back off on this stage).
 */
it("back on the Reports to stage returns to the form, not out of the sheet", async () => {
  jest.spyOn(membersService, "listMembers").mockResolvedValue([]);
  const root = renderSheet({ visible: true });

  fillValidForm(root);
  await act(async () => {
    root
      .findAll(
        (n) => n.props.accessibilityLabel === "Reports to the company owner"
      )[0]!
      .props.onPress();
  });
  const sheet = () => root.findAllByType(Sheet)[0];
  expect(root.findAllByType(ManagerPickerStage)).toHaveLength(1);

  const back = sheet().props.onBackStep;
  expect(back).toBeDefined();
  act(() => {
    back();
  });

  expect(root.findAllByType(ManagerPickerStage)).toHaveLength(0);
  // The typed name survived the step (no dismissal, no reset).
  expect(root.findAllByType(Input)[0].props.value).toBe("Vel Murugan");
  expect(sheet().props.onBackStep).toBeUndefined();
});
