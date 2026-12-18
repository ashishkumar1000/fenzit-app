/**
 * PickerCentrePin reduce-motion contract:
 *  - when the OS reduce-motion setting is on, the chip and beacon skip their
 *    animations (no spring, no loop) but still render their content;
 *  - when the preference probe rejects, it falls back to motion;
 *  - if the component unmounts before the preference resolves, no animation
 *    is started afterwards.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AccessibilityInfo, Animated, Text } from "react-native";
import PickerCentrePin from "./PickerCentrePin";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

function mount(
  props: Partial<React.ComponentProps<typeof PickerCentrePin>> = {}
) {
  let r!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    r = create(
      <PickerCentrePin
        servicesOff={false}
        isPanning={false}
        mapFailed={false}
        hasPin
        {...props}
      />
    );
  });
  return r;
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe("PickerCentrePin reduced motion", () => {
  it("skips spring + loop animations but still renders the chip", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(true);
    const spring = jest.spyOn(Animated, "spring");
    const loop = jest.spyOn(Animated, "loop");

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = mount();
      await flush();
    });

    expect(spring).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
    const texts = renderer.root
      .findAllByType(Text)
      .map((t) => String(t.props.children));
    expect(texts).toContain("Drag map to move pin");
    act(() => renderer.unmount());
  });

  it("falls back to normal motion when the preference read rejects", async () => {
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockRejectedValue(new Error("unavailable"));
    const spring = jest.spyOn(Animated, "spring");
    const loop = jest.spyOn(Animated, "loop");

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = mount();
      await flush();
    });

    expect(spring).toHaveBeenCalledTimes(1);
    expect(loop).toHaveBeenCalledTimes(1);
    act(() => renderer.unmount());
  });

  it("does not start animations after unmount resolves the preference probe", async () => {
    const pending = deferred<boolean>();
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockReturnValue(pending.promise);
    const spring = jest.spyOn(Animated, "spring");
    const loop = jest.spyOn(Animated, "loop");

    const renderer = mount();
    act(() => renderer.unmount());
    await act(async () => {
      pending.resolve(false);
      await flush();
    });

    expect(spring).not.toHaveBeenCalled();
    expect(loop).not.toHaveBeenCalled();
  });
});
