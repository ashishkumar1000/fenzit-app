/**
 * CustomerDetailScreen interaction/state edges beyond the happy path:
 * back navigation (stack vs root), missing route param, abort silence,
 * refresh/load-more failure posture, busy guards, footer spinner, map-pin
 * and address/address-details display, Call wiring, and malformed dates.
 */
let mockCustomerId: string | undefined = "cust-1";
let mockCanGoBack = true;
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockFocusCallbacks: Array<() => void> = [];

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: (cb: () => void) => {
    mockFocusCallbacks.push(cb);
  },
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
    canGoBack: () => mockCanGoBack,
  }),
  useRoute: () => ({ params: { customerId: mockCustomerId } }),
}));

jest.mock("../auth/useRole", () => ({
  ...jest.requireActual("../auth/useRole"),
  useCanWrite: () => true,
  useSessionRole: () => "company_admin",
}));

jest.mock("../../services", () => ({
  customerService: { getById: jest.fn() },
}));

jest.mock("../../utils/linking", () => ({
  openTel: jest.fn(),
}));

import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ActivityIndicator, Text } from "react-native";
import { customerService } from "../../services";
import type { CustomerDetail } from "../../services";
import { openTel } from "../../utils/linking";
import CustomerDetailScreen from "./CustomerDetailScreen";

const getById = customerService.getById as jest.Mock;
const openTelMock = openTel as jest.Mock;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function makeDetail(overrides: Partial<CustomerDetail> = {}): CustomerDetail {
  return {
    id: "cust-1",
    name: "Priya Sharma",
    countryCode: "+91",
    phoneNumber: "9876543210",
    address: "12 MG Road",
    city: "Bengaluru",
    createdVia: "manual",
    createdAt: "2026-06-21T00:00:00Z",
    tenantId: "t-1",
    jobHistory: { data: [], nextCursor: null, hasMore: false },
    ...overrides,
  };
}

async function render() {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(<CustomerDetailScreen />);
  });
  mounted.push(renderer);
  return renderer;
}

function textContent(root: ReactTestRenderer.ReactTestInstance): string {
  return root
    .findAllByType(Text)
    .map((t) => [t.props.children].flat().join(""))
    .join("\n");
}

beforeEach(() => {
  jest.clearAllMocks();
  mockCustomerId = "cust-1";
  mockCanGoBack = true;
  mockFocusCallbacks.length = 0;
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
  jest.restoreAllMocks();
});

