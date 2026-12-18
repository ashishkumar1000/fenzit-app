/**
 * App.tsx composition seams not covered by the role-gate / 401 suites:
 *  - mount-time service calls and the three AppState foreground listeners
 *    (server config refresh, admin profile reload, session sync) and their
 *    role guards (employees never reload the profile);
 *  - the registered 402 subscription-expired / 403 forbidden / 401 unauthorized
 *    handlers from the service layer;
 *  - the force-update roadblock dominating maintenance banner, subscription
 *    card and trial surfaces;
 *  - trial surfaces rendering even when the profile id is absent (stable
 *    fallback React key);
 *  - the boot splash hiding only after its animation ends.
 */
let mockOnboarding = {
  welcomeDone: true,
  intent: null as null | "company_admin" | "employee",
  firstRunDone: true,
  completeWelcome: jest.fn(),
  completeFirstRun: jest.fn(),
};
let mockAuth: {
  status: "pending" | "done";
  session: {
    role: "company_admin" | "employee" | "viewer" | null;
    tenantId: string | null;
    platformAdmin: boolean;
    isOwner: boolean | null;
  } | null;
  complete: jest.Mock;
} = { status: "done", session: null, complete: jest.fn() };
let mockGetSession: typeof mockAuth.session = null;
let mockConfig = {
  maintenance_banner: "",
  support_email: "hello@fenzit.com",
  support_phone: "+91 92792 30451",
};
let mockRule = {
  minVersion: "1.0.0",
  message: "Please update.",
  storeUrl: "",
};
let mockUpdateRequired = false;
let mockProfile: Record<string, unknown> | null = null;
let mockForbiddenCallback: (() => void) | null = null;
const mockTrialRenders = { mounts: 0, unmounts: 0 };

jest.mock("./features/splash", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    AnimatedBootSplash: (props: { onAnimationEnd: () => void }) =>
      React.createElement(Text, { testID: "boot-splash" }, "splash"),
  };
});
jest.mock("./navigation/RootNavigator", () => ({
  __esModule: true,
  default: function RootNavigator() {
    return null;
  },
}));
jest.mock("./navigation/TechnicianRootNavigator", () => ({
  __esModule: true,
  default: function TechnicianRootNavigator() {
    return null;
  },
}));
jest.mock("./navigation/navigationRef", () => ({
  navigationRef: { current: null },
}));
jest.mock("./features/onboarding", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    useOnboarding: () => mockOnboarding,
    WelcomeFlow: () =>
      React.createElement(Text, { testID: "welcome-flow" }, "welcome"),
    FirstRunFlow: (props: Record<string, unknown>) =>
      React.createElement(Text, { testID: "first-run-flow" }, "first run"),
    mismatchNotice: (intent: unknown, role: unknown) =>
      `mismatch:${String(intent)}:${String(role)}`,
  };
});
jest.mock("./features/auth", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    ...jest.requireActual("./features/auth/roles"),
    ...jest.requireActual("./features/auth/useRole"),
    AuthFlow: (props: Record<string, unknown>) =>
      React.createElement(Text, { testID: "auth-flow" }, "auth"),
    NoAccessScreen: (props: { platformAdmin: boolean }) =>
      React.createElement(
        Text,
        {
          testID: "no-access",
          accessibilityLabel: String(props.platformAdmin),
        },
        "no access"
      ),
    useAuth: () => mockAuth,
    expireSession: jest.fn(),
    revokeCompanyAccess: jest.fn(),
  };
});
jest.mock("./features/auth/useAuth", () => ({
  ...jest.requireActual("./features/auth/useAuth"),
  getSession: () => mockGetSession,
}));
jest.mock("./features/auth/membershipCheck", () => ({
  checkMembershipAfterForbidden: jest.fn((cb: () => void) => {
    mockForbiddenCallback = cb;
  }),
}));
jest.mock("./features/auth/sessionSync", () => ({
  syncSessionFromServer: jest.fn(),
}));
jest.mock("./features/remoteConfig", () => {
  const React = require("react");
  const { Text } = require("react-native");
  return {
    useRemoteConfig: () => mockConfig,
    isVersionUnsupported: () => mockUpdateRequired,
    isSubscriptionExpired: (validUntil: string | null, now: number) =>
      typeof validUntil === "string" && Date.parse(validUntil) < now,
    MaintenanceBanner: (props: { text: string }) =>
      React.createElement(Text, { testID: "maintenance-banner" }, props.text),
    ForcedUpdateScreen: (props: Record<string, unknown>) =>
      React.createElement(
        Text,
        { testID: "forced-update" },
        `${String(props.requiredVersion)}|${String(props.message)}|${String(props.storeUrl)}`
      ),
    SubscriptionExpiredScreen: (props: Record<string, unknown>) =>
      React.createElement(
        Text,
        { testID: "subscription-expired-screen" },
        `${String(props.supportEmail)}|${String(props.supportPhone)}`
      ),
  };
});
jest.mock("./features/profile/useMyProfile", () => ({
  loadMyProfile: jest.fn(),
  useMyProfileSnapshot: () => mockProfile,
}));
jest.mock("./features/trial", () => {
  const React = require("react");
  const { Text } = require("react-native");
  function TrialSurfaces() {
    React.useEffect(() => {
      mockTrialRenders.mounts += 1;
      return () => {
        mockTrialRenders.unmounts += 1;
      };
    }, []);
    return React.createElement(Text, { testID: "trial-surfaces" }, "trial");
  }
  return { TrialSurfaces };
});
jest.mock("./features/notifications/RealtimeBridge", () => ({
  RealtimeBridge: () => null,
}));
jest.mock("./features/push", () => ({
  FirebaseBridge: () => null,
  flushPendingPushTap: jest.fn(),
  unregisterPush: jest.fn(),
}));
jest.mock("./features/push/pendingTapTarget", () => ({
  claimLaunchTap: jest.fn(),
}));
jest.mock("./services", () => ({
  getForceUpdateRule: () => mockRule,
  refreshRemoteConfig: jest.fn(),
  runAllResets: jest.fn(),
  setOnForbidden: jest.fn(),
  setOnSubscriptionExpired: jest.fn(),
  setOnUnauthorized: jest.fn(),
  storage: { remove: jest.fn() },
}));
jest.mock("./services/telemetry", () => ({ logEvent: jest.fn() }));
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const React = require("react");
  return {
    ...actual,
    SafeAreaProvider: (props: { children?: unknown }) =>
      React.createElement(React.Fragment, null, props.children),
    useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 0, height: 0 }),
  };
});

