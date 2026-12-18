/**
 * The App root's owner-only subscription gate (180-day trial / plan expiry).
 *
 * `App` computes one condition and everything hangs off it: the block card is
 * mounted, the console behind it is blurred and made non-interactive, and the
 * trial surfaces wait until there is no block. That condition is inline in
 * App.tsx (not extracted), so these tests render the real App with only its
 * heavy children mocked — navigation trees, onboarding flows, the splash, the
 * realtime/Firebase bridges and the service calls. The role helpers and the
 * expiry helper run for real.
 *
 * Requirements pinned here:
 *  - the server's `access: 'expired'` blocks the owner;
 *  - an older backend that sends only a past `validUntil` still blocks (fallback);
 *  - an owner whose access is active, or whose date is in the future, is not blocked;
 *  - employees and viewers are NEVER blocked, whatever the company's access says;
 *  - the trial welcome is owner-only too.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import App from "./App";
import { useAuth } from "./features/auth";
import { getSession } from "./features/auth/useAuth";
import { useMyProfileSnapshot } from "./features/profile/useMyProfile";

jest.mock("./features/splash", () => ({ AnimatedBootSplash: () => null }));
jest.mock("./navigation/RootNavigator", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("./navigation/TechnicianRootNavigator", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("./navigation/navigationRef", () => ({
  navigationRef: { current: null },
}));
jest.mock("./features/onboarding", () => ({
  WelcomeFlow: () => null,
  FirstRunFlow: () => null,
  mismatchNotice: () => null,
  useOnboarding: () => ({
    welcomeDone: true,
    intent: null,
    firstRunDone: true,
    completeWelcome: jest.fn(),
    completeFirstRun: jest.fn(),
  }),
}));
jest.mock("./features/auth", () => {
  const actual = jest.requireActual("./features/auth");
  return {
    ...actual,
    AuthFlow: () => null,
    NoAccessScreen: () => null,
    useAuth: jest.fn(),
    expireSession: jest.fn(),
    revokeCompanyAccess: jest.fn(),
  };
});
jest.mock("./features/auth/useAuth", () => ({
  ...jest.requireActual("./features/auth/useAuth"),
  getSession: jest.fn(),
}));
jest.mock("./features/auth/membershipCheck", () => ({
  checkMembershipAfterForbidden: jest.fn(),
}));
jest.mock("./features/auth/sessionSync", () => ({
  syncSessionFromServer: jest.fn(),
}));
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
jest.mock("./services/telemetry", () => ({ logEvent: jest.fn() }));
// The welcome gate records itself over the network the moment it mounts; the
// App tree must not reach axios. Its own suite covers the call.
jest.mock("./services/resources/users", () => ({
  usersApi: {
    markTrialWelcomeSeen: jest.fn().mockResolvedValue({ welcomeSeen: true }),
  },
}));
jest.mock("./services", () => ({
  getForceUpdateRule: () => ({
    minVersion: "1.0.0",
    message: "Please update the Fenzit app to continue.",
    storeUrl: "",
  }),
  refreshRemoteConfig: jest.fn(),
  runAllResets: jest.fn(),
  setOnForbidden: jest.fn(),
  setOnSubscriptionExpired: jest.fn(),
  setOnUnauthorized: jest.fn(),
  storage: { remove: jest.fn() },
}));
jest.mock("./features/profile/useMyProfile", () => ({
  ...jest.requireActual("./features/profile/useMyProfile"),
  loadMyProfile: jest.fn(),
  useMyProfileSnapshot: jest.fn(),
}));

const useAuthMock = useAuth as jest.Mock;
const getSessionMock = getSession as jest.Mock;
const profileMock = useMyProfileSnapshot as jest.Mock;

const PAST = "2026-11-08T00:00:00.000Z";
const FUTURE = "2099-11-08T00:00:00.000Z";

type Role = "company_admin" | "employee" | "viewer";

function session(role: Role, platformAdmin = false) {
  return { role, tenantId: "tenant-1", platformAdmin };
}

/** A profile carrying only the subscription block this gate reads. */
function profileWith(subscription: Record<string, unknown> | undefined) {
  return {
    id: "u-1",
    role: "company_admin",
    subscription,
    customers: { data: [], nextCursor: null, hasMore: false },
    jobs: { data: [], nextCursor: null, hasMore: false },
    jobCounts: {
      today: 0,
      upcoming: 0,
      overdue: 0,
      completed: 0,
      cancelled: 0,
    },
  };
}

let current: ReactTestRenderer.ReactTestRenderer | null = null;

function renderAppAs(
  role: Role,
  subscription: Record<string, unknown> | undefined,
  platformAdmin = false
): ReactTestRenderer.ReactTestRenderer {
  useAuthMock.mockReturnValue({
    status: "done",
    session: session(role, platformAdmin),
    complete: jest.fn(),
  });
  getSessionMock.mockReturnValue(session(role, platformAdmin));
  profileMock.mockReturnValue(profileWith(subscription));

  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<App />);
  });
  current = renderer;
  return renderer;
}

const blocked = (renderer: ReactTestRenderer.ReactTestRenderer) =>
  renderer.root.findAllByProps({ testID: "subscription-expired-screen" })
    .length > 0;

