/**
 * AttendanceAccessStates — the pushed host's explicit states:
 *  - AttendanceNotSetUp explains the state with no CTA;
 *  - AttendanceAccessUnavailable wires its Retry CTA;
 *  - useAccessStuck flips after ACCESS_STUCK_MS while waiting, re-arms on
 *    restart, and never sticks when not waiting.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import { Button } from "../../../components/ui";
import {
  ACCESS_STUCK_MS,
  AttendanceAccessUnavailable,
  AttendanceNotSetUp,
  useAccessStuck,
} from "./AttendanceAccessStates";

const texts = (root: ReactTestRenderer.ReactTestInstance) =>
  root.findAllByType(Text).map((t) => String(t.props.children));

describe("AttendanceAccessStates components", () => {
  it("AttendanceNotSetUp renders the copy and no Retry CTA", () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = create(<AttendanceNotSetUp />);
    });
    expect(texts(r.root)).toContain("Attendance isn't set up for you yet.");
    expect(
      r.root.findAllByType(Button).filter((b) => b.props.children === "Retry")
    ).toHaveLength(0);
    act(() => r.unmount());
  });

  it("AttendanceAccessUnavailable's Retry calls onRetry", async () => {
    const onRetry = jest.fn();
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = create(<AttendanceAccessUnavailable onRetry={onRetry} />);
    });
    const retry = r.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry");
    expect(retry).toBeDefined();
    await act(async () => {
      retry?.props.onPress();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
    act(() => r.unmount());
  });
});

describe("useAccessStuck", () => {
  let latest: [boolean, () => void];

  function Probe({ waiting }: { waiting: boolean }) {
    latest = useAccessStuck(waiting);
    return null;
  }

  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("flips to stuck after the timeout and restart re-arms the timer", () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = create(<Probe waiting />);
    });
    expect(latest![0]).toBe(false);

    act(() => {
      jest.advanceTimersByTime(ACCESS_STUCK_MS - 1);
    });
    expect(latest![0]).toBe(false);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(latest![0]).toBe(true);

    act(() => latest![1]());
    expect(latest![0]).toBe(false);
    act(() => {
      jest.advanceTimersByTime(ACCESS_STUCK_MS);
    });
    expect(latest![0]).toBe(true);
    act(() => r.unmount());
  });

  it("clears a prior stuck state when waiting flips false and never sticks while false", () => {
    let r!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      r = create(<Probe waiting />);
    });
    act(() => {
      jest.advanceTimersByTime(ACCESS_STUCK_MS);
    });
    expect(latest![0]).toBe(true);

    act(() => {
      r.update(<Probe waiting={false} />);
    });
    expect(latest![0]).toBe(false);
    act(() => {
      jest.advanceTimersByTime(ACCESS_STUCK_MS * 2);
    });
    expect(latest![0]).toBe(false);
    act(() => r.unmount());
  });
});
