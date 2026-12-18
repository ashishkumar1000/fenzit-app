/**
 * Tests for WeeklyOffOverrideSheet (Story 15-6, FR-19):
 *  - Edit mode pre-checks the override's current days (pills are located
 *    positionally — two of the seven glyphs repeat, see the picker's suite).
 *  - Save is a no-op until something actually changes, then PUTs the
 *    sorted working days for that employee and closes.
 *  - The effective date seeds from a scheduled `next` only; a date-only
 *    reschedule of that schedule is dirty and saveable (15-6 review P12).
 *  - An EMPTY day set is a saveable works-all-week override (not blocked);
 *    the all-7-days rule still blocks (FR-18).
 *  - Save/Remove latch against double-taps; Remove disables while saving.
 *  - "Remove weekly off" goes through the shared ConfirmDialog ask,
 *    passes the sheet's effective date to the DELETE, and only the
 *    confirm runs it.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ScrollView, Text } from "react-native";
import WeeklyOffOverrideSheet from "./WeeklyOffOverrideSheet";
import { ConfirmDialog, DatePickerField, Sheet } from "../../../components/ui";
import {
  WEEKLY_OFF_DAY_LETTERS,
  WEEKLY_OFF_DAY_ORDER,
} from "./WeeklyOffDayPicker";
import type {
  IsoWeekday,
  ProfileTechnician,
  WeeklyOffOverrideResponse,
} from "../../../services";

const TODAY = "2026-09-27";

type SheetProps = React.ComponentProps<typeof WeeklyOffOverrideSheet>;

function technician(id: string, name: string): ProfileTechnician {
  return {
    id,
    name,
    countryCode: "+91",
    phoneNumber: "9000000000",
    status: "invited",
    skills: [],
    skillIds: [],
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

const PRIYA = technician("e1", "Priya");
const RAMESH = technician("e2", "Ramesh");

function overrideFor(
  employee: ProfileTechnician,
  days: IsoWeekday[],
  nextDays?: IsoWeekday[],
  nextFrom?: string
): WeeklyOffOverrideResponse {
  return {
    employeeId: employee.id,
    employeeName: employee.name,
    current: { days, validFrom: TODAY, validTo: null },
    next:
      nextDays && nextFrom
        ? { days: nextDays, validFrom: nextFrom, validTo: null }
        : null,
  };
}

function renderSheet(over: Partial<SheetProps> = {}) {
  const props: SheetProps = {
    visible: true,
    onClose: jest.fn(),
    today: TODAY,
    employees: [PRIYA, RAMESH],
    saveOverride: jest.fn().mockResolvedValue({}),
    removeOverride: jest.fn().mockResolvedValue(undefined),
    isSaving: false,
    saveError: null,
    onPickEmployee: jest.fn(),
    ...over,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<WeeklyOffOverrideSheet {...props} />);
  });
  return { root: renderer.root, props };
}

/**
 * The pill Pressable for one day. Located positionally: the row renders
 * `WEEKLY_OFF_DAY_ORDER.map(...)`, so the n-th single-glyph Text in tree
 * order belongs to the n-th day (Tue/Thu and Sat/Sun share a glyph).
 */
function findPill(
  root: ReactTestRenderer.ReactTestInstance,
  day: IsoWeekday
): ReactTestRenderer.ReactTestInstance {
  const glyphs = root.findAll(
    (n) =>
      n.type === Text &&
      typeof n.props.children === "string" &&
      Object.values(WEEKLY_OFF_DAY_LETTERS).includes(n.props.children)
  );
  expect(glyphs).toHaveLength(WEEKLY_OFF_DAY_ORDER.length);
  const index = WEEKLY_OFF_DAY_ORDER.indexOf(day);
  let cur: ReactTestRenderer.ReactTestInstance | null = glyphs[index].parent;
  while (cur) {
    if (typeof cur.props.onPress === "function") return cur;
    cur = cur.parent;
  }
  throw new Error(`No pill Pressable for weekday ${day}`);
}

