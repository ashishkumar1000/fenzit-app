/**
 * PendingQueue — interaction wiring not covered by the root queue suite:
 *
 *  - pull-to-refresh drives store refresh once and drops the spinner when it
 *    settles;
 *  - reaching the end of the FlatList loads the next page;
 *  - a filter id missing from the roster (employee left) is still named
 *    honestly as "Filtered employee", never "All employees";
 *  - the employee filter sheet's onClose closes it;
 *  - a pagination spinner renders in the list footer while loading more.
 */
jest.mock("../useApprovalQueue", () => ({
  useApprovalQueue: jest.fn(),
  setQueueFilter: jest.fn(),
}));

jest.mock("../../profile", () => ({
  useMyProfile: jest.fn(),
}));

jest.mock("../../../components/TechnicianPicker", () => ({
  TechnicianPicker: () => null,
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
} from "react-native";
import { EmployeeFilterSheet } from "./EmployeeFilterSheet";
import { PendingQueue } from "./PendingQueue";
import { useApprovalQueue } from "../useApprovalQueue";
import { useMyProfile } from "../../profile";
import type { ApprovalQueueItem } from "../../../services";

const useApprovalQueueMock = useApprovalQueue as jest.Mock;
const useMyProfileMock = useMyProfile as jest.Mock;

function item(overrides: Partial<ApprovalQueueItem> = {}): ApprovalQueueItem {
  return {
    id: "q-1",
    jobNumber: "JB-2026-0099",
    submittedAt: "2026-11-13T08:00:00Z",
    ageHours: 3,
    employee: { id: "u-2", name: "Amit Sharma" },
    customerName: "Ravi Kumar",
    ...overrides,
  };
}

function store(overrides: Record<string, unknown> = {}) {
  return {
    items: [] as ApprovalQueueItem[],
    nextCursor: null,
    hasMore: false,
    isLoading: false,
    isLoadingMore: false,
    error: null,
    hasLoaded: true,
    lastLoadedAt: 0,
    employeeId: null,
    olderThanHours: null,
    refresh: jest.fn().mockResolvedValue(undefined),
    loadMore: jest.fn(),
    ...overrides,
  };
}

const mounted: ReactTestRenderer[] = [];

async function mount(value = store()) {
  useApprovalQueueMock.mockReturnValue(value);
  useMyProfileMock.mockReturnValue({
    profile: {
      id: "u-1",
      technicians: [
        {
          id: "u-2",
          name: "Amit Sharma",
          countryCode: "+91",
          phoneNumber: "9123456789",
          status: "active",
        },
      ],
    },
  });
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(<PendingQueue onOpenJob={jest.fn()} />);
  });
  mounted.push(renderer);
  return { renderer, store: value };
}

function allText(renderer: ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => node.props.children)
    .filter((c: unknown) => typeof c === "string")
    .join(" ");
}

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((r) => r.unmount());
  });
  jest.clearAllMocks();
});

describe("PendingQueue interaction wiring", () => {
  it("pull-to-refresh runs refresh once and clears the spinner when it settles", async () => {
    let resolveRefresh!: () => void;
    const refresh = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        })
    );
    const { renderer } = await mount(store({ items: [item()], refresh }));
    const control = () => renderer.root.findByType(RefreshControl);

    act(() => {
      void control().props.onRefresh();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(control().props.refreshing).toBe(true);

    await act(async () => {
      resolveRefresh();
      await Promise.resolve();
    });
    expect(control().props.refreshing).toBe(false);
  });

  it("reaching the end of the list asks for the next page", async () => {
    const loadMore = jest.fn();
    const { renderer } = await mount(store({ items: [item()], loadMore }));
    const list = renderer.root.findByType(FlatList);
    await act(async () => {
      list.props.onEndReached();
    });
    expect(loadMore).toHaveBeenCalledTimes(1);
  });

  it("labels a filter id missing from the roster as Filtered employee", async () => {
    const { renderer } = await mount(
      store({ employeeId: "u-left", items: [item()] })
    );
    const copy = allText(renderer);
    expect(copy).toContain("Filtered employee");
    expect(copy).not.toContain("All employees, null");
  });

  it("opens the employee sheet and closes it through its onClose prop", async () => {
    const { renderer } = await mount(store({ items: [item()] }));
    const sheet = () => renderer.root.findByType(EmployeeFilterSheet);
    expect(sheet().props.visible).toBe(false);

    act(() => {
      popoverChip(renderer).props.onPress();
    });
    expect(sheet().props.visible).toBe(true);

    act(() => {
      sheet().props.onClose();
    });
    expect(sheet().props.visible).toBe(false);
  });

  it("renders a footer spinner while the next page is loading", async () => {
    const { renderer } = await mount(
      store({ items: [item()], isLoadingMore: true })
    );
    const list = renderer.root.findByType(FlatList);
    expect(list.props.ListFooterComponent).toBeDefined();
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
  });
});

function popoverChip(renderer: ReactTestRenderer) {
  const textNode = renderer.root
    .findAllByType(Text)
    .find((node) => node.props.children === "All employees")!;
  let node: ReactTestRenderer["root"] | null = textNode;
  while (node && typeof node.props.onPress !== "function") {
    node = node.parent;
  }
  if (!node) throw new Error("employee filter chip not found");
  return node;
}
