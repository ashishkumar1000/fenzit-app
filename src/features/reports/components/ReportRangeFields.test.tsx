/**
 * ReportRangeFields — the From/To date pair (story 12-6). The native picker
 * package is stubbed by the root `__mocks__` manual mock: Android opens the
 * system dialog imperatively (bounded by the chosen From and today), iOS
 * mounts a spinner sheet whose draft commits only on Done (a backdrop /
 * back press discards it).
 */
import React from "react";
import { Modal, Platform, Text } from "react-native";
import { act, create } from "react-test-renderer";
import type { ReactTestInstance, ReactTestRenderer } from "react-test-renderer";
const {
  __getLastAndroidOpenArgs,
  __getLastTimePickerProps,
  __resetTimePickerMock,
} = require("@react-native-community/datetimepicker") as {
  __getLastAndroidOpenArgs: () => Record<string, unknown> | null;
  __getLastTimePickerProps: () => Record<string, unknown> | null;
  __resetTimePickerMock: () => void;
};
import { Button } from "../../../components/ui";
import { ReportRangeFields } from "./ReportRangeFields";

const realOs = Platform.OS;

const mounted: ReactTestRenderer[] = [];

function renderFields(
  props: {
    startDate?: string;
    endDate?: string;
    todayIso?: string;
    onChange?: (next: { startDate?: string; endDate?: string }) => void;
  } = {}
) {
  const onChange = jest.fn();
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <ReportRangeFields
        startDate={props.startDate ?? "2026-09-01"}
        endDate={props.endDate ?? "2026-09-10"}
        todayIso={props.todayIso ?? "2026-09-20"}
        onChange={props.onChange ?? onChange}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, onChange };
}

function fieldButton(
  root: ReactTestInstance,
  label: string
): ReactTestInstance {
  const match = root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "button" &&
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function"
    )
    .at(0);
  if (match == null) throw new Error(`no field button labelled "${label}"`);
  return match;
}

function texts(root: ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.join("")
        : String(node.props.children ?? "")
    );
}

beforeEach(() => {
  Platform.OS = "android";
  __resetTimePickerMock();
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  Platform.OS = realOs;
});

describe("the date pair labels", () => {
  it("prints each chosen IST date in day-month-year form with its a11y label", () => {
    const { root } = renderFields();
    const copy = texts(root);
    expect(copy).toContain("1 Sep 2026");
    expect(copy).toContain("10 Sep 2026");
    expect(fieldButton(root, "From date: 2026-09-01")).toBeDefined();
    expect(fieldButton(root, "To date: 2026-09-10")).toBeDefined();
  });
});

describe("Android — the system dialog", () => {
  it("From opens bounded by today and emits the picked start date", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "From date: 2026-09-01").props.onPress();
    });
    const args = __getLastAndroidOpenArgs()!;
    expect(args.mode).toBe("date");
    expect(args.value).toEqual(new Date(2026, 8, 1));
    expect(args.minimumDate).toBeUndefined();
    expect(args.maximumDate).toEqual(new Date(2026, 8, 20));

    act(() => {
      (args.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 5)
      );
    });
    expect(onChange).toHaveBeenCalledWith({ startDate: "2026-09-05" });

    // A cancelled/dismissed dialog carries no selection: nothing is emitted.
    act(() => {
      (args.onValueChange as (e: unknown, d: unknown) => void)({}, undefined);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("To opens bounded by the chosen From and emits the picked end date", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "To date: 2026-09-10").props.onPress();
    });
    const args = __getLastAndroidOpenArgs()!;
    expect(args.value).toEqual(new Date(2026, 8, 10));
    expect(args.minimumDate).toEqual(new Date(2026, 8, 1));
    expect(args.maximumDate).toEqual(new Date(2026, 8, 20));

    act(() => {
      (args.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 15)
      );
    });
    expect(onChange).toHaveBeenCalledWith({ endDate: "2026-09-15" });
  });
});

describe("iOS — the spinner sheet", () => {
  beforeEach(() => {
    Platform.OS = "ios";
  });

  function doneButton(root: ReactTestInstance): ReactTestInstance {
    const button = root
      .findAllByType(Button)
      .find((node) => node.props.children === "Done");
    if (button == null) throw new Error("Done button not rendered");
    return button;
  }

  function sheetModal(root: ReactTestInstance): ReactTestInstance {
    return root.findByType(Modal);
  }

  it("From opens a draft sheet bounded by today; Done commits it and closes", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "From date: 2026-09-01").props.onPress();
    });
    expect(root.findAllByType(Modal)).toHaveLength(1);
    const picker = __getLastTimePickerProps()!;
    expect(picker.value).toEqual(new Date(2026, 8, 1));
    expect(picker.minimumDate).toBeUndefined();
    expect(picker.maximumDate).toEqual(new Date(2026, 8, 20));

    act(() => {
      (picker.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 7)
      );
      // A null selection (spinner settling) leaves the draft untouched.
      (picker.onValueChange as (e: unknown, d: unknown) => void)({}, undefined);
    });
    expect(onChange).not.toHaveBeenCalled();

    act(() => {
      doneButton(root).props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith({ startDate: "2026-09-07" });
    expect(root.findAllByType(Modal)).toHaveLength(0);
  });

  it("To is bounded by the chosen From; Done commits the end date", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "To date: 2026-09-10").props.onPress();
    });
    const picker = __getLastTimePickerProps()!;
    expect(picker.value).toEqual(new Date(2026, 8, 10));
    expect(picker.minimumDate).toEqual(new Date(2026, 8, 1));
    expect(picker.maximumDate).toEqual(new Date(2026, 8, 20));

    act(() => {
      (picker.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 12)
      );
    });
    act(() => {
      doneButton(root).props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith({ endDate: "2026-09-12" });
    expect(root.findAllByType(Modal)).toHaveLength(0);
  });

  it("a backdrop tap discards the draft without emitting a change", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "From date: 2026-09-01").props.onPress();
    });
    const picker = __getLastTimePickerProps()!;
    act(() => {
      (picker.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 9)
      );
    });

    const backdrop = root
      .findAll(
        (node) =>
          typeof node.props.onPress === "function" &&
          node.props.children == null &&
          node.props.accessibilityRole == null
      )
      .at(0);
    expect(backdrop).toBeDefined();
    act(() => {
      backdrop!.props.onPress();
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(root.findAllByType(Modal)).toHaveLength(0);
  });

  it("the hardware back request closes the sheet without committing", () => {
    const { root, onChange } = renderFields();

    act(() => {
      fieldButton(root, "To date: 2026-09-10").props.onPress();
    });
    const picker = __getLastTimePickerProps()!;
    act(() => {
      (picker.onValueChange as (e: unknown, d: unknown) => void)(
        {},
        new Date(2026, 8, 14)
      );
    });

    act(() => {
      sheetModal(root).props.onRequestClose();
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(root.findAllByType(Modal)).toHaveLength(0);
  });
});