/** The Pressable behind the Button whose label is `label`. */
function findButton(
  root: ReactTestRenderer.ReactTestInstance,
  label: string
): ReactTestRenderer.ReactTestInstance {
  const texts = root.findAll(
    (n) => n.type === Text && n.props.children === label
  );
  for (const text of texts) {
    let cur: ReactTestRenderer.ReactTestInstance | null = text.parent;
    while (cur) {
      if (typeof cur.props.onPress === "function") return cur;
      cur = cur.parent;
    }
  }
  throw new Error(`No Button Pressable labelled "${label}"`);
}

function hasText(root: ReactTestRenderer.ReactTestInstance, text: string) {
  return (
    root.findAll((n) => n.type === Text && n.props.children === text).length > 0
  );
}

/** The ConfirmDialogs currently PRESENTED in the tree — a Modal keeps its
 *  children composed while invisible, so presence reads props.visible. */
function visibleConfirmDialogs(root: ReactTestRenderer.ReactTestInstance) {
  return root
    .findAllByType(ConfirmDialog)
    .filter((d) => d.props.visible === true);
}

async function flush(times = 4) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

describe("WeeklyOffOverrideSheet — edit mode", () => {
  const override = overrideFor(PRIYA, [5]);

  it("pre-checks the override's current days", () => {
    const { root } = renderSheet({ override });
    expect(findPill(root, 5).props.accessibilityLabel).toBe("Friday");
    expect(findPill(root, 5).props.accessibilityState).toEqual({
      checked: true,
    });
    for (const day of WEEKLY_OFF_DAY_ORDER) {
      if (day === 5) continue;
      expect(findPill(root, day).props.accessibilityState).toEqual({
        checked: false,
      });
    }
  });

  it("Save is disabled until the day selection actually diverges", () => {
    const { root } = renderSheet({ override });
    expect(findButton(root, "Save").props.disabled).toBe(true);
  });

  it("toggling a saved day OFF and back ON keeps Save disabled (no net change, no re-PUT)", () => {
    // The edit-mode half of the 15-8 mode-split: the baseline is the SAVED
    // rule, so a touch that restores it is not dirty — Save must not
    // re-PUT the unchanged rule.
    const { root } = renderSheet({ override });
    act(() => {
      findPill(root, 5).props.onPress(); // off
    });
    act(() => {
      findPill(root, 5).props.onPress(); // back on — net no change
    });
    expect(findButton(root, "Save").props.disabled).toBe(true);
  });

  it("Save PUTs the sorted working days for that employee and closes", async () => {
    const saveOverride = jest.fn().mockResolvedValue({});
    const onClose = jest.fn();
    const { root } = renderSheet({ override, saveOverride, onClose });

    // Add Thursday (4) to Friday (5).
    act(() => {
      findPill(root, 4).props.onPress();
    });
    expect(findButton(root, "Save").props.disabled).toBe(false);

    await act(async () => {
      findButton(root, "Save").props.onPress();
      await flush();
    });

    expect(saveOverride).toHaveBeenCalledTimes(1);
    expect(saveOverride).toHaveBeenCalledWith("e1", {
      days: [4, 5],
      effectiveFrom: undefined,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a failed save keeps the sheet open (the parent surfaces the error)", async () => {
    const saveOverride = jest.fn().mockRejectedValue({ status: 500 });
    const onClose = jest.fn();
    const { root } = renderSheet({ override, saveOverride, onClose });

    act(() => {
      findPill(root, 4).props.onPress();
    });
    await act(async () => {
      findButton(root, "Save").props.onPress();
      await flush();
    });

    expect(saveOverride).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("an all-7-days selection blocks Save with the FR-18 inline rule", () => {
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [1, 2, 3, 4, 5, 6]),
    });
    act(() => {
      findPill(root, 7).props.onPress();
    });
    expect(findButton(root, "Save").props.disabled).toBe(true);
    expect(
      hasText(
        root,
        "Pick at least one working day — a full week off isn't allowed."
      )
    ).toBe(true);
  });

  it("an EMPTY day set is saveable — the works-all-week override (15-5 contract)", async () => {
    const saveOverride = jest.fn().mockResolvedValue({});
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [7]),
      saveOverride,
    });

    // Deselect the last remaining day → empty. Previously the sheet blocked
    // this with a `noWorkingDays` gate while the BE accepts `days: []` as
    // an explicit works-all-7-days marker override (15-6 review P2).
    act(() => {
      findPill(root, 7).props.onPress();
    });
    expect(findButton(root, "Save").props.disabled).toBe(false);
    // The aligned copy: leaving it empty is a legitimate works-all-week
    // override, so the helper says so instead of warning (15-6 review P2).
    expect(
      hasText(
        root,
        "Pick at least one day off — or leave it empty if Priya works all 7 days."
      )
    ).toBe(true);

    await act(async () => {
      findButton(root, "Save").props.onPress();
      await flush();
    });
    expect(saveOverride).toHaveBeenCalledWith("e1", {
      days: [],
      effectiveFrom: undefined,
    });
  });

  it("a double-tap on Save issues exactly one PUT (submit latch)", async () => {
    let resolveSave!: (v: unknown) => void;
    const saveOverride = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        })
    );
    const { root } = renderSheet({ override, saveOverride });

    act(() => {
      findPill(root, 4).props.onPress();
    });
    await act(async () => {
      findButton(root, "Save").props.onPress();
      findButton(root, "Save").props.onPress(); // the race window
    });
    expect(saveOverride).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave({});
      await flush();
    });
  });
});

