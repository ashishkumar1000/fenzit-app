/**
 * Tests for the DS `Sheet` presentation contract: the controlled `visible`
 * prop drives the native `present()`/`dismiss()` calls through the ref, and
 * a native dismissal (drag-down, Android back) flows back through `onClose` —
 * while a programmatic close (parent flipped `visible`) must not call
 * `onClose` a second time. Uses the library's own mock (wired globally in
 * jest.setup.js), whose instances record present/dismiss calls.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { StyleSheet, Text } from "react-native";
import { spacing } from "../../theme";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { TrueSheet } from "@lodev09/react-native-true-sheet";
import { Sheet, type SheetProps } from "./Sheet";

const baseProps = {
  title: "Test sheet",
  children: <Text>body</Text>,
} satisfies Omit<SheetProps, "visible" | "onClose">;

/** The Sheet's pinned footer carries the system bottom inset
 *  (SafeAreaProvider contract, as at app root) — zero insets here. Every
 *  tree root must wear the provider: `renderer.update()` REPLACES the
 *  initial element, so an update carrying a bare `<Sheet>` would drop it. */
function safeWrap(sheet: React.ReactElement<typeof Sheet>) {
  return (
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 0, height: 0 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      {sheet}
    </SafeAreaProvider>
  );
}

function renderSheet(props: Parameters<typeof Sheet>[0]) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(safeWrap(<Sheet {...props} />));
  });
  return renderer;
}

/** The mock TrueSheet class instance records present/dismiss jest calls. */
function nativeCalls(root: ReactTestRenderer.ReactTestInstance) {
  const instance = root.findByType(TrueSheet).instance as {
    present: jest.Mock;
    dismiss: jest.Mock;
  };
  return { present: instance.present, dismiss: instance.dismiss };
}

it("presents only once `visible` flips to true", () => {
  const renderer = renderSheet({
    ...baseProps,
    visible: false,
    onClose: () => {},
  });
  expect(nativeCalls(renderer.root).present).not.toHaveBeenCalled();

  act(() => {
    renderer.update(
      safeWrap(<Sheet {...baseProps} visible onClose={() => {}} />)
    );
  });
  expect(nativeCalls(renderer.root).present).toHaveBeenCalledTimes(1);
});

it("dismisses when `visible` flips back to false", () => {
  const renderer = renderSheet({
    ...baseProps,
    visible: true,
    onClose: () => {},
  });
  expect(nativeCalls(renderer.root).dismiss).not.toHaveBeenCalled();

  act(() => {
    renderer.update(
      safeWrap(<Sheet {...baseProps} visible={false} onClose={() => {}} />)
    );
  });
  expect(nativeCalls(renderer.root).dismiss).toHaveBeenCalledTimes(1);
});

it("routes a native dismissal (drag-down, back) through onClose", () => {
  const onClose = jest.fn();
  const renderer = renderSheet({ ...baseProps, visible: true, onClose });

  act(() => {
    renderer.root.findByType(TrueSheet).props.onDidDismiss();
  });

  expect(onClose).toHaveBeenCalledTimes(1);
});

it("does not re-run onClose when a programmatic close settles natively", () => {
  const onClose = jest.fn();
  const renderer = renderSheet({ ...baseProps, visible: true, onClose });

  act(() => {
    renderer.update(
      safeWrap(<Sheet {...baseProps} visible={false} onClose={onClose} />)
    );
  });
  // The native side still fires `onDidDismiss` after the programmatic
  // `dismiss()` — the guard must swallow it, or the parent's close handler
  // (e.g. a form reset) would run twice.
  act(() => {
    renderer.root.findByType(TrueSheet).props.onDidDismiss();
  });

  expect(onClose).not.toHaveBeenCalled();
});

it("renders the title and content while closed (stays mounted)", () => {
  const root = renderSheet({
    ...baseProps,
    visible: false,
    onClose: () => {},
    subtitle: "Sub",
  }).root;

  const texts = root.findAllByType(Text).map((t) => t.props.children);
  expect(texts).toContain("Test sheet");
  expect(texts).toContain("Sub");
  expect(texts).toContain("body");
});

