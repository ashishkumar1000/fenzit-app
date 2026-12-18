/**
 * WeeklyOffStep — wizard step 3 summary: loading/error/empty-rule states
 * and the queued-hops note (cap at three + "more" line), plus the manage CTA.
 */
jest.mock("react-native-svg", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return new Proxy(
    { __esModule: true },
    {
      get: (_t, prop) => {
        if (prop === "__esModule") return true;
        if (prop === "default")
          return (props: Record<string, unknown>) =>
            ReactLib.createElement(View, props);
        return (props: Record<string, unknown>) =>
          ReactLib.createElement(View, props);
      },
    }
  );
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button } from "../../../components/ui";
import type { ApiError, WeeklyOffView } from "../../../services";
import { WeeklyOffStep } from "./WeeklyOffStep";

type Root = ReactTestRenderer.ReactTestInstance;

function hop(validFrom: string, days: number[] = [7]): WeeklyOffView {
  return { days, validFrom, validTo: null } as WeeklyOffView;
}

function render(
  props: Partial<React.ComponentProps<typeof WeeklyOffStep>> = {}
) {
  const handlers = { onRetry: jest.fn(), onManageWeeklyOff: jest.fn() };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <WeeklyOffStep
        defaultDays={null}
        configured={false}
        pendingHops={[]}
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

describe("WeeklyOffStep", () => {
  it("shows a labelled shimmer on first load", () => {
    const { root } = render({ isLoading: true, hasLoaded: false });
    expect(
      root.findAllByProps({ accessibilityLabel: "Loading attendance" }).length
    ).toBeGreaterThan(0);
  });

  it("shows the first-load error and Retry", async () => {
    const { root, onRetry } = render({
      hasLoaded: false,
      error: { status: 0, message: "offline" } as ApiError,
    });
    expect(
      texts(root).includes(
        "Couldn't load your weekly off. Check your connection and try again."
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

  it("distinguishes never-configured from explicitly cleared (all days working)", () => {
    expect(texts(render().root)).toContain("Not set yet");
    expect(
      texts(render({ configured: true, defaultDays: null }).root)
    ).toContain("All days working");
  });

  it("a future-first rule names its start date and caps the queued hops behind it at three", () => {
    const hops = [
      hop("2026-10-05", [7]),
      hop("2026-10-12", [6]),
      hop("2026-10-19", [5]),
      hop("2026-10-26", [4]),
      hop("2026-11-02", [3]),
    ];
    const { root } = render({
      defaultDays: null,
      configured: true,
      pendingHops: hops,
    });
    const all = texts(root);
    expect(all).toContain(
      "Starts Mon, 5 Oct, 2026 — everyone works all days until then."
    );
    // Behind a future-first rule, hop 1 is already the "Starts" line; the
    // remaining hops are listed, capped at three with a "+N more" line.
    expect(all.filter((t) => t.startsWith("From "))).toEqual([
      "From Mon, 12 Oct, 2026: Sat off.",
      "From Mon, 19 Oct, 2026: Fri off.",
      "From Mon, 26 Oct, 2026: Thu off.",
    ]);
    expect(all).toContain("+1 more — see all in Set weekly off.");
    expect(all.join("|")).not.toContain("2 Nov, 2026");
  });

  it("a future-first rule with only three queued hops behind it shows no '+N more' line", () => {
    const hops = [
      hop("2026-10-05", [7]),
      hop("2026-10-12", [6]),
      hop("2026-10-19", [5]),
      hop("2026-10-26", [4]),
    ];
    const { root } = render({
      defaultDays: null,
      configured: true,
      pendingHops: hops,
    });
    const all = texts(root);
    expect(all).toContain(
      "Starts Mon, 5 Oct, 2026 — everyone works all days until then."
    );
    expect(all.filter((t) => t.startsWith("From "))).toEqual([
      "From Mon, 12 Oct, 2026: Sat off.",
      "From Mon, 19 Oct, 2026: Fri off.",
      "From Mon, 26 Oct, 2026: Thu off.",
    ]);
    expect(all.join("|")).not.toMatch(
      /\+\d+ more — see all in Set weekly off\./
    );
  });

  it("a live rule with more than three queued hops caps the note at three", () => {
    const hops = [
      hop("2026-10-05", [6]),
      hop("2026-10-12", [5]),
      hop("2026-10-19", [4]),
      hop("2026-10-26", [3]),
      hop("2026-11-02", [2]),
    ];
    const { root } = render({
      defaultDays: [7],
      configured: true,
      pendingHops: hops,
    });
    const all = texts(root);
    expect(all.filter((t) => t.startsWith("From "))).toEqual([
      "From Mon, 5 Oct, 2026: Sat off.",
      "From Mon, 12 Oct, 2026: Fri off.",
      "From Mon, 19 Oct, 2026: Thu off.",
    ]);
    expect(all).toContain("+2 more — see all in Set weekly off.");
    const joined = all.join("|");
    expect(joined).not.toContain("26 Oct, 2026");
    expect(joined).not.toContain("2 Nov, 2026");
  });

  it("the Set weekly off button calls onManageWeeklyOff", async () => {
    const { root, onManageWeeklyOff } = render({
      defaultDays: [7],
      configured: true,
    });
    const cta = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Set weekly off");
    await act(async () => {
      cta?.props.onPress();
    });
    expect(onManageWeeklyOff).toHaveBeenCalledTimes(1);
  });
});
