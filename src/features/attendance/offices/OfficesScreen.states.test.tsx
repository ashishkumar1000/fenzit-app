/**
 * OfficesScreen — tri-state, search and navigation paths beyond the sample
 * redesign suite:
 *  - first-load error → InlineError + Retry that refetches;
 *  - refresh failure over loaded rows → stale banner, rows stay;
 *  - refresh success → both refetch and the screen-reader announcement, with
 *    a re-entrancy guard;
 *  - the search box appears only past 8 active offices, filters both
 *    segments case-insensitively and words the empty-filter/archived-only
 *    empty states honestly;
 *  - empty-state CTA and header back.
 */
jest.mock("@react-navigation/native", () => {
  const React = jest.requireActual("react");
  return {
    useFocusEffect: (cb: () => void) => {
      React.useEffect(() => cb(), [cb]);
    },
  };
});

jest.mock("../../../services", () => ({
  officesService: {
    list: jest.fn(),
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    archive: jest.fn(),
    archivePreview: jest.fn(),
    reverseGeocode: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { AccessibilityInfo, Text } from "react-native";
import { Button } from "../../../components/ui";
import OfficesScreen from "./OfficesScreen";
import { officesService } from "../../../services";
import type { Office } from "../../../types/office";

const listMock = officesService.list as jest.Mock;

function office(overrides: Partial<Office> = {}): Office {
  return {
    id: "o1",
    name: "HQ",
    latitude: 12.97,
    longitude: 77.59,
    radiusM: 100,
    archivedAt: null,
    rule: null,
    nextRule: null,
    ...overrides,
  };
}

type Screen = {
  navigation: Record<string, jest.Mock>;
  renderer: ReactTestRenderer.ReactTestRenderer;
  readonly root: ReactTestRenderer.ReactTestInstance;
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

afterEach(() => {
  act(() => mounted.forEach((r) => r.unmount()));
  mounted.length = 0;
  jest.restoreAllMocks();
});

function renderScreen(): Screen {
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    canGoBack: jest.fn().mockReturnValue(true),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <OfficesScreen
        navigation={navigation as never}
        route={{ params: undefined } as never}
      />
    );
  });
  mounted.push(renderer);
  return {
    navigation,
    renderer,
    get root() {
      return renderer.root;
    },
  };
}

async function flush(times = 6) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

async function renderLoaded() {
  const screen = renderScreen();
  await act(async () => {
    await flush();
  });
  return screen;
}

function byLabel(root: ReactTestRenderer.ReactTestInstance, label: string) {
  return root
    .findAll((n) => n.props?.accessibilityLabel === label && n.props.onPress)
    .at(-1);
}

function hasLabel(root: ReactTestRenderer.ReactTestInstance, label: string) {
  return root.findAll((n) => n.props?.accessibilityLabel === label).length > 0;
}

function button(root: ReactTestRenderer.ReactTestInstance, label: string) {
  return root.findAllByType(Button).find((b) => b.props.children === label);
}

function flattenedTexts(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAllByType(Text).map((t) => {
    const c = t.props.children;
    return Array.isArray(c) ? c.map(String).join("") : String(c ?? "");
  });
}

function hasText(root: ReactTestRenderer.ReactTestInstance, part: string) {
  return flattenedTexts(root).some((t) => t.includes(part));
}

beforeEach(() => {
  jest.resetAllMocks();
  listMock.mockResolvedValue([office({ id: "o1", name: "HQ" })]);
});

describe("OfficesScreen error states", () => {
  it("a first-load failure shows InlineError + Retry, and Retry refetches", async () => {
    listMock.mockRejectedValueOnce({ status: 0, message: "offline" });
    const screen = renderScreen();
    await act(async () => {
      await flush();
    });

    expect(
      hasText(
        screen.root,
        "Couldn't load offices. Check your connection and try again."
      )
    ).toBe(true);
    const retry = button(screen.root, "Retry");
    expect(retry).toBeTruthy();

    listMock.mockResolvedValueOnce([office({ id: "o1", name: "HQ" })]);
    await act(async () => {
      retry!.props.onPress();
      await flush();
    });
    expect(byLabel(screen.root, "Office HQ")).toBeTruthy();
  });

  it("a refresh failure over loaded rows keeps them under a stale banner", async () => {
    const screen = await renderLoaded();
    listMock.mockRejectedValueOnce({ status: 0, message: "offline" });
    const rc = screen.root.find(
      (n) => typeof n.props?.onRefresh === "function"
    );

    await act(async () => {
      await rc.props.onRefresh();
      await flush();
    });

    expect(
      hasText(
        screen.root,
        "Couldn't refresh offices. Showing the last loaded list."
      )
    ).toBe(true);
    expect(byLabel(screen.root, "Office HQ")).toBeTruthy();
  });

  it("a successful pull-to-refresh refetches and announces completion", async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, "announceForAccessibility")
      .mockImplementation(() => {});
    const screen = await renderLoaded();
    const rc = screen.root.find(
      (n) => typeof n.props?.onRefresh === "function"
    );

    await act(async () => {
      await rc.props.onRefresh();
      await flush();
    });

    expect(listMock).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenCalledWith("Offices updated");
  });

  it("a second pull while refreshing is ignored", async () => {
    let resolveRefresh!: (rows: Office[]) => void;
    listMock
      .mockResolvedValueOnce([office()])
      .mockImplementationOnce(
        () => new Promise<Office[]>((r) => (resolveRefresh = r))
      );
    const screen = await renderLoaded();
    const rc = () =>
      screen.root.find((n) => typeof n.props?.onRefresh === "function");

    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = rc().props.onRefresh();
      // Same-tick double pull: the ref latch must block this before re-render.
      second = rc().props.onRefresh();
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(listMock).toHaveBeenCalledTimes(2);
    await act(async () => {
      await rc().props.onRefresh();
    });
    expect(listMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRefresh([office()]);
      await Promise.all([first, second]);
      await flush();
    });
  });
});

