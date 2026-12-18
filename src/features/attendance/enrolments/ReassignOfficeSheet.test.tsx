/**
 * ReassignOfficeSheet — the employee's current office is shown as such and
 * cannot be picked (moving to it is a no-op the BE would accept silently;
 * UX finding 20).
 */
import { act, create } from "react-test-renderer";
import { ReassignOfficeSheet } from "./ReassignOfficeSheet";
import type { Office } from "../../../types/office";

function office(id: string, name: string): Office {
  return {
    id,
    name,
    latitude: 19.1,
    longitude: 72.8,
    radiusM: 100,
    archivedAt: null,
    rule: null,
  } as unknown as Office;
}

const OFFICES = [office("o1", "Andheri"), office("o2", "Thane")];

function renderSheet(currentOfficeId: string | null, onConfirm = jest.fn()) {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(
      <ReassignOfficeSheet
        visible
        employeeName="Priya"
        offices={OFFICES}
        currentOfficeId={currentOfficeId}
        defaultEffectiveFrom="2026-10-18"
        minEffectiveFrom="2026-10-18"
        effectiveFrom="2026-10-18"
        onEffectiveFromChange={jest.fn()}
        onPickDate={jest.fn()}
        onClose={jest.fn()}
        onConfirm={onConfirm}
      />
    );
  });
  const press = (label: string) =>
    r.root.findAll(
      (n) =>
        n.props?.accessibilityLabel === label &&
        typeof n.props.onPress === "function"
    );
  return { r, press, onConfirm };
}

describe("ReassignOfficeSheet current office", () => {
  it("labels the current office and disables it", () => {
    const { press } = renderSheet("o1");
    const row = press("Andheri, current office")[0];
    expect(row).toBeDefined();
    expect(row.props.disabled).toBe(true);
    expect(row.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('does not offer "Move Priya to" the current office', () => {
    const { press } = renderSheet("o1");
    expect(press("Move Priya to Andheri")).toHaveLength(0);
  });

  it("leaves the other offices pickable", () => {
    const { press } = renderSheet("o1");
    const row = press("Move Priya to Thane")[0];
    expect(row.props.disabled).toBeFalsy();
  });

  it("picking another office enables a confirm that sends that office", () => {
    const { r, press, onConfirm } = renderSheet("o1");
    act(() => press("Move Priya to Thane")[0].props.onPress());
    const confirm = r.root.findAll(
      (n) => n.props?.children === "Move to Thane" && n.props.onPress
    );
    expect(confirm.length).toBeGreaterThan(0);
    act(() => confirm[0].props.onPress());
    expect(onConfirm).toHaveBeenCalledWith("o2", "2026-10-18");
  });

  it("with no current office, every office is pickable", () => {
    const { press } = renderSheet(null);
    expect(press("Move Priya to Andheri")).toHaveLength(1);
    expect(press("Move Priya to Thane")).toHaveLength(1);
  });
});

describe("ReassignOfficeSheet dead end", () => {
  it("explains when the current office is the only one", () => {
    let r!: ReturnType<typeof create>;
    act(() => {
      r = create(
        <ReassignOfficeSheet
          visible
          employeeName="Priya"
          offices={[OFFICES[0]]}
          currentOfficeId="o1"
          defaultEffectiveFrom="2026-10-18"
          minEffectiveFrom="2026-10-18"
          effectiveFrom="2026-10-18"
          onEffectiveFromChange={jest.fn()}
          onPickDate={jest.fn()}
          onClose={jest.fn()}
          onConfirm={jest.fn()}
        />
      );
    });
    const texts = r.root
      .findAll((n) => typeof n.props?.children === "string")
      .map((n) => n.props.children);
    expect(texts).toContain(
      "This is the only office. Add another office to move Priya."
    );
  });

  it("says nothing extra when other offices exist", () => {
    const { r } = renderSheet("o1");
    const texts = r.root
      .findAll((n) => typeof n.props?.children === "string")
      .map((n) => n.props.children);
    expect(
      texts.some((t: string) => t.startsWith("This is the only office"))
    ).toBe(false);
  });
});

describe("ReassignOfficeSheet — optional inputs and submitting state", () => {
  type Props = React.ComponentProps<typeof ReassignOfficeSheet>;

  function renderProps(over: Partial<Props> = {}) {
    let r!: ReturnType<typeof create>;
    const props: Props = {
      visible: true,
      employeeName: null,
      offices: OFFICES,
      defaultEffectiveFrom: "2026-10-18",
      minEffectiveFrom: "2026-10-18",
      effectiveFrom: "2026-10-18",
      onEffectiveFromChange: jest.fn(),
      onPickDate: jest.fn(),
      onClose: jest.fn(),
      onConfirm: jest.fn(),
      ...over,
    };
    act(() => {
      r = create(<ReassignOfficeSheet {...props} />);
    });
    return { r, props };
  }

  it("omitting currentOfficeId leaves all offices pickable and uses the neutral employee wording", () => {
    const { r } = renderProps();
    const labels = r.root
      .findAll((n) => typeof n.props?.accessibilityLabel === "string")
      .map((n) => n.props.accessibilityLabel as string);
    expect(labels).toContain("Move this employee to Andheri");
    expect(labels).toContain("Move this employee to Thane");
  });

  it("the only-office hint falls back to 'them' when no employee name is given", () => {
    const { r } = renderProps({
      offices: [OFFICES[0]],
      currentOfficeId: "o1",
    });
    const texts = r.root
      .findAll((n) => typeof n.props?.children === "string")
      .map((n) => n.props.children);
    expect(texts).toContain(
      "This is the only office. Add another office to move them."
    );
  });

  it("a submitting sheet with an office selected keeps the footer busy, disables confirm and writes nothing", () => {
    const { r, props } = renderProps({ employeeName: "Priya" });
    const row = r.root.findAll(
      (n) =>
        n.props?.accessibilityLabel === "Move Priya to Thane" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => row.props.onPress());

    let button = r.root.findAll(
      (n) => n.props?.children === "Move to Thane" && n.props.onPress
    )[0];
    expect(button.props.disabled).toBe(false);

    act(() => {
      r.update(<ReassignOfficeSheet {...props} isSubmitting />);
    });

    button = r.root.findAll(
      (n) => n.props?.children === "Move to Thane" && n.props.onPress
    )[0];
    expect(button.props.disabled).toBe(true);
    expect(button.props.loading).toBe(true);
    expect(props.onConfirm).not.toHaveBeenCalled();
  });

  it("a current office without a rule still explains it is the current office", () => {
    const { r } = renderProps({ currentOfficeId: "o1" });
    const texts = r.root
      .findAll((n) => typeof n.props?.children === "string")
      .map((n) => n.props.children);
    expect(texts).toContain("Current office");
  });
});
