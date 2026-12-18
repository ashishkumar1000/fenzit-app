/**
 * useScrollFieldIntoView — behavioural contract for the focus-scroll hook:
 *  - a focused field is scrolled clear of the keyboard after the settle
 *    delay, accounting for current scroll offset and the 120dp top gap;
 *  - the computed y never goes negative (fields near the top);
 *  - a non-native field target (numeric id) is ignored;
 *  - rapid focus changes cancel the earlier pending scroll (latest wins);
 *  - unmounting cancels a pending scroll so it can never fire after teardown.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { useScrollFieldIntoView } from "./useScrollFieldIntoView";

type Hook = ReturnType<typeof useScrollFieldIntoView>;

let hook: Hook;

function Probe() {
  hook = useScrollFieldIntoView();
  return null;
}

function fakeScroll(scrollTop: number) {
  return {
    measureInWindow: jest.fn((cb: (x: number, y: number) => void) =>
      cb(0, scrollTop)
    ),
    scrollTo: jest.fn(),
  };
}

function fakeField(fieldTop: number) {
  return {
    measureInWindow: jest.fn((cb: (x: number, y: number) => void) =>
      cb(0, fieldTop)
    ),
  };
}

function focusEvent(field: unknown) {
  return {
    currentTarget: field,
  } as unknown as Parameters<Hook["onFieldFocus"]>[0];
}

function scrollEvent(y: number) {
  return {
    nativeEvent: { contentOffset: { x: 0, y } },
  } as unknown as Parameters<Hook["onScroll"]>[0];
}

function mount() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<Probe />);
  });
  return renderer;
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useScrollFieldIntoView", () => {
  it("scrolls the focused field clear of the keyboard after the settle delay", () => {
    const renderer = mount();
    const scroll = fakeScroll(100);
    const field = fakeField(400);
    hook.scrollRef.current = scroll as never;

    act(() => hook.onScroll(scrollEvent(50)));
    act(() => hook.onFieldFocus(focusEvent(field)));

    // Nothing fires before the keyboard has settled.
    expect(scroll.scrollTo).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(150);
    });

    // fieldTop(400) - scrollTop(100) + scrollY(50) - gap(120) = 230
    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 230, animated: true });
    act(() => renderer.unmount());
  });

  it("clamps the scroll target at zero when the field is near the top", () => {
    const renderer = mount();
    const scroll = fakeScroll(0);
    const field = fakeField(60);
    hook.scrollRef.current = scroll as never;

    act(() => hook.onFieldFocus(focusEvent(field)));
    act(() => {
      jest.advanceTimersByTime(150);
    });

    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
    act(() => renderer.unmount());
  });

  it("ignores a numeric (host id) currentTarget", () => {
    const renderer = mount();
    const scroll = fakeScroll(0);
    hook.scrollRef.current = scroll as never;

    act(() => hook.onFieldFocus(focusEvent(17)));
    act(() => {
      jest.advanceTimersByTime(150);
    });

    expect(scroll.scrollTo).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("latest focus wins — an earlier pending scroll is cancelled", () => {
    const renderer = mount();
    const scroll = fakeScroll(0);
    const first = fakeField(900);
    const second = fakeField(300);
    hook.scrollRef.current = scroll as never;

    act(() => hook.onFieldFocus(focusEvent(first)));
    act(() => {
      jest.advanceTimersByTime(100);
    });
    act(() => hook.onFieldFocus(focusEvent(second)));
    act(() => {
      jest.advanceTimersByTime(150);
    });

    expect(first.measureInWindow).not.toHaveBeenCalled();
    expect(second.measureInWindow).toHaveBeenCalledTimes(1);
    expect(scroll.scrollTo).toHaveBeenCalledTimes(1);
    expect(scroll.scrollTo).toHaveBeenCalledWith({ y: 180, animated: true });
    act(() => renderer.unmount());
  });

  it("does not scroll when the scroll view ref is gone by the settle time", () => {
    const renderer = mount();
    const field = fakeField(400);
    act(() => hook.onFieldFocus(focusEvent(field)));
    act(() => {
      jest.advanceTimersByTime(150);
    });
    expect(field.measureInWindow).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("unmounting cancels a pending focus scroll", () => {
    const renderer = mount();
    const scroll = fakeScroll(0);
    const field = fakeField(400);
    hook.scrollRef.current = scroll as never;

    act(() => hook.onFieldFocus(focusEvent(field)));
    act(() => renderer.unmount());
    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(field.measureInWindow).not.toHaveBeenCalled();
    expect(scroll.scrollTo).not.toHaveBeenCalled();
  });
});