import React from "react";
import { AppState } from "react-native";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import App from "./App";
import { AnimatedBootSplash } from "./features/splash";
import { FirstRunFlow } from "./features/onboarding";
import { checkMembershipAfterForbidden } from "./features/auth/membershipCheck";
import { syncSessionFromServer } from "./features/auth/sessionSync";
import { loadMyProfile } from "./features/profile/useMyProfile";
import { claimLaunchTap } from "./features/push/pendingTapTarget";
import { unregisterPush } from "./features/push";
import {
  setOnForbidden,
  setOnSubscriptionExpired,
  setOnUnauthorized,
  runAllResets,
  refreshRemoteConfig,
} from "./services";
import { logEvent } from "./services/telemetry";
import { expireSession, revokeCompanyAccess } from "./features/auth";

const refreshRemoteConfigMock = refreshRemoteConfig as jest.Mock;
const loadMyProfileMock = loadMyProfile as jest.Mock;
const syncMock = syncSessionFromServer as jest.Mock;
const setOnSubscriptionExpiredMock = setOnSubscriptionExpired as jest.Mock;
const setOnForbiddenMock = setOnForbidden as jest.Mock;
const setOnUnauthorizedMock = setOnUnauthorized as jest.Mock;
const runAllResetsMock = runAllResets as jest.Mock;
const unregisterPushMock = unregisterPush as jest.Mock;
const claimLaunchTapMock = claimLaunchTap as jest.Mock;
const logEventMock = logEvent as jest.Mock;
const expireSessionMock = expireSession as jest.Mock;
const revokeCompanyAccessMock = revokeCompanyAccess as jest.Mock;
const checkMembershipMock = checkMembershipAfterForbidden as jest.Mock;

const PAST = "2026-01-01T00:00:00.000Z";
const FUTURE = "2099-01-01T00:00:00.000Z";

type Role = "company_admin" | "employee" | "viewer";

function session(role: Role, isOwner = false) {
  return {
    role,
    tenantId: "t1",
    platformAdmin: false,
    isOwner,
  };
}