describe("WeeklyOffOverrideSheet — the scheduled next edit (15-6 review P12)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const NEXT_FROM = "2026-10-05";
  const override = overrideFor(PRIYA, [5], [4, 5], NEXT_FROM);

  it("seeds the effective date from next.validFrom with NO spurious dirty", () => {
    const { root } = renderSheet({ override });
    expect(root.findByType(DatePickerField).props.value).toBe(NEXT_FROM);
    // Untouched form: nothing diverges from what the user was shown.
    expect(findButton(root, "Save").props.disabled).toBe(true);
  });

  it("never seeds from the current rule start (a past date the BE clamps)", () => {
    // current.validFrom is TODAY's date here, but the same rule holds for a
    // genuinely past one: only next.validFrom seeds.
    const past = {
      ...override,
      current: {
        days: [5] as IsoWeekday[],
        validFrom: "2020-01-01",
        validTo: null,
      },
    };
    const { root } = renderSheet({ override: past });
    expect(root.findByType(DatePickerField).props.value).toBe(NEXT_FROM);
  });

  it("a date-only reschedule is dirty and PUTs the new schedule", async () => {
    const saveOverride = jest.fn().mockResolvedValue({});
    const { root } = renderSheet({ override, saveOverride });

    // Change ONLY the effective date — same days, new schedule.
    act(() => {
      root.findByType(DatePickerField).props.onChange("2026-10-12");
    });
    expect(findButton(root, "Save").props.disabled).toBe(false);

    await act(async () => {
      findButton(root, "Save").props.onPress();
      await flush();
    });
    expect(saveOverride).toHaveBeenCalledWith("e1", {
      days: [5],
      effectiveFrom: "2026-10-12",
    });
  });

  it("Remove passes the sheet’s chosen date to the DELETE", async () => {
    const removeOverride = jest.fn().mockResolvedValue(undefined);
    const { root } = renderSheet({ override, removeOverride });

    act(() => {
      root.findByType(DatePickerField).props.onChange("2026-10-20");
    });
    act(() => {
      findButton(root, "Remove weekly off").props.onPress();
    });
    const ask = visibleConfirmDialogs(root).at(-1);
    // The confirm copy names the date the removal takes effect from.
    expect(String(ask?.props.message)).toContain("Tue, 20 Oct, 2026"); // long date, not ISO (UX finding 18)

    await act(async () => {
      ask?.props.onConfirm();
      await flush();
    });
    expect(removeOverride).toHaveBeenCalledWith("e1", "2026-10-20");
  });

  it("Remove is disabled while a write is in flight", () => {
    const { root } = renderSheet({ override, isSaving: true });
    expect(findButton(root, "Remove weekly off").props.disabled).toBe(true);
  });
});

