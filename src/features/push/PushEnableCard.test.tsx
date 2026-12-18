/**
 * PushEnableCard — the one-time "Enable Alerts" card on the signed-in home
 * surface. Requirements:
 *   - renders only while the permission probe says "denied" and no
 *     suppression (denied Allow, two dismissals, same-session "Later") is
 *     stored;
 *   - "Later" hides for this app session only and counts toward the
 *     two-dismissal cap;
 *   - Allow fires the OS request; granted hides; a plain denial acts like
 *     "Later"; never_ask opens Settings, then suppresses for good when the
 *     permission is still off (and simply hides if the visit to Settings
 *     granted it);
 *   - onVisibleChange reports visibility + teardown false; buttons disable
 *     while the request is in flight.
 */
import React from "react";
import ReactTestRenderer, { act } from "react-test-renderer";
import { Linking } from "react-native";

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

jest.mock("../../services/storage", () => ({
  storage: {
    getBoolean: jest.fn(),
    getNumber: jest.fn(),
    getString: jest.fn(),
    set: jest.fn(),
  },
}));

jest.mock("./notificationPermission", () => ({
  notificationPermissionState: jest.fn(),
  requestNotificationPermission: jest.fn(),
}));

import { storage } from "../../services/storage";
import {
  notificationPermissionState,
  requestNotificationPermission,
} from "./notificationPermission";
import PushCardBackdrop from "./PushCardBackdrop";
import { Button } from "../../components/ui";
import { PushEnableCard } from "./PushEnableCard";

const getBoolean = storage.getBoolean as jest.Mock;
const getNumber = storage.getNumber as jest.Mock;
const getString = storage.getString as jest.Mock;
const set = storage.set as jest.Mock;
const probe = notificationPermissionState as jest.Mock;
const request = requestNotificationPermission as jest.Mock;
const focusState = jest.requireMock("@react-navigation/native") as {
  __focusCbs: (() => void | (() => void))[];
};

const SUPPRESSED_KEY = "fenzit.push.homeEnableCardSuppressed";
const DISMISS_COUNT_KEY = "fenzit.push.homeEnableCardDismissals";
const DISMISSED_SESSION_KEY = "fenzit.push.homeEnableCardDismissedSession";

/** In-memory MMKV backing, reset per test. */
let store: Map<string, unknown>;