let listeners: Array<(state: string) => void> = [];
let current: ReactTestRenderer | null = null;

function setOnboarding(overrides: Partial<typeof mockOnboarding> = {}): void {
  mockOnboarding = {
    welcomeDone: true,
    intent: null,
    firstRunDone: true,
    completeWelcome: jest.fn(),
    completeFirstRun: jest.fn(),
    ...overrides,
  };
}

function setAuth(role: Role | null, status: "done" | "pending" = "done") {
  mockAuth = {
    status,
    session: role ? session(role) : null,
    complete: jest.fn(),
  };
  mockGetSession = mockAuth.session;
}

function renderApp(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<App />);
  });
  current = renderer;
  return renderer;
}

function fireAppState(state: string): void {
  act(() => {
    for (const listener of [...listeners]) listener(state);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  listeners = [];
  mockForbiddenCallback = null;
  mockTrialRenders.mounts = 0;
  mockTrialRenders.unmounts = 0;
  jest
    .spyOn(AppState, "addEventListener")
    .mockImplementation((type, handler) => {
      listeners.push(handler as unknown as (state: string) => void);
      return { remove: jest.fn() } as never;
    });
  mockConfig = {
    maintenance_banner: "",
    support_email: "hello@fenzit.com",
    support_phone: "+91 92792 30451",
  };
  mockRule = {
    minVersion: "1.0.0",
    message: "Please update.",
    storeUrl: "",
  };
  mockUpdateRequired = false;
  mockProfile = null;
  setOnboarding();
  setAuth("company_admin");
  mockGetSession = session("company_admin");
  checkMembershipMock.mockImplementation((cb: () => void) => {
    mockForbiddenCallback = cb;
  });
  unregisterPushMock.mockResolvedValue(undefined);
});

afterEach(() => {
  if (current) {
    act(() => current?.unmount());
    current = null;
  }
  (AppState.addEventListener as unknown as jest.Mock).mockRestore?.();
  jest.restoreAllMocks();
});

describe("App mount and foreground listeners", () => {
  it("refreshes remote config, logs app_open and loads an admin profile on mount", () => {
    setAuth("company_admin");
    mockProfile = {
      id: "u1",
      subscription: { access: "active", validUntil: FUTURE },
    };

    renderApp();

    expect(refreshRemoteConfigMock).toHaveBeenCalledTimes(1);
    expect(logEventMock).toHaveBeenCalledWith("app_open");
    expect(loadMyProfileMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledTimes(1);
    // A session with company access spends the launch tap in its bridge.
    expect(claimLaunchTapMock).not.toHaveBeenCalled();
  });

  it("foreground active re-runs config refresh, admin profile reload and session sync", () => {
    setAuth("company_admin");
    mockProfile = {
      id: "u1",
      subscription: { access: "active", validUntil: FUTURE },
    };
    renderApp();
    refreshRemoteConfigMock.mockClear();
    loadMyProfileMock.mockClear();
    syncMock.mockClear();

    fireAppState("active");

    expect(refreshRemoteConfigMock).toHaveBeenCalledTimes(1);
    expect(loadMyProfileMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledTimes(1);

    fireAppState("background");

    expect(refreshRemoteConfigMock).toHaveBeenCalledTimes(1);
    expect(loadMyProfileMock).toHaveBeenCalledTimes(1);
    expect(syncMock).toHaveBeenCalledTimes(1);
  });

  it("an employee session never loads the admin profile on mount or foreground", () => {
    setAuth("employee");
    renderApp();

    expect(loadMyProfileMock).not.toHaveBeenCalled();
    expect(syncMock).toHaveBeenCalledTimes(1);

    fireAppState("active");

    expect(refreshRemoteConfigMock).toHaveBeenCalledTimes(2);
    expect(loadMyProfileMock).not.toHaveBeenCalled();
    expect(syncMock).toHaveBeenCalledTimes(2);
  });

  it("does not sync the session while auth is still pending", () => {
    setOnboarding({ welcomeDone: false });
    setAuth(null, "pending");

    renderApp();

    // Pending auth: no session sync listener is registered.
    expect(syncMock).not.toHaveBeenCalled();
    fireAppState("active");
    expect(syncMock).not.toHaveBeenCalled();
  });

  it("registers the session sync listener for a signed-out launch once auth is done", () => {
    setOnboarding({ welcomeDone: false });
    setAuth(null, "done");

    renderApp();

    // Signed-out done/null: the effect still registers its listener; the
    // session sync itself no-ops with no session.
    expect(syncMock).toHaveBeenCalledTimes(1);
    fireAppState("active");
    expect(syncMock).toHaveBeenCalledTimes(2);
  });

  it("claims an unconsumed launch tap when the session has no company access", () => {
    mockAuth = { status: "done", session: null, complete: jest.fn() };
    mockGetSession = null;

    renderApp();

    expect(claimLaunchTapMock).toHaveBeenCalledTimes(1);
  });
});

describe("registered service handlers (402 / 403 / 401)", () => {
  it("the 402 subscription-expired handler reloads the admin profile with force", () => {
    setAuth("company_admin");
    mockProfile = {
      id: "u1",
      subscription: { access: "active", validUntil: FUTURE },
    };
    renderApp();
    loadMyProfileMock.mockClear();
    const handler = setOnSubscriptionExpiredMock.mock.calls[0][0] as () => void;

    act(() => handler());

    expect(loadMyProfileMock).toHaveBeenCalledWith({ force: true });
  });

  it("the 402 handler does nothing for an employee session", () => {
    setAuth("employee");
    renderApp();
    loadMyProfileMock.mockClear();
    const handler = setOnSubscriptionExpiredMock.mock.calls[0][0] as () => void;

    act(() => handler());

    expect(loadMyProfileMock).not.toHaveBeenCalled();
  });

  it("the 403 handler re-checks membership and only then resets stores + revokes access", () => {
    renderApp();
    const handler = setOnForbiddenMock.mock.calls[0][0] as () => void;

    act(() => handler());

    expect(checkMembershipMock).toHaveBeenCalledTimes(1);
    expect(runAllResetsMock).not.toHaveBeenCalled();
    expect(revokeCompanyAccessMock).not.toHaveBeenCalled();

    act(() => mockForbiddenCallback?.());

    expect(runAllResetsMock).toHaveBeenCalledTimes(1);
    expect(revokeCompanyAccessMock).toHaveBeenCalledTimes(1);
  });

  it("the 401 handler resets stores, drops the local push token and expires the session", () => {
    renderApp();
    const handler = setOnUnauthorizedMock.mock.calls[0][0] as () => void;

    act(() => handler());

    expect(runAllResetsMock).toHaveBeenCalledTimes(1);
    expect(unregisterPushMock).toHaveBeenCalledWith({ notifyBackend: false });
    expect(expireSessionMock).toHaveBeenCalledTimes(1);
    expect(runAllResetsMock.mock.invocationCallOrder[0]).toBeLessThan(
      expireSessionMock.mock.invocationCallOrder[0]
    );
  });
});

describe("App roadblock precedence", () => {
  it("force-update dominates the maintenance banner, subscription card and trial surfaces", () => {
    mockUpdateRequired = true;
    mockConfig = {
      maintenance_banner: "Down for maintenance",
      support_email: "hello@fenzit.com",
      support_phone: "+91 92792 30451",
    };
    mockRule = {
      minVersion: "9.0.0",
      message: "Update now",
      storeUrl: "https://apps.example/update",
    };
    mockProfile = {
      id: "u1",
      subscription: {
        validUntil: PAST,
        access: "expired",
        trial: { endsAt: FUTURE, welcomeSeen: false },
      },
    };

    const renderer = renderApp();

    expect(
      renderer.root.findByProps({ testID: "forced-update" }).props.children
    ).toBe("9.0.0|Update now|https://apps.example/update");
    expect(
      renderer.root.findAllByProps({ testID: "maintenance-banner" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "subscription-expired-screen" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "trial-surfaces" })
    ).toHaveLength(0);
  });

  it("shows the maintenance banner when the app is not force-updated", () => {
    mockUpdateRequired = false;
    mockConfig = {
      maintenance_banner: "Scheduled maintenance",
      support_email: "hello@fenzit.com",
      support_phone: "+91 92792 30451",
    };
    mockProfile = {
      id: "u1",
      subscription: { access: "active", validUntil: FUTURE },
    };

    const renderer = renderApp();

    expect(
      renderer.root.findByProps({ testID: "maintenance-banner" }).props.children
    ).toBe("Scheduled maintenance");
    expect(
      renderer.root.findAllByProps({ testID: "forced-update" })
    ).toHaveLength(0);
  });

  it("shows the subscription roadblock with the configured support contacts", () => {
    mockProfile = {
      id: "u1",
      subscription: { validUntil: PAST, access: "expired" },
    };

    const renderer = renderApp();

    expect(
      renderer.root.findByProps({ testID: "subscription-expired-screen" }).props
        .children
    ).toBe("hello@fenzit.com|+91 92792 30451");
  });

  it("keeps trial surfaces mounted with a stable fallback key when the profile id is absent", () => {
    mockProfile = {
      subscription: {
        validUntil: FUTURE,
        access: "active",
        daysLeft: 12,
        renewalDue: true,
        trial: { endsAt: FUTURE, welcomeSeen: false },
      },
    };

    const renderer = renderApp();

    expect(
      renderer.root.findAllByProps({ testID: "trial-surfaces" }).length
    ).toBeGreaterThan(0);
    expect(mockTrialRenders.mounts).toBe(1);

    // Re-render App without changing the profile: the fallback key must keep
    // the same TrialSurfaces instance mounted.
    act(() => {
      renderer.root.findByType(AnimatedBootSplash).props.onAnimationEnd();
    });

    expect(mockTrialRenders.mounts).toBe(1);
    expect(mockTrialRenders.unmounts).toBe(0);
  });

  it("remounts trial surfaces when the profile id changes", () => {
    const subscription = {
      validUntil: FUTURE,
      access: "active",
      daysLeft: 12,
      renewalDue: true,
      trial: { endsAt: FUTURE, welcomeSeen: false },
    };
    mockProfile = { id: "u1", subscription };
    const renderer = renderApp();
    expect(mockTrialRenders.mounts).toBe(1);

    mockProfile = { id: "u2", subscription };
    act(() => {
      renderer.root.findByType(AnimatedBootSplash).props.onAnimationEnd();
    });

    expect(mockTrialRenders.unmounts).toBe(1);
    expect(mockTrialRenders.mounts).toBe(2);
  });

  it("shows the role-specific first-run flow when onboarding is not complete", () => {
    const role = "employee";
    setOnboarding({
      welcomeDone: true,
      intent: "company_admin",
      firstRunDone: false,
    });
    setAuth(role);
    mockGetSession = session(role);

    const renderer = renderApp();

    const firstRun = renderer.root.findByType(FirstRunFlow);
    expect(firstRun.props.role).toBe("employee");
    expect(firstRun.props.notice).toBe("mismatch:company_admin:employee");
  });

  it("shows the no-access screen with the Fenzit-staff flag when there is no company access", () => {
    mockAuth = {
      status: "done",
      session: {
        role: "company_admin",
        tenantId: "t1",
        platformAdmin: true,
        isOwner: false,
      },
      complete: jest.fn(),
    };
    mockGetSession = mockAuth.session;

    const renderer = renderApp();

    expect(
      renderer.root.findByProps({ testID: "no-access" }).props
        .accessibilityLabel
    ).toBe("true");
  });
});

describe("boot splash", () => {
  it("keeps the splash until its animation ends, then removes it", () => {
    mockProfile = {
      id: "u1",
      subscription: { access: "active", validUntil: FUTURE },
    };
    const renderer = renderApp();

    expect(
      renderer.root.findAllByProps({ testID: "boot-splash" }).length
    ).toBeGreaterThan(0);

    act(() => {
      renderer.root.findByType(AnimatedBootSplash).props.onAnimationEnd();
    });

    expect(
      renderer.root.findAllByProps({ testID: "boot-splash" })
    ).toHaveLength(0);
  });

  it("uses light status bar content in dark color scheme", () => {
    const RN = require("react-native");
    const colorSchemeSpy = jest
      .spyOn(RN, "useColorScheme")
      .mockReturnValue("dark");
    try {
      mockProfile = {
        id: "u1",
        subscription: { access: "active", validUntil: FUTURE },
      };
      const renderer = renderApp();
      const statusBar = renderer.root.findByType(RN.StatusBar);
      expect(statusBar.props.barStyle).toBe("light-content");
    } finally {
      colorSchemeSpy.mockRestore();
    }
  });
});