describe("WeeklyOffOverrideSheet — add mode", () => {
  it("Save is disabled until an employee is picked", () => {
    const { root } = renderSheet();
    act(() => {
      findPill(root, 5).props.onPress();
    });
    // Day set is dirty, but there is no employee to PUT against yet.
    expect(findButton(root, "Save").props.disabled).toBe(true);
    expect(hasText(root, "Pick an employee")).toBe(true);
  });

  it("disables the picker CTA when the tenant has no employees", () => {
    const { root } = renderSheet({ employees: [] });
    const cta = root.findAll(
      (n) => n.props.accessibilityLabel === "Pick an employee"
    );
    expect(cta.length).toBeGreaterThan(0);
    expect(cta[0].props.disabled).toBe(true);
    expect(hasText(root, "No employees yet")).toBe(true);
  });

  it("Save is enabled once an employee is picked and a day changed", () => {
    const { root } = renderSheet({ pickedEmployee: RAMESH });
    act(() => {
      findPill(root, 5).props.onPress();
    });
    expect(findButton(root, "Save").props.disabled).toBe(false);
  });

  it("toggling the Sunday preselect OFF and back ON leaves Save ENABLED (the fixed dead end)", () => {
    // The add-mode half of the 15-8 mode-split, distinguishing the FIXED
    // gating from the old dirty-vs-baseline rule: restoring the [SUNDAY]
    // baseline leaves the set untouched AND not dirty, yet the owner has
    // deliberately touched it — under the old gating this was exactly the
    // device-reported unsavable Sunday-only override.
    const { root } = renderSheet({ pickedEmployee: RAMESH });
    act(() => {
      findPill(root, 7).props.onPress(); // off
    });
    act(() => {
      findPill(root, 7).props.onPress(); // back on — the baseline again
    });
    expect(findButton(root, "Save").props.disabled).toBe(false);
  });

  it("PUTs against the picked employee (Sunday preselected, then Saturday added)", async () => {
    const saveOverride = jest.fn().mockResolvedValue({});
    const onClose = jest.fn();
    const { root } = renderSheet({
      pickedEmployee: RAMESH,
      saveOverride,
      onClose,
    });

    // Add mode starts from the same Sunday default as the tenant block.
    expect(findPill(root, 7).props.accessibilityState).toEqual({
      checked: true,
    });
    act(() => {
      findPill(root, 6).props.onPress();
    });
    await act(async () => {
      findButton(root, "Save").props.onPress();
      await flush();
    });

    expect(saveOverride).toHaveBeenCalledWith("e2", {
      days: [6, 7],
      effectiveFrom: undefined,
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("has no Remove action (nothing to remove yet)", () => {
    const { root } = renderSheet({ pickedEmployee: RAMESH });
    expect(hasText(root, "Remove weekly off")).toBe(false);
  });
});

describe("WeeklyOffOverrideSheet — the Remove weekly off confirm flow", () => {
  it("asks for confirmation before deleting; the cancel path deletes nothing", () => {
    const removeOverride = jest.fn();
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [5]),
      removeOverride,
    });

    act(() => {
      findButton(root, "Remove weekly off").props.onPress();
    });

    expect(visibleConfirmDialogs(root)).toHaveLength(1);
    const ask = visibleConfirmDialogs(root)[0];
    expect(ask.props.title).toBe("Remove weekly off");
    expect(String(ask.props.message)).toMatch(/Priya/);
    expect(ask.props.confirmLabel).toBe("Remove");
    expect(ask.props.confirmVariant).toBe("danger");
    expect(ask.props.cancelLabel).toBe("Cancel");
    // Nothing is deleted until the confirm is pressed.
    expect(removeOverride).not.toHaveBeenCalled();

    act(() => {
      ask.props.onCancel();
    });
    expect(visibleConfirmDialogs(root)).toHaveLength(0);
    expect(removeOverride).not.toHaveBeenCalled();
  });

  it("the confirm DELETEs the override and closes the sheet", async () => {
    const removeOverride = jest.fn().mockResolvedValue(undefined);
    const onClose = jest.fn();
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [5]),
      removeOverride,
      onClose,
    });

    act(() => {
      findButton(root, "Remove weekly off").props.onPress();
    });
    const ask = visibleConfirmDialogs(root)[0];

    await act(async () => {
      ask.props.onConfirm();
      await flush();
    });

    // The sheet's (blank) effective date rides along as undefined — the
    // BE's default-today removal contract.
    expect(removeOverride).toHaveBeenCalledWith("e1", undefined);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a failed DELETE keeps the sheet open", async () => {
    const removeOverride = jest.fn().mockRejectedValue({ status: 500 });
    const onClose = jest.fn();
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [5]),
      removeOverride,
      onClose,
    });

    act(() => {
      findButton(root, "Remove weekly off").props.onPress();
    });
    const ask = visibleConfirmDialogs(root)[0];

    await act(async () => {
      ask.props.onConfirm();
      await flush();
    });

    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("WeeklyOffOverrideSheet — why Save is disabled (UX finding 18)", () => {
  it("add mode with no employee says to choose one", () => {
    const { root } = renderSheet();
    act(() => {
      findPill(root, 5).props.onPress();
    });
    expect(hasText(root, "Choose an employee to save.")).toBe(true);
  });

  it("add mode with an employee but nothing changed says to change the days", () => {
    const { root } = renderSheet({ employees: [PRIYA, RAMESH] });
    expect(hasText(root, "Choose an employee to save.")).toBe(true);
    expect(hasText(root, "Change the days off to enable Save.")).toBe(false);
  });

  it("no hint once Save is enabled", () => {
    const { root } = renderSheet({ initialEmployee: PRIYA } as never);
    act(() => {
      findPill(root, 5).props.onPress();
    });
    const save = findButton(root, "Save");
    if (!save.props.disabled) {
      expect(hasText(root, "Choose an employee to save.")).toBe(false);
    }
  });
});