/**
 * The console wrapper App renders around the app content: a flex-1 View that
 * is blurred and made inert while the block card is up. Matched by its own
 * two props (no other node sets `pointerEvents` on a flex-1 style).
 */
function consoleGate(renderer: ReactTestRenderer.ReactTestRenderer): {
  pointerEvents: string;
  blurred: boolean;
} {
  const wrappers = renderer.root.findAll(
    (node) =>
      Array.isArray(node.props.style) &&
      node.props.style.some(
        (entry: { flex?: number } | null) => entry?.flex === 1
      ) &&
      typeof node.props.pointerEvents === "string"
  );
  // RN appears twice in the tree (the composite and its host element) — every
  // copy must agree.
  expect(wrappers.length).toBeGreaterThan(0);
  const states = wrappers.map((wrapper) => ({
    pointerEvents: wrapper.props.pointerEvents,
    blurred: wrapper.props.style.some(
      (entry: { filter?: unknown } | null) => entry?.filter !== undefined
    ),
  }));
  expect(new Set(states.map((state) => JSON.stringify(state))).size).toBe(1);
  return states[0];
}

beforeEach(() => {
  useAuthMock.mockReset();
  getSessionMock.mockReset();
  profileMock.mockReset();
});

afterEach(() => {
  act(() => {
    current?.unmount();
  });
  current = null;
});

describe("owner subscription gate", () => {
  it("blocks the owner when the server answers access: expired", () => {
    const renderer = renderAppAs("company_admin", {
      validUntil: PAST,
      access: "expired",
    });

    expect(blocked(renderer)).toBe(true);
    // The console behind the card is blurred AND inert — the lock is real.
    expect(consoleGate(renderer)).toEqual({
      pointerEvents: "none",
      blurred: true,
    });
  });

  it("blocks the owner from a past date alone when an older backend omits access", () => {
    const renderer = renderAppAs("company_admin", { validUntil: PAST });

    expect(blocked(renderer)).toBe(true);
  });

  it("never blocks Fenzit staff carrying the owner role", () => {
    // Staff keep the owner role for some tenants; the backend guard exempts
    // them, so the app must not show them a block or a trial card either.
    const renderer = renderAppAs(
      "company_admin",
      {
        validUntil: PAST,
        access: "expired",
        daysLeft: 0,
        renewalDue: true,
        trial: { endsAt: PAST, welcomeSeen: false },
      },
      true
    );

    expect(blocked(renderer)).toBe(false);
    expect(
      renderer.root.findAllByProps({ testID: "trial-welcome-modal" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "trial-renewal-reminder" })
    ).toHaveLength(0);
  });

  it("does not block an owner whose access is active, even with an old local date", () => {
    // The SERVER's answer wins over the stored device date.
    const renderer = renderAppAs("company_admin", {
      validUntil: PAST,
      access: "active",
    });

    expect(blocked(renderer)).toBe(false);
    expect(consoleGate(renderer)).toEqual({
      pointerEvents: "auto",
      blurred: false,
    });
  });

  it("does not block an owner whose date is still in the future", () => {
    const renderer = renderAppAs("company_admin", { validUntil: FUTURE });

    expect(blocked(renderer)).toBe(false);
  });

  it("does not block while the profile has not loaded", () => {
    useAuthMock.mockReturnValue({
      status: "done",
      session: session("company_admin"),
      complete: jest.fn(),
    });
    getSessionMock.mockReturnValue(session("company_admin"));
    profileMock.mockReturnValue(null);

    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(<App />);
    });
    current = renderer;

    expect(blocked(renderer)).toBe(false);
  });
});

describe("non-owner roles are never blocked", () => {
  it.each(["employee", "viewer"] as const)(
    "%s keeps working while the company plan has ended",
    (role) => {
      const renderer = renderAppAs(role, {
        validUntil: PAST,
        access: "expired",
      });

      expect(blocked(renderer)).toBe(false);
      expect(consoleGate(renderer)).toEqual({
        pointerEvents: "auto",
        blurred: false,
      });
    }
  );
});

describe("trial surfaces stay owner-only", () => {
  it("shows the one-time welcome to the owner", () => {
    const renderer = renderAppAs("company_admin", {
      validUntil: FUTURE,
      access: "active",
      trial: { endsAt: FUTURE, welcomeSeen: false },
    });

    expect(
      renderer.root.findAllByProps({ testID: "trial-welcome-modal" }).length
    ).toBeGreaterThan(0);
  });

  it("never shows a trial card to an employee, even when renewal is due", () => {
    const renderer = renderAppAs("employee", {
      validUntil: FUTURE,
      access: "active",
      daysLeft: 3,
      renewalDue: true,
      trial: { endsAt: FUTURE, welcomeSeen: false },
    });

    expect(
      renderer.root.findAllByProps({ testID: "trial-welcome-modal" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "trial-renewal-reminder" })
    ).toHaveLength(0);
  });

  it("holds the trial cards back while the owner is blocked", () => {
    const renderer = renderAppAs("company_admin", {
      validUntil: PAST,
      access: "expired",
      daysLeft: 0,
      renewalDue: true,
      trial: { endsAt: PAST, welcomeSeen: false },
    });

    expect(blocked(renderer)).toBe(true);
    expect(
      renderer.root.findAllByProps({ testID: "trial-welcome-modal" })
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "trial-renewal-reminder" })
    ).toHaveLength(0);
  });
});
