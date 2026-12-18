/**
 * OfficeFormScreen — load/save/archive error and navigation states not
 * covered by the address/leave/pickedLocation suites:
 *  - unknown/archived office (404) → notice + Back to offices;
 *  - non-404 load failure → inline load error while the form stays usable,
 *    and a Save with no loaded detail fails loud instead of silently no-oping;
 *  - archive blocked → inline blocker count copy (0/1/many) or server message,
 *    and cancelling the archive dialog writes nothing;
 *  - header back / map picker navigation payload.
 */
jest.mock("../../../services", () => ({
  officesService: {
    get: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    archive: jest.fn(),
  },
}));

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import OfficeFormScreen from "./OfficeFormScreen";
import { officesService } from "../../../services";

const svc = officesService as unknown as Record<
  "get" | "create" | "update" | "archive",
  jest.Mock
>;
type Root = ReactTestRenderer.ReactTestInstance;

const PIN = { latitude: 12.9352, longitude: 77.6245 };

function detail(over: Record<string, unknown> = {}) {
  return {
    id: "o1",
    name: "Andheri",
    ...PIN,
    radiusM: 100,
    archivedAt: null,
    formattedAddress: null,
    rules: [
      {
        id: "r1",
        startTime: "09:00",
        endTime: "18:00",
        lateCutoffMinutes: 15,
        fullDayHours: 8,
        halfDayHours: 4,
        validFrom: "2026-09-01",
        validTo: null,
      },
    ],
    ...over,
  };
}

async function mount(params: Record<string, unknown> = {}) {
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    popTo: jest.fn(),
    dispatch: jest.fn(),
    addListener: jest.fn(() => () => {}),
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <OfficeFormScreen
        navigation={navigation as never}
        route={{ params } as never}
      />
    );
  });
  return { root: renderer.root, navigation, renderer };
}

const texts = (root: Root) =>
  root.findAllByType(Text).map((t) => String(t.props.children));
const hasText = (root: Root, value: string) => texts(root).includes(value);

const byLabel = (root: Root, label: string) =>
  root.findAll(
    (n) =>
      n.props?.label === label && typeof n.props.onChangeText === "function"
  )[0];

const pressByChildren = (root: Root, text: string) =>
  root.findAll(
    (n) => n.props?.children === text && typeof n.props.onPress === "function"
  )[0];

async function tap(root: Root, text: string) {
  await act(async () => {
    pressByChildren(root, text).props.onPress();
  });
}

function archiveConfirm(root: Root) {
  return root.findAll(
    (n) =>
      n.props?.confirmLabel === "Archive office" &&
      typeof n.props.onConfirm === "function" &&
      "visible" in n.props
  )[0];
}

beforeEach(() => {
  jest.clearAllMocks();
  svc.create.mockResolvedValue({});
  svc.update.mockResolvedValue(detail());
  svc.archive.mockResolvedValue(undefined);
});