describe("OfficesScreen search + segmented filtering", () => {
  const manyActive = Array.from({ length: 9 }, (_, i) =>
    office({ id: `a${i}`, name: i === 0 ? "HQ North" : `Branch ${i}` })
  );
  const archived = office({
    id: "old1",
    name: "Old Depot",
    archivedAt: "2026-09-20T00:00:00Z",
  });

  it("hides the search input at 8 active offices and shows it at 9", async () => {
    listMock.mockResolvedValue(manyActive.slice(0, 8));
    const eight = await renderLoaded();
    expect(
      eight.root.findAll((n) => n.props?.placeholder === "Search offices...")
        .length
    ).toBe(0);

    listMock.mockResolvedValue(manyActive.slice(0, 9));
    const nine = await renderLoaded();
    expect(
      nine.root.findAll((n) => n.props?.placeholder === "Search offices...")
        .length
    ).toBeGreaterThan(0);
  });

  it("filters active rows case-insensitively by trimmed query", async () => {
    listMock.mockResolvedValue([...manyActive, archived]);
    const screen = await renderLoaded();
    const input = screen.root
      .findAll(
        (n) =>
          n.props?.placeholder === "Search offices..." &&
          typeof n.props.onChangeText === "function"
      )
      .at(-1)!;

    act(() => input.props.onChangeText("  hq "));

    expect(byLabel(screen.root, "Office HQ North")).toBeTruthy();
    expect(byLabel(screen.root, "Office Branch 1")).toBeUndefined();
  });

  it("a query with no active match names the query in the empty message", async () => {
    listMock.mockResolvedValue(manyActive);
    const screen = await renderLoaded();
    const input = screen.root
      .findAll(
        (n) =>
          n.props?.placeholder === "Search offices..." &&
          typeof n.props.onChangeText === "function"
      )
      .at(-1)!;

    act(() => input.props.onChangeText("zzz"));
    expect(hasText(screen.root, 'No offices match "zzz"')).toBe(true);
  });

  it("in the archived segment a needle is matched against archived rows and the empty copy says archived", async () => {
    listMock.mockResolvedValue([...manyActive, archived]);
    const screen = await renderLoaded();
    const input = screen.root
      .findAll(
        (n) =>
          n.props?.placeholder === "Search offices..." &&
          typeof n.props.onChangeText === "function"
      )
      .at(-1)!;
    act(() => input.props.onChangeText("hq"));

    await act(async () => {
      byLabel(screen.root, "Show archived offices (1)")!.props.onPress();
      await flush();
    });

    expect(hasText(screen.root, 'No archived offices match "hq"')).toBe(true);
  });

  it("an archived-only tenant's All segment explains there are no active offices", async () => {
    listMock.mockResolvedValue([archived]);
    const screen = await renderLoaded();
    expect(
      hasText(
        screen.root,
        "No active offices. Add an office to start tracking attendance."
      )
    ).toBe(true);
    expect(hasLabel(screen.root, "Office Old Depot")).toBe(false);

    await act(async () => {
      byLabel(screen.root, "Show archived offices (1)")!.props.onPress();
      await flush();
    });
    expect(hasLabel(screen.root, "Office Old Depot")).toBe(true);
    expect(hasText(screen.root, "No archived offices")).toBe(false);
  });

  it("the archived segment with zero archived rows shows its empty message", async () => {
    listMock.mockResolvedValue([office({ id: "o1", name: "HQ" })]);
    const screen = await renderLoaded();
    await act(async () => {
      byLabel(screen.root, "Show archived offices (0)")!.props.onPress();
      await flush();
    });
    expect(hasText(screen.root, "No archived offices")).toBe(true);
  });
});

describe("OfficesScreen empty state + navigation", () => {
  it("the empty-state Add office CTA opens the blank form", async () => {
    listMock.mockResolvedValue([]);
    const screen = await renderLoaded();
    const cta = button(screen.root, "Add office");
    expect(cta).toBeTruthy();
    act(() => cta!.props.onPress());
    expect(screen.navigation.navigate).toHaveBeenCalledWith("OfficeForm", {
      officeId: undefined,
    });
  });

  it("header back calls goBack", async () => {
    const screen = await renderLoaded();
    const back = screen.root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());
    expect(screen.navigation.goBack).toHaveBeenCalledTimes(1);
  });
});