function mount(onVisibleChange?: (v: boolean) => void) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = ReactTestRenderer.create(
      <PushEnableCard onVisibleChange={onVisibleChange} />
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

function buttons(renderer: ReactTestRenderer.ReactTestRenderer) {
  return renderer.root.findAllByType(Button);
}

beforeEach(() => {
  jest.clearAllMocks();
  store = new Map();
  getBoolean.mockImplementation((key: string) => store.get(key));
  getNumber.mockImplementation((key: string) => store.get(key));
  getString.mockImplementation((key: string) => store.get(key));
  set.mockImplementation((key: string, value: unknown) => {
    store.set(key, value);
  });
  probe.mockResolvedValue("denied");
  request.mockResolvedValue("denied");
  jest.spyOn(Linking, "openSettings").mockResolvedValue(true as never);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("visibility gating", () => {
  it("renders nothing while the probe is pending, then shows the card when off", async () => {
    let resolveProbe!: (v: "granted" | "denied") => void;
    probe.mockReturnValue(
      new Promise((res) => {
        resolveProbe = res;
      })
    );
    const onVisibleChange = jest.fn();
    const renderer = mount(onVisibleChange);

    expect(renderer.toJSON()).toBeNull();
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);

    await act(async () => {
      resolveProbe("denied");
      await Promise.resolve();
    });

    expect(renderer.root.findAllByType(PushCardBackdrop)).toHaveLength(3);
    expect(onVisibleChange).toHaveBeenLastCalledWith(true);
    expect(
      renderer.root
        .findAllByType(require("react-native").Text)
        .map((t) => t.props.children)
    ).toEqual(
      expect.arrayContaining([
        "Enable Alerts",
        "Never miss shifts or check-ins",
      ])
    );

    act(() => renderer.unmount());
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
  });

  it("stays hidden when notifications are already granted", async () => {
    probe.mockResolvedValue("granted");
    const onVisibleChange = jest.fn();
    const renderer = mount(onVisibleChange);
    await flush();

    expect(renderer.toJSON()).toBeNull();
    expect(onVisibleChange).not.toHaveBeenCalledWith(true);
    act(() => renderer.unmount());
  });

  it("stays hidden when a prior denial suppressed the card for the install", async () => {
    store.set(SUPPRESSED_KEY, true);
    const renderer = mount();
    await flush();
    expect(renderer.toJSON()).toBeNull();
    act(() => renderer.unmount());
  });

  it("stays hidden after two dismissals", async () => {
    store.set(DISMISS_COUNT_KEY, 2);
    const renderer = mount();
    await flush();
    expect(renderer.toJSON()).toBeNull();

    // One dismissal still shows.
    store.set(DISMISS_COUNT_KEY, 1);
    const second = mount();
    await flush();
    expect(second.root.findAllByType(PushCardBackdrop).length).toBeGreaterThan(
      0
    );
    act(() => renderer.unmount());
    act(() => second.unmount());
  });

  it('"Later" hides for this launch only and counts the dismissal', async () => {
    const onVisibleChange = jest.fn();
    const renderer = mount(onVisibleChange);
    await flush();

    const later = buttons(renderer).find((b) => b.props.children === "Later")!;
    act(() => {
      later.props.onPress();
    });

    expect(renderer.toJSON()).toBeNull();
    expect(onVisibleChange).toHaveBeenLastCalledWith(false);
    expect(store.get(DISMISS_COUNT_KEY)).toBe(1);
    expect(store.get(DISMISSED_SESSION_KEY)).toEqual(expect.any(String));

    // Same launch: remounting keeps it hidden.
    act(() => renderer.unmount());
    const sameLaunch = mount();
    await flush();
    expect(sameLaunch.toJSON()).toBeNull();
    act(() => sameLaunch.unmount());

    // Next launch (different session id): it shows again while under the cap.
    store.set(DISMISSED_SESSION_KEY, "some-earlier-launch");
    const nextLaunch = mount();
    await flush();
    expect(
      nextLaunch.root.findAllByType(PushCardBackdrop).length
    ).toBeGreaterThan(0);
    act(() => nextLaunch.unmount());
  });

  it("re-probes on focus so a permission change made elsewhere updates the card", async () => {
    probe
      .mockResolvedValueOnce("denied")
      .mockResolvedValueOnce("granted")
      .mockResolvedValueOnce("denied");
    const renderer = mount();
    await flush();
    expect(
      renderer.root.findAllByType(PushCardBackdrop).length
    ).toBeGreaterThan(0);

    await refocus();
    expect(renderer.toJSON()).toBeNull();

    await refocus();
    expect(
      renderer.root.findAllByType(PushCardBackdrop).length
    ).toBeGreaterThan(0);
    act(() => renderer.unmount());
  });
});

describe("Allow flow", () => {
  it("hides once the OS request grants permission", async () => {
    request.mockResolvedValue("granted");
    probe.mockResolvedValueOnce("denied").mockResolvedValue("granted");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    await act(async () => {
      allow.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(request).toHaveBeenCalledTimes(1);
    expect(renderer.toJSON()).toBeNull();
    expect(store.get(SUPPRESSED_KEY)).toBeUndefined();
    expect(store.get(DISMISS_COUNT_KEY)).toBeUndefined();
    expect(Linking.openSettings).not.toHaveBeenCalled();
  });

  it("a plain denial is treated like Later (hidden this session, counted)", async () => {
    request.mockResolvedValue("denied");
    probe.mockResolvedValue("denied");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    await act(async () => {
      allow.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(renderer.toJSON()).toBeNull();
    expect(store.get(DISMISS_COUNT_KEY)).toBe(1);
    expect(store.get(DISMISSED_SESSION_KEY)).toEqual(expect.any(String));
    expect(store.get(SUPPRESSED_KEY)).toBeUndefined();
    expect(Linking.openSettings).not.toHaveBeenCalled();
  });

  it("never_ask opens Settings and suppresses the card for good while still off", async () => {
    request.mockResolvedValue("never_ask");
    probe.mockResolvedValue("denied");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    await act(async () => {
      allow.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(store.get(SUPPRESSED_KEY)).toBe(true);
    expect(store.get(DISMISS_COUNT_KEY)).toBeUndefined();
    expect(renderer.toJSON()).toBeNull();
  });

  it("never_ask hands off to Settings, and a grant made there hides without suppressing", async () => {
    request.mockResolvedValue("never_ask");
    probe.mockResolvedValueOnce("denied").mockResolvedValue("granted");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    await act(async () => {
      allow.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(store.get(SUPPRESSED_KEY)).toBeUndefined();
    expect(renderer.toJSON()).toBeNull();
  });

  it("never_ask warns and keeps the card when opening Settings rejects", async () => {
    (Linking.openSettings as jest.Mock).mockRejectedValueOnce(
      new Error("no settings")
    );
    request.mockResolvedValue("never_ask");
    probe.mockResolvedValue("denied");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    await act(async () => {
      allow.props.onPress();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    expect(console.warn).toHaveBeenCalled();
    // No choice was made and Settings never opened — keep the card for a retry.
    expect(store.get(SUPPRESSED_KEY)).toBeUndefined();
    expect(store.get(DISMISS_COUNT_KEY)).toBeUndefined();
    expect(renderer.toJSON()).not.toBeNull();
    const retry = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    );
    expect(retry?.props.disabled).toBe(false);
  });

  it("disables both actions and shows the busy label while the request is in flight", async () => {
    let resolveRequest!: (v: "granted" | "denied" | "never_ask") => void;
    request.mockReturnValue(
      new Promise((res) => {
        resolveRequest = res;
      })
    );
    probe.mockResolvedValue("denied");
    const renderer = mount();
    await flush();

    const allow = buttons(renderer).find(
      (b) => b.props.accessibilityLabel === "Allow Notifications"
    )!;
    act(() => {
      allow.props.onPress();
    });

    const busy = buttons(renderer);
    expect(busy.every((b) => b.props.disabled === true)).toBe(true);
    expect(busy.some((b) => b.props.children === "Please wait…")).toBe(true);

    await act(async () => {
      resolveRequest("denied");
      await Promise.resolve();
      await Promise.resolve();
    });
    // Denied settles like Later → hidden (no busy button left on screen).
    expect(renderer.toJSON()).toBeNull();
  });
});