describe("OfficeFormScreen load states", () => {
  it("a 404 office shows the unavailable notice and Back to offices leaves the screen", async () => {
    svc.get.mockRejectedValue({ status: 404, message: "not found" });
    const { root, navigation } = await mount({ officeId: "missing" });

    expect(
      hasText(
        root,
        "This office is no longer available. It may have been archived."
      )
    ).toBe(true);
    expect(byLabel(root, "Office name")).toBeUndefined();

    await tap(root, "Back to offices");
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("a non-404 load failure keeps the form visible with an inline load error", async () => {
    svc.get.mockRejectedValue({ status: 500, message: "boom" });
    const { root } = await mount({ officeId: "o1" });

    expect(
      hasText(
        root,
        "Could not load this office. Check your connection and try again."
      )
    ).toBe(true);
    expect(byLabel(root, "Office name")).toBeTruthy();
  });

  it("a non-404 load failure does not show the stale 404 notice", async () => {
    svc.get.mockRejectedValue({ status: 0, message: "offline" });
    const { root } = await mount({ officeId: "o1" });

    expect(
      hasText(
        root,
        "This office is no longer available. It may have been archived."
      )
    ).toBe(false);
  });

  it("saving an edit whose detail never loaded fails loud without calling update", async () => {
    svc.get.mockRejectedValue({ status: 500, message: "boom" });
    const { root, navigation } = await mount({
      officeId: "o1",
      pickedLocation: {
        ...PIN,
        radiusM: 100,
        gpsVerified: false,
      },
    });
    act(() => byLabel(root, "Office name").props.onChangeText("HQ"));

    await tap(root, "Save changes");

    expect(svc.update).not.toHaveBeenCalled();
    expect(svc.create).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(
      hasText(
        root,
        "This office could not be loaded. Check your connection and try again."
      )
    ).toBe(true);
  });
});

describe("OfficeFormScreen save failure copy", () => {
  it("a generic save failure shows the server message inline and stays on screen", async () => {
    svc.create.mockRejectedValue({ status: 500, message: "Server down" });
    const { root, navigation } = await mount({
      pickedLocation: { ...PIN, radiusM: 100, gpsVerified: false },
    });
    act(() => byLabel(root, "Office name").props.onChangeText("HQ"));

    await tap(root, "Create office");

    expect(hasText(root, "Server down")).toBe(true);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

describe("OfficeFormScreen archive blocked errors", () => {
  async function openArchiveAndConfirm() {
    const view = await mount({ officeId: "o1" });
    await tap(view.root, "Archive office");
    const confirm = archiveConfirm(view.root);
    expect(confirm.props.visible).toBe(true);
    await act(async () => {
      await confirm.props.onConfirm();
    });
    return view;
  }

  it("zero blockers shows the generic assigned-employees copy (never '0 employees')", async () => {
    svc.get.mockResolvedValue(detail());
    svc.archive.mockRejectedValue({
      code: "ATTENDANCE_OFFICE_ARCHIVE_BLOCKED",
      message: "blocked",
      details: { blockers: [] },
    });

    const { root, navigation } = await openArchiveAndConfirm();

    expect(
      hasText(root, "Employees are still assigned here — reassign them first")
    ).toBe(true);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it("one blocker uses singular wording", async () => {
    svc.get.mockResolvedValue(detail());
    svc.archive.mockRejectedValue({
      code: "ATTENDANCE_OFFICE_ARCHIVE_BLOCKED",
      message: "blocked",
      details: { blockers: [{ id: "e1" }] },
    });

    const { root } = await openArchiveAndConfirm();

    expect(
      hasText(root, "1 employee is still assigned here — reassign them first")
    ).toBe(true);
  });

  it("many blockers use plural wording", async () => {
    svc.get.mockResolvedValue(detail());
    svc.archive.mockRejectedValue({
      code: "ATTENDANCE_OFFICE_ARCHIVE_BLOCKED",
      message: "blocked",
      details: { blockers: [{ id: "e1" }, { id: "e2" }] },
    });

    const { root } = await openArchiveAndConfirm();

    expect(
      hasText(root, "2 employees are still assigned here — reassign them first")
    ).toBe(true);
  });

  it("missing details falls back to the generic assigned-employees copy", async () => {
    svc.get.mockResolvedValue(detail());
    svc.archive.mockRejectedValue({
      code: "ATTENDANCE_OFFICE_ARCHIVE_BLOCKED",
      message: "blocked",
    });

    const { root } = await openArchiveAndConfirm();

    expect(
      hasText(root, "Employees are still assigned here — reassign them first")
    ).toBe(true);
  });

  it("a non-blocked archive failure shows the server message", async () => {
    svc.get.mockResolvedValue(detail());
    svc.archive.mockRejectedValue({
      message: "Could not archive",
      status: 500,
    });

    const { root, navigation } = await openArchiveAndConfirm();

    expect(hasText(root, "Could not archive")).toBe(true);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });
});

describe("OfficeFormScreen archive confirm cancel + navigation", () => {
  it("cancelling the archive dialog writes nothing and hides the dialog", async () => {
    svc.get.mockResolvedValue(detail());
    const { root } = await mount({ officeId: "o1" });

    await tap(root, "Archive office");
    expect(archiveConfirm(root).props.visible).toBe(true);

    await act(async () => {
      archiveConfirm(root).props.onCancel();
    });

    expect(archiveConfirm(root).props.visible).toBe(false);
    expect(svc.archive).not.toHaveBeenCalled();
  });

  it("header back calls navigation.goBack on an add form", async () => {
    const { root, navigation } = await mount({});
    const back = root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("opening the map picker passes the current pin + radius in office mode", async () => {
    const { root, navigation } = await mount({});
    await tap(root, "Set location on map");

    expect(navigation.navigate).toHaveBeenCalledWith("MapPinPicker", {
      mode: "office",
      initialLatitude: undefined,
      initialLongitude: undefined,
      radiusM: 100,
    });
  });

  it("opening the map picker on a loaded office passes its saved pin + radius", async () => {
    svc.get.mockResolvedValue(
      detail({ latitude: 18.52, longitude: 73.85, radiusM: 250 })
    );
    const { root, navigation } = await mount({ officeId: "o1" });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await tap(root, "Adjust pin location on map");

    expect(navigation.navigate).toHaveBeenCalledWith("MapPinPicker", {
      mode: "office",
      initialLatitude: 18.52,
      initialLongitude: 73.85,
      radiusM: 250,
    });
  });
});