describe("CustomerDetailScreen navigation guards", () => {
  it("the back button pops when the stack can go back", async () => {
    getById.mockResolvedValue(makeDetail());
    const renderer = await render();
    const back = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => back.props.onPress());
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("the back button resets to MainTabs when the screen is the only route", async () => {
    mockCanGoBack = false;
    getById.mockResolvedValue(makeDetail());
    const renderer = await render();
    const back = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Go back" &&
        typeof n.props.onPress === "function"
    )[0];
    act(() => back.props.onPress());
    expect(mockNavigate).toHaveBeenCalledWith("MainTabs");
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it("a missing route customerId renders nothing, never fetches, and leaves the screen", async () => {
    mockCustomerId = undefined;
    mockCanGoBack = false;
    const renderer = await render();
    expect(getById).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith("MainTabs");
    expect(renderer.root.findAllByType(Text)).toHaveLength(0);
  });

  it("a missing route customerId pops when it can go back instead", async () => {
    mockCustomerId = "";
    mockCanGoBack = true;
    await render();
    expect(getById).not.toHaveBeenCalled();
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});

describe("CustomerDetailScreen fetch failures and guards", () => {
  it("an abort-shaped failure stays silent (no error view, no retry)", async () => {
    getById.mockRejectedValueOnce({ status: 0, code: "CANCELLED" });
    const renderer = await render();
    const shown = textContent(renderer.root);
    expect(shown).not.toContain("Retry");
    expect(shown).not.toContain("Something went wrong");
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
  });

  it("a non-404 failure with no message uses the generic fallback copy", async () => {
    getById.mockRejectedValueOnce({ status: 500 });
    const renderer = await render();
    expect(textContent(renderer.root)).toContain("Something went wrong");
  });

  it("a 403 takes the same not-available view as 404", async () => {
    getById.mockRejectedValueOnce({ status: 403, message: "Forbidden" });
    const renderer = await render();
    expect(textContent(renderer.root)).toContain(
      "This customer isn't available"
    );
  });

  it("a failed silent refresh logs, keeps the loaded detail on screen", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getById
      .mockResolvedValueOnce(makeDetail())
      .mockRejectedValueOnce({ status: 500, message: "offline" });
    const renderer = await render();
    const focus = mockFocusCallbacks.at(-1)!;
    await act(async () => {
      focus();
    });
    expect(warn).toHaveBeenCalled();
    expect(textContent(renderer.root)).toContain("Priya Sharma");
    expect(textContent(renderer.root)).not.toContain("Retry");
  });

  it("ignores focus and pull-to-refresh while a later load is in flight (busy guard)", async () => {
    let releaseSecond!: (v: CustomerDetail) => void;
    getById
      .mockResolvedValueOnce(makeDetail())
      .mockImplementationOnce(
        () => new Promise<CustomerDetail>((r) => (releaseSecond = r))
      );
    const renderer = await render();
    expect(textContent(renderer.root)).toContain("Priya Sharma");

    // First load has resolved, so the focus refetch now actually runs.
    const focus = mockFocusCallbacks.at(-1)!;
    act(() => {
      focus();
    });
    expect(getById).toHaveBeenCalledTimes(2);

    // While that refetch is pending, a pull-to-refresh and another focus
    // must both be ignored by the shared busy guard.
    const list = renderer.root.findByType(require("react-native").FlatList);
    act(() => {
      list.props.refreshControl.props.onRefresh();
    });
    expect(getById).toHaveBeenCalledTimes(2);
    act(() => {
      focus();
    });
    expect(getById).toHaveBeenCalledTimes(2);
    expect(textContent(renderer.root)).toContain("Priya Sharma");

    await act(async () => {
      releaseSecond(makeDetail({ name: "Priya Updated" }));
    });
    expect(textContent(renderer.root)).toContain("Priya Updated");
  });

  it("load-more failure logs and keeps the existing rows on screen", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    getById
      .mockResolvedValueOnce(
        makeDetail({
          jobHistory: {
            data: [
              {
                id: "j1",
                jobNumber: "JOB-1",
                scheduledStart: "2026-08-12T10:00:00Z",
                status: "scheduled",
              },
            ],
            nextCursor: "c1",
            hasMore: true,
          },
        })
      )
      .mockRejectedValueOnce({ status: 500, message: "boom" });
    const renderer = await render();
    const list = renderer.root.findByType(require("react-native").FlatList);
    await act(async () => {
      await list.props.onEndReached();
    });
    expect(warn).toHaveBeenCalled();
    expect(textContent(renderer.root)).toContain("JOB-1");
  });

  it("shows a footer spinner while load-more is in flight and ignores a duplicate trigger", async () => {
    let resolveMore!: (v: unknown) => void;
    getById
      .mockResolvedValueOnce(
        makeDetail({
          jobHistory: { data: [], nextCursor: "c1", hasMore: true },
        })
      )
      .mockImplementationOnce(
        () => new Promise((r) => (resolveMore = r)) as never
      );
    const renderer = await render();
    const list = renderer.root.findByType(require("react-native").FlatList);
    let pending!: Promise<void>;
    act(() => {
      pending = list.props.onEndReached();
    });
    expect(getById).toHaveBeenCalledTimes(2);
    // A second trigger while busy must not start another request.
    await act(async () => {
      await list.props.onEndReached();
    });
    expect(getById).toHaveBeenCalledTimes(2);
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
    await act(async () => {
      resolveMore({
        ...makeDetail(),
        jobHistory: { data: [], nextCursor: null, hasMore: false },
      });
      await pending;
    });
  });

  it("load-more is a no-op when hasMore is false", async () => {
    getById.mockResolvedValueOnce(makeDetail());
    const renderer = await render();
    const list = renderer.root.findByType(require("react-native").FlatList);
    await act(async () => {
      await list.props.onEndReached();
    });
    expect(getById).toHaveBeenCalledTimes(1);
  });
});

describe("CustomerDetailScreen profile card details", () => {
  it("prefers formattedAddress, hides the no-pin notice with a pin, and shows address details", async () => {
    getById.mockResolvedValue(
      makeDetail({
        formattedAddress: "12 MG Road, Bengaluru 560001",
        addressDetails: "Near the metro station",
        latitude: 12.97,
        longitude: 77.59,
      })
    );
    const renderer = await render();
    const shown = textContent(renderer.root);
    expect(shown).toContain("12 MG Road, Bengaluru 560001");
    expect(shown).toContain("Near the metro station");
    expect(shown).not.toContain("No map pin");
  });

  it("omits the location row when both formattedAddress and manual location are empty", async () => {
    getById.mockResolvedValue(
      makeDetail({ address: "", city: "", formattedAddress: null })
    );
    const renderer = await render();
    const shown = textContent(renderer.root);
    expect(shown).toContain("No map pin");
    expect(shown).not.toContain(" · ");
  });

  it("an unparseable createdAt is shown verbatim instead of Invalid Date", async () => {
    getById.mockResolvedValue(makeDetail({ createdAt: "not-a-date" }));
    const renderer = await render();
    const shown = textContent(renderer.root);
    expect(shown).toContain("Customer since not-a-date");
    expect(shown).not.toContain("Invalid Date");
  });

  it("Call dials the saved country code + phone number", async () => {
    getById.mockResolvedValue(makeDetail());
    const renderer = await render();
    const call = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Call Priya Sharma" &&
        typeof n.props.onPress === "function"
    )[0];
    expect(call).toBeDefined();
    act(() => {
      call.props.onPress();
    });
    expect(openTelMock).toHaveBeenCalledWith("+91", "9876543210");
  });
});