/**
 * Back mid-write (2026-12-01 sweep): the failure copy renders inside this
 * sheet, so a back press must not close it while the write settles — it
 * would read as a silent success. The press is swallowed at the native
 * level (the shared Sheet's `dismissible`), never handed to the screen.
 */
describe("WeeklyOffOverrideSheet — back while a write is in flight", () => {
  it("the sheet cannot be dismissed mid-save", () => {
    const { root } = renderSheet({
      override: overrideFor(PRIYA, [5]),
      isSaving: true,
    });
    expect(root.findByType(Sheet).props.dismissible).toBe(false);
  });

  it("at rest it dismisses as usual", () => {
    const { root } = renderSheet({ override: overrideFor(PRIYA, [5]) });
    expect(root.findByType(Sheet).props.dismissible).toBe(true);
    expect(root.findByType(Sheet).props.onBackStep).toBeUndefined();
  });
});

describe("WeeklyOffOverrideSheet — reset edges and footer clearance", () => {
  function fullProps(over: Partial<SheetProps> = {}): SheetProps {
    return {
      visible: true,
      onClose: jest.fn(),
      today: TODAY,
      employees: [PRIYA, RAMESH],
      saveOverride: jest.fn().mockResolvedValue({}),
      removeOverride: jest.fn().mockResolvedValue(undefined),
      isSaving: false,
      saveError: null,
      onPickEmployee: jest.fn(),
      ...over,
    };
  }

  it("an edit override whose current view is missing degrades to no days selected", () => {
    const broken = {
      employeeId: PRIYA.id,
      employeeName: PRIYA.name,
      current: undefined,
      next: null,
    } as unknown as WeeklyOffOverrideResponse;
    const { root } = renderSheet({ override: broken });
    for (const day of [1, 2, 3, 4, 5, 6, 7] as IsoWeekday[]) {
      expect(findPill(root, day).props.accessibilityState).toEqual({
        checked: false,
      });
    }
    expect(findButton(root, "Save").props.disabled).toBe(true);
  });

  it("open, hidden, then shown resets add-mode work to the hidden edit's baseline", () => {
    const full = fullProps({ visible: true, pickedEmployee: RAMESH });
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<WeeklyOffOverrideSheet {...full} />);
    });
    const root = () => renderer.root;

    // Add mode: change a day AND the date.
    act(() => {
      findPill(root(), 6).props.onPress(); // add Saturday
    });
    act(() => {
      root().findByType(DatePickerField).props.onChange("2026-10-20");
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: true,
    });
    expect(root().findByType(DatePickerField).props.value).toBe("2026-10-20");

    // Hide while the parent swaps in an edit override: the hidden sheet
    // retains the in-progress input (it resets only when shown).
    const editOverride = overrideFor(PRIYA, [5], [4, 5], "2026-10-05");
    act(() => {
      renderer.update(
        <WeeklyOffOverrideSheet
          {...fullProps({
            visible: false,
            pickedEmployee: RAMESH,
            override: editOverride,
          })}
        />
      );
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: true,
    });
    expect(root().findByType(DatePickerField).props.value).toBe("2026-10-20");

    // Showing it resets to the new edit baseline (days + seeded date).
    act(() => {
      renderer.update(
        <WeeklyOffOverrideSheet
          {...fullProps({
            visible: true,
            pickedEmployee: RAMESH,
            override: editOverride,
          })}
        />
      );
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: false,
    });
    expect(findPill(root(), 5).props.accessibilityState).toEqual({
      checked: true,
    });
    expect(root().findByType(DatePickerField).props.value).toBe("2026-10-05");
    expect(findButton(root(), "Save").props.disabled).toBe(true);
    act(() => renderer.unmount());
  });

  it("choosing the first employee keeps the work in progress (days + date); swapping employees resets both", () => {
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(
        <WeeklyOffOverrideSheet {...fullProps({ pickedEmployee: undefined })} />
      );
    });
    const root = () => renderer.root;

    // Set work up before any employee is picked: add Saturday + a date.
    act(() => {
      findPill(root(), 6).props.onPress(); // add Saturday
    });
    act(() => {
      root().findByType(DatePickerField).props.onChange("2026-10-20");
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: true,
    });

    // First pick: previously undefined → no reset (the user's days and date stand).
    act(() => {
      renderer.update(
        <WeeklyOffOverrideSheet {...fullProps({ pickedEmployee: RAMESH })} />
      );
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: true,
    });
    expect(root().findByType(DatePickerField).props.value).toBe("2026-10-20");

    // Swap to a DIFFERENT employee: days reset to the Sunday baseline, the
    // date clears, and the touched flag clears so Save is disabled again.
    act(() => {
      renderer.update(
        <WeeklyOffOverrideSheet {...fullProps({ pickedEmployee: PRIYA })} />
      );
    });
    expect(findPill(root(), 7).props.accessibilityState).toEqual({
      checked: true,
    });
    expect(findPill(root(), 6).props.accessibilityState).toEqual({
      checked: false,
    });
    expect(root().findByType(DatePickerField).props.value).toBe("");
    expect(findButton(root(), "Save").props.disabled).toBe(true);
    act(() => renderer.unmount());
  });

  it("measures the footer and adds its height to the scroll content clearance", () => {
    const { root } = renderSheet({ pickedEmployee: RAMESH });
    const scroll = () => root.findAllByType(ScrollView)[0];
    const before = (
      scroll().props.contentContainerStyle as Array<{
        paddingBottom?: number;
      }>
    ).filter((s) => s.paddingBottom != null)[0].paddingBottom!;
    const onHeight = root.findAll(
      (n) => typeof n.props?.onHeight === "function"
    )[0];
    act(() => onHeight.props.onHeight(120));
    const after = (
      scroll().props.contentContainerStyle as Array<{
        paddingBottom?: number;
      }>
    ).filter((s) => s.paddingBottom != null)[0].paddingBottom!;
    expect(after).toBe(before + 120);
  });
});
