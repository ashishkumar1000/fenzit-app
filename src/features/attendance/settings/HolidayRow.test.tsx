/**
 * HolidayRow — the holiday list row: upcoming vs past styling and copy,
 * malformed dates degrade to a dash badge instead of NaN, and both the row
 * and its options button open the edit sheet.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import type { Holiday } from "../../../services";
import HolidayRow from "./HolidayRow";

const TODAY = "2026-10-01";

function render(holiday: Partial<Holiday>, onPress = jest.fn()) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = create(
      <HolidayRow
        holiday={
          {
            id: "h1",
            name: "Diwali",
            date: "2026-10-19",
            ...holiday,
          } as Holiday
        }
        today={TODAY}
        onPress={onPress}
      />
    );
  });
  return { root: r.root, onPress, unmount: () => act(() => r.unmount()) };
}

const texts = (root: ReactTestRenderer.ReactTestInstance) =>
  root.findAllByType(Text).map((t) => {
    const c = t.props.children;
    return Array.isArray(c) ? c.map(String).join("") : String(c ?? "");
  });

describe("HolidayRow", () => {
  it("an upcoming holiday shows the month badge, day and full date", () => {
    const { root, unmount } = render({});
    expect(texts(root)).toContain("OCT");
    expect(texts(root)).toContain("19");
    expect(texts(root)).toContain("Monday, 19 October 2026");
    expect(texts(root).some((t) => t.includes("(past)"))).toBe(false);
    unmount();
  });

  it("a past holiday is marked past in the meta line and the accessible label", () => {
    const { root, unmount } = render({ date: "2026-09-20", name: "Old" });
    const t = texts(root);
    expect(t.some((x) => x.endsWith("(past)"))).toBe(true);
    const row = root.findAll(
      (n) =>
        typeof n.props?.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith("Holiday Old")
    )[0];
    expect(row.props.accessibilityLabel).toContain(", past");
    unmount();
  });

  it("a malformed date renders the dash badge and raw string, never NaN", () => {
    const { root, unmount } = render({ date: "not-a-date", name: "Broken" });
    const t = texts(root);
    expect(t).toContain("–");
    expect(t.some((x) => x.includes("NaN"))).toBe(false);
    expect(t).toContain("not-a-date");
    expect(t.some((x) => x.includes("(past)"))).toBe(false);
    unmount();
  });

  it("both the row press and the options button open the edit sheet", () => {
    const onPress = jest.fn();
    const { root, unmount } = render({}, onPress);
    const row = root.findAll(
      (n) =>
        typeof n.props?.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith("Holiday Diwali") &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => row.props.onPress());
    const options = root
      .findAll(
        (n) =>
          n.props?.label === "Options for Diwali" &&
          typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => options.props.onPress());
    expect(onPress).toHaveBeenCalledTimes(2);
    unmount();
  });
});