describe("a sheet that keeps its own stages (back steps, never tears down)", () => {
  it("onBackStep blocks the native dismissal and consumes the press", () => {
    const onBackStep = jest.fn();
    const renderer = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
      onBackStep,
    });
    const sheet = renderer.root.findByType(TrueSheet);
    // TrueSheet dismisses natively BEFORE JS hears back — a stage can only
    // catch the press if the native dismissal is blocked first.
    expect(sheet.props.dismissible).toBe(false);
    expect(sheet.props.onBackPress()).toBe(true);
    expect(onBackStep).toHaveBeenCalledTimes(1);
  });

  it("at the sheet root (no stage) back dismisses the sheet as usual", () => {
    const renderer = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
    });
    const sheet = renderer.root.findByType(TrueSheet);
    expect(sheet.props.dismissible).toBe(true);
    // No interceptor: TrueSheet's own handler dismisses and reports true.
    expect(sheet.props.onBackPress).toBeUndefined();
  });

  it("mid-submit (dismissible={false}, no stage) the press is swallowed — never handed to the screen", () => {
    const onClose = jest.fn();
    const renderer = renderSheet({
      ...baseProps,
      visible: true,
      onClose,
      dismissible: false,
    });
    const sheet = renderer.root.findByType(TrueSheet);
    expect(sheet.props.onBackPress()).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("footer clearance (UX finding 10)", () => {
  const footerNode = (r: ReactTestRenderer.ReactTestRenderer) =>
    r.root.findAll(
      (n) => typeof n.props?.onLayout === "function" && n.props?.style
    )[0];
  const paddedBy = (r: ReactTestRenderer.ReactTestRenderer, px: number) =>
    r.root.findAll(
      (n) =>
        (
          StyleSheet.flatten(n.props?.style) as
            { paddingBottom?: number } | undefined
        )?.paddingBottom ===
        spacing.s4 + px
    ).length > 0;

  it("pads the content by the measured footer height so the last field is never covered", () => {
    const r = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
      footer: <Text>Save</Text>,
    });
    act(() =>
      footerNode(r).props.onLayout({ nativeEvent: { layout: { height: 84 } } })
    );
    expect(paddedBy(r, 84)).toBe(true);
  });

  it("releases the clearance when the footer goes away", () => {
    const r = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
      footer: <Text>Save</Text>,
    });
    act(() =>
      footerNode(r).props.onLayout({ nativeEvent: { layout: { height: 84 } } })
    );
    act(() => {
      r.update(safeWrap(<Sheet {...baseProps} visible onClose={() => {}} />));
    });
    expect(paddedBy(r, 84)).toBe(false);
  });

  it("adds no extra padding on a scrollable sheet (it scrolls past the footer itself)", () => {
    const r = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
      scrollable: true,
      footer: <Text>Save</Text>,
    });
    act(() =>
      footerNode(r).props.onLayout({ nativeEvent: { layout: { height: 84 } } })
    );
    expect(paddedBy(r, 84)).toBe(false);
  });
});

describe("grabber", () => {
  it("shows the drag grabber by default", () => {
    const r = renderSheet({ ...baseProps, visible: true, onClose: () => {} });
    expect(r.root.findByType(TrueSheet).props.grabber).toBe(true);
  });

  it("can hide the grabber for a stage whose drag-down is blocked", () => {
    // Device finding 2026-12-01: a stage sets `onBackStep`, which makes the
    // sheet non-dismissible, so a visible grabber there promises a drag the
    // native sheet ignores. The stage hides it; the root stage shows it.
    const r = renderSheet({
      ...baseProps,
      visible: true,
      onClose: () => {},
      onBackStep: () => {},
      grabber: false,
    });
    expect(r.root.findByType(TrueSheet).props.grabber).toBe(false);
  });
});
