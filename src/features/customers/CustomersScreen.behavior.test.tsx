/**
 * CustomersScreen — list states and interactions beyond the root navigation
 * test:
 *
 *  - pull-to-refresh drives refresh and toggles the local spinner;
 *  - a failed refresh with rows on screen shows a dismissible banner; with no
 *    rows it shows the empty error state instead;
 *  - search narrows the list and shows the query-specific no-match state;
 *  - rendering multiple rows renders the separators.
 */
import type { Customer } from "./types";

let mockStoreState: {
  customers: Customer[];
  hasCustomers: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: jest.Mock;
} = {
  customers: [],
  hasCustomers: false,
  isLoading: false,
  error: null,
  refresh: jest.fn().mockResolvedValue(undefined),
};

jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return {
    useNavigation: () => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
      canGoBack: () => true,
    }),
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});

jest.mock("./useCustomers", () => ({
  useCustomers: () => mockStoreState,
  loadCustomers: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../auth", () => ({
  useCanWrite: () => true,
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  ActivityIndicator,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";
import { spacing } from "../../theme";
import { InlineError } from "../../components/ui";
import CustomersScreen from "./CustomersScreen";
import { CustomerRow } from "./components/CustomerRow";

function customer(overrides: Partial<Customer> = {}): Customer {
  return {
    id: "c-1",
    name: "Ravi Kumar",
    countryCode: "+91",
    phoneNumber: "9000000002",
    address: "12 Anna Nagar",
    city: "Chennai",
    jobCount: 2,
    lastJobDate: "2026-08-12T10:00:00Z",
    ...overrides,
  };
}

const mounted: ReactTestRenderer[] = [];

function renderScreen() {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<CustomersScreen />);
  });
  mounted.push(renderer);
  return renderer.root;
}

function setStore(overrides: Partial<typeof mockStoreState> = {}) {
  mockStoreState = {
    customers: [],
    hasCustomers: false,
    isLoading: false,
    error: null,
    refresh: jest.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function texts(root: ReactTestRenderer["root"]): unknown[] {
  return root.findAllByType(Text).map((node) => node.props.children);
}

beforeEach(() => {
  jest.clearAllMocks();
  setStore();
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("refresh and error states", () => {
  it("pull-to-refresh runs refresh and drops the spinner when it settles", async () => {
    let resolveRefresh!: () => void;
    const refresh = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    setStore({
      customers: [customer()],
      hasCustomers: true,
      refresh,
    });
    const root = renderScreen();
    const control = root.findByType(RefreshControl);

    act(() => {
      void control.props.onRefresh();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(control.props.refreshing).toBe(true);

    await act(async () => {
      resolveRefresh();
      await Promise.resolve();
    });
    expect(root.findByType(RefreshControl).props.refreshing).toBe(false);
  });

  it("a failed refresh with rows shows a dismissible banner over kept rows", () => {
    setStore({
      customers: [customer()],
      hasCustomers: true,
      error: "Network request failed",
    });
    const root = renderScreen();
    expect(root.findAllByType(CustomerRow)).toHaveLength(1);
    const banner = root.findByType(InlineError);
    expect(banner.props.message).toBe("Network request failed");

    act(() => {
      banner.props.onDismiss();
    });
    expect(root.findAllByType(InlineError)).toHaveLength(0);
    expect(root.findAllByType(CustomerRow)).toHaveLength(1);
  });

  it("a failed first load with no rows shows the full empty error state", () => {
    setStore({ error: "Network request failed" });
    const root = renderScreen();
    expect(texts(root)).toContain("Couldn't load customers");
    expect(texts(root)).toContain("Network request failed");
    expect(root.findAllByType(InlineError)).toHaveLength(0);
  });

  it("shows the spinner while the first load is in flight", () => {
    setStore({ isLoading: true });
    const root = renderScreen();
    expect(root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(root.findAllByType(CustomerRow)).toHaveLength(0);
    expect(root.findAllByType(RefreshControl)).toHaveLength(0);
  });
});

describe("search, rows and separators", () => {
  it("renders multiple rows with separators and filters by name and phone", () => {
    setStore({
      customers: [
        customer(),
        customer({
          id: "c-2",
          name: "Anita Sharma",
          phoneNumber: "8123456789",
        }),
      ],
      hasCustomers: true,
    });
    const root = renderScreen();
    expect(root.findAllByType(CustomerRow)).toHaveLength(2);
    const separators = root.findAll(
      (node) =>
        node.type === View &&
        typeof node.props.style === "object" &&
        node.props.style?.height === spacing.s3
    );
    expect(separators).toHaveLength(1);

    const search = root.findAllByType(TextInput)[0]!;
    act(() => {
      search.props.onChangeText("anita");
    });
    expect(root.findAllByType(CustomerRow)).toHaveLength(1);
    expect(root.findAllByType(CustomerRow)[0]!.props.customer.id).toBe("c-2");

    act(() => {
      search.props.onChangeText("9000000002");
    });
    expect(root.findAllByType(CustomerRow)).toHaveLength(1);
    expect(root.findAllByType(CustomerRow)[0]!.props.customer.id).toBe("c-1");

    act(() => {
      search.props.onChangeText("zzz-nobody");
    });
    expect(root.findAllByType(CustomerRow)).toHaveLength(0);
    expect(texts(root)).toEqual(
      expect.arrayContaining([
        "No matches",
        'No customer matches "zzz-nobody".',
      ])
    );
  });

  it("hides the search box when there are no customers and shows the empty state", () => {
    const root = renderScreen();
    expect(root.findAllByType(TextInput)).toHaveLength(0);
    expect(texts(root)).toContain("No customers yet");
  });
});
