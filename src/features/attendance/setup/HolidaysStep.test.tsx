/**
 * HolidaysStep — the wizard's holidays summary:
 *  - first-load shimmer while loading; first-load failure → inline error +
 *    Retry (re-invokes onRetry);
 *  - an error over already-loaded data does not hide the loaded holidays;
 *  - past holidays are excluded from the upcoming cut-off;
 *  - no upcoming holidays → empty state with Manage holidays CTA;
 *  - one/many grammar for the count, at most 5 rows inline and a "+N more" line.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button } from "../../../components/ui";
import type { ApiError, Holiday } from "../../../services";
import { HolidaysStep } from "./HolidaysStep";

type Root = ReactTestRenderer.ReactTestInstance;

function holiday(id: string, date: string, name = `Holiday ${id}`): Holiday {
  return { id, name, date } as Holiday;
}

function render(
  props: Partial<React.ComponentProps<typeof HolidaysStep>> = {}
) {
  const handlers = {
    onRetry: jest.fn(),
    onManageHolidays: jest.fn(),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <HolidaysStep
        holidays={[]}
        today="2026-10-01"
        isLoading={false}
        hasLoaded
        error={null}
        {...handlers}
        {...props}
      />
    );
  });
  return { root: renderer.root, ...handlers, renderer };
}

const flatten = (children: unknown): string =>
  Array.isArray(children)
    ? children.map(flatten).join("")
    : String(children ?? "");
const texts = (root: Root) =>
  root.findAllByType(Text).map((t) => flatten(t.props.children));
const hasText = (root: Root, value: string) => texts(root).includes(value);

describe("HolidaysStep", () => {
  it("shows the labelled shimmer on first load (no data yet)", () => {
    const { root } = render({ isLoading: true, hasLoaded: false });
    expect(
      root.findAllByProps({ accessibilityLabel: "Loading attendance" }).length
    ).toBeGreaterThan(0);
  });

  it("shows the first-load error with Retry that calls onRetry", async () => {
    const { root, onRetry } = render({
      hasLoaded: false,
      error: { status: 0, message: "offline" } as ApiError,
    });

    expect(
      hasText(
        root,
        "Couldn't load holidays. Check your connection and try again."
      )
    ).toBe(true);
    const retry = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry");
    await act(async () => {
      retry?.props.onPress();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps showing loaded holidays when a refetch error arrives", () => {
    const { root } = render({
      hasLoaded: true,
      isLoading: false,
      error: { status: 0, message: "offline" } as ApiError,
      holidays: [holiday("h1", "2026-10-10", "Diwali")],
    });
    expect(hasText(root, "Diwali")).toBe(true);
  });

  it("filters out past holidays and shows the empty state when none remain", async () => {
    const { root, onManageHolidays } = render({
      holidays: [holiday("h1", "2026-09-30", "Yesterday")],
    });

    expect(hasText(root, "Yesterday")).toBe(false);
    expect(hasText(root, "No upcoming holidays")).toBe(true);
    expect(hasText(root, "1 upcoming holiday")).toBe(false);

    const cta = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Manage holidays");
    await act(async () => {
      cta?.props.onPress();
    });
    expect(onManageHolidays).toHaveBeenCalledTimes(1);
  });

  it("includes a holiday dated exactly today in the upcoming list", () => {
    const { root } = render({
      holidays: [holiday("h1", "2026-10-01", "Founders day")],
    });
    expect(hasText(root, "Founders day")).toBe(true);
    expect(hasText(root, "1 upcoming holiday")).toBe(true);
  });

  it("uses plural wording for multiple upcoming holidays", () => {
    const { root } = render({
      holidays: [
        holiday("h1", "2026-10-10", "Diwali"),
        holiday("h2", "2026-10-12", "Dussehra"),
      ],
    });
    expect(hasText(root, "2 upcoming holidays")).toBe(true);
  });

  it("caps inline rows at 5 and shows the remaining count", () => {
    const holidays = Array.from({ length: 8 }, (_, i) =>
      holiday(
        `h${i + 1}`,
        `2026-10-${String(i + 10).padStart(2, "0")}`,
        `Day ${i + 1}`
      )
    );
    const { root } = render({ holidays });

    expect(hasText(root, "8 upcoming holidays")).toBe(true);
    expect(hasText(root, "Day 5")).toBe(true);
    expect(hasText(root, "Day 6")).toBe(false);
    expect(hasText(root, "+3 more")).toBe(true);
  });

  it("does not show a '+N more' line when all upcoming fit inline", () => {
    const { root } = render({
      holidays: [holiday("h1", "2026-10-10", "Diwali")],
    });
    expect(texts(root).some((t) => /^\+\d+ more$/.test(t))).toBe(false);
  });

  it("the bottom Manage holidays button navigates even with upcoming rows", async () => {
    const { root, onManageHolidays } = render({
      holidays: [holiday("h1", "2026-10-10", "Diwali")],
    });
    const button = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Manage holidays");
    await act(async () => {
      button?.props.onPress();
    });
    expect(onManageHolidays).toHaveBeenCalledTimes(1);
  });
});
