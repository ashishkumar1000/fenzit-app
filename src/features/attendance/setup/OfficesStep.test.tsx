/**
 * OfficesStep — wizard step 1: the tri-state (first-load shimmer, error +
 * Retry), the empty state's Add office CTA, and the office summary cards
 * (rule present vs missing, pin set vs missing) with edit navigation.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button } from "../../../components/ui";
import type { ApiError } from "../../../services";
import type { Office } from "../../../types/office";
import { OfficesStep } from "./OfficesStep";

type Root = ReactTestRenderer.ReactTestInstance;

function office(overrides: Partial<Office> = {}): Office {
  return {
    id: "o1",
    name: "HQ",
    latitude: 19.1,
    longitude: 72.8,
    radiusM: 150,
    archivedAt: null,
    rule: {
      id: "r1",
      startTime: "09:00",
      endTime: "18:00",
      lateCutoffMinutes: 15,
      fullDayHours: 8,
      halfDayHours: 4,
      validFrom: "2026-09-01",
      validTo: null,
    },
    nextRule: null,
    ...overrides,
  };
}

function render(props: Partial<React.ComponentProps<typeof OfficesStep>> = {}) {
  const handlers = {
    onRetry: jest.fn(),
    onEditOffice: jest.fn(),
    onAddOffice: jest.fn(),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <OfficesStep
        offices={[]}
        isLoading={false}
        hasLoaded
        error={null}
        {...handlers}
        {...props}
      />
    );
  });
  return { root: renderer.root, ...handlers };
}

const texts = (root: Root) =>
  root.findAllByType(Text).map((t) => String(t.props.children));

describe("OfficesStep", () => {
  it("shows the labelled shimmer on first load", () => {
    const { root } = render({ isLoading: true, hasLoaded: false });
    expect(
      root.findAllByProps({ accessibilityLabel: "Loading attendance" }).length
    ).toBeGreaterThan(0);
  });

  it("shows first-load error + Retry wired to onRetry", async () => {
    const { root, onRetry } = render({
      hasLoaded: false,
      error: { status: 0, message: "offline" } as ApiError,
    });
    expect(
      texts(root).includes(
        "Couldn't load offices. Check your connection and try again."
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

  it("shows the empty state and its Add office CTA", async () => {
    const { root, onAddOffice } = render({ offices: [] });
    expect(texts(root)).toContain("No offices yet");
    const cta = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Add office");
    await act(async () => {
      cta?.props.onPress();
    });
    expect(onAddOffice).toHaveBeenCalledTimes(1);
  });

  it("renders rule + location facts and opens the edit form on card tap", async () => {
    const { root, onEditOffice } = render({ offices: [office()] });
    expect(texts(root)).toContain(
      "09:00\u201318:00 \u00B7 late after 15 min \u00B7 8 h full day"
    );
    expect(texts(root)).toContain("Pin set \u00B7 150 m radius");

    const card = root.findAll(
      (n) =>
        n.props?.accessibilityLabel === "Edit HQ" &&
        typeof n.props.onPress === "function"
    )[0];
    await act(async () => {
      card.props.onPress();
    });
    expect(onEditOffice).toHaveBeenCalledWith("o1");
  });

  it("renders honest gaps for a rule-less office and one without usable coordinates", () => {
    const { root } = render({
      offices: [
        office({
          id: "o2",
          name: "Branch",
          rule: null,
          latitude: Number.NaN,
        }),
      ],
    });
    expect(texts(root)).toContain("Timings not set");
    expect(texts(root)).toContain("No pin set");
  });

  it("still renders loaded offices when a stale error arrives", () => {
    const { root } = render({
      offices: [office()],
      error: { status: 0, message: "offline" } as ApiError,
    });
    expect(texts(root)).toContain("HQ");
  });
});
