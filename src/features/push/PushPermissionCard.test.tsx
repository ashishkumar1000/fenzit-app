/**
 * PushPermissionCard — the inbox's inline "Notifications are off" card.
 * Requirements:
 *   - probes on focus: hidden while checking and when already granted,
 *     shown when denied (every focus shows it again while off);
 *   - Allow fires the OS request; never_ask opens Settings first, then the
 *     card re-probes and hides only when permission is actually granted;
 *   - a denial leaves the card visible (the only way back is Allow/Settings);
 *   - the button disables + shows the busy label while the request runs.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { Linking, Text } from "react-native";

jest.mock("@react-navigation/native", () => {
  const ReactLib = require("react");
  const cbs: (() => void | (() => void))[] = [];
  return {
    __esModule: true,
    useFocusEffect: (cb: () => void | (() => void)) => {
      cbs.push(cb);
      ReactLib.useEffect(cb, [cb]);
    },
    __focusCbs: cbs,
  };
});

jest.mock("react-native-svg", () => {
  const Mock = () => null;
  return new Proxy(
    { __esModule: true, default: Mock, Circle: Mock },
    {
      get: (target, prop) =>
        prop in target ? target[prop as keyof typeof target] : () => null,
    }
  );
});

jest.mock("./notificationPermission", () => ({
  notificationPermissionState: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));

import {
  notificationPermissionState,
  requestNotificationPermission,
} from "./notificationPermission";
import PushCardBackdrop from "./PushCardBackdrop";
import { Button } from "../../components/ui";
import { PushPermissionCard } from "./PushPermissionCard";

const probe = notificationPermissionState as jest.Mock;
const request = requestNotificationPermission as jest.Mock;
const focusState = jest.requireMock("@react-navigation/native") as {
  __focusCbs: (() => void | (() => void))[];
};

function mount() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(
      React.createElement(PushPermissionCard)
    );
  });
  return renderer;
}

async function flush() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

/** Re-fires the latest focus callback, as returning to the screen does. */
async function refocus() {
  const cb = focusState.__focusCbs[focusState.__focusCbs.length - 1];
  if (!cb) throw new Error("no focus callback registered");
  await act(async () => {
    cb();
    await Promise.resolve();
    await Promise.resolve();
  });
}

const allowButton = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root
    .findAllByType(Button)
    .find((b) => b.props.accessibilityLabel === "Allow Notifications")!;

beforeEach(() => {
  jest.clearAllMocks();
  probe.mockResolvedValue("denied");
  request.mockResolvedValue("denied");
  jest.spyOn(Linking, "openSettings").mockResolvedValue(true as never);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("PushPermissionCard", () => {
  it("renders nothing while checking, then shows the card while off", async () => {
    let resolveProbe!: (v: "granted" | "denied") => void;
    probe.mockReturnValue(
      new Promise((res) => {
        resolveProbe = res;
      })
    );
    const renderer = mount();
    expect(renderer.toJSON()).toBeNull();

    await act(async () => {
      resolveProbe("denied");
      await Promise.resolve();
    });

    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    const texts = renderer.root
      .findAllByType(Text)
      .map((t) => t.props.children);
    expect(texts).toEqual(
      expect.arrayContaining([
        "Notifications are off",
        "Job and leave alerts, even when the app is closed.",
        "Allow",
      ])
    );
    act(() => renderer.unmount());
  });

  it("hides when permission is already granted", async () => {
    probe.mockResolvedValue("granted");
    const renderer = mount();
    await flush();
    expect(renderer.toJSON()).toBeNull();
    act(() => renderer.unmount());
  });

  it("re-probes on focus so a permission change made elsewhere updates the card", async () => {
    probe
      .mockResolvedValueOnce("denied")
      .mockResolvedValueOnce("granted")
      .mockResolvedValueOnce("denied");
    const renderer = mount();
    await flush();
    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);

    await refocus();
    expect(renderer.toJSON()).toBeNull();

    await refocus();
    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    act(() => renderer.unmount());
  });

  it("Allow with a grant hides the card", async () => {
    probe.mockResolvedValueOnce("denied").mockResolvedValue("granted");
    request.mockResolvedValue("granted");
    const renderer = mount();
    await flush();

    await act(async () => {
      allowButton(renderer).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(renderer.toJSON()).toBeNull();
    expect(Linking.openSettings).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("Allow with a plain denial keeps the card visible", async () => {
    probe.mockResolvedValue("denied");
    request.mockResolvedValue("denied");
    const renderer = mount();
    await flush();

    await act(async () => {
      allowButton(renderer).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    expect(Linking.openSettings).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("never_ask opens Settings; still denied afterwards → card stays; granted → hides", async () => {
    probe.mockResolvedValueOnce("denied").mockResolvedValue("denied");
    request.mockResolvedValue("never_ask");
    const renderer = mount();
    await flush();

    await act(async () => {
      allowButton(renderer).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    act(() => renderer.unmount());

    // Next focus: still-denied probe shows the card; Allow → never_ask →
    // Settings → this time the re-probe says granted → hidden.
    probe.mockResolvedValueOnce("denied").mockResolvedValue("granted");
    const second = mount();
    await flush();
    expect(second.root.findAllByType(PushCardBackdrop)).toHaveLength(3);

    await act(async () => {
      allowButton(second).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(Linking.openSettings).toHaveBeenCalledTimes(2);
    expect(second.toJSON()).toBeNull();
    act(() => second.unmount());
  });

  it("never_ask still re-probes and settles the button when opening Settings rejects", async () => {
    (Linking.openSettings as jest.Mock).mockRejectedValueOnce(
      new Error("no settings")
    );
    probe.mockResolvedValueOnce("denied").mockResolvedValueOnce("denied");
    request.mockResolvedValue("never_ask");
    const renderer = mount();
    await flush();

    await act(async () => {
      allowButton(renderer).props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalled();
    expect(probe).toHaveBeenCalledTimes(2);
    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    const button = allowButton(renderer);
    expect(button.props.disabled).toBe(false);
    expect(button.props.children).toBe("Allow");
    act(() => renderer.unmount());
  });

  it("disables the button and shows the busy label while the request is in flight", async () => {
    let resolveRequest!: (v: "granted" | "denied" | "never_ask") => void;
    request.mockReturnValue(
      new Promise((res) => {
        resolveRequest = res;
      })
    );
    const renderer = mount();
    await flush();

    act(() => {
      allowButton(renderer).props.onPress();
    });

    const button = allowButton(renderer);
    expect(button.props.disabled).toBe(true);
    expect(button.props.children).toBe("Please wait…");

    await act(async () => {
      resolveRequest("granted");
      probe.mockResolvedValue("granted");
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(renderer.toJSON()).toBeNull();
    act(() => renderer.unmount());
  });
});
