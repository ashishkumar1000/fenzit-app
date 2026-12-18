/**
 * DateTimeFields — one `Date` edited through a Date and a Time field.
 *
 * Android opens the imperative system dialog (`DateTimePickerAndroid.open`);
 * iOS opens an inline sheet whose edits stay in a draft until "Done" commits
 * (a backdrop/back tap discards them). The displayed date/time strings are
 * hand-formatted, so midnight/noon and month/day boundaries must read
 * correctly in both fields.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Modal, Platform, Text } from "react-native";

jest.mock("@react-native-community/datetimepicker", () => ({
  __esModule: true,
  default: (props: Record<string, unknown>) =>
    require("react").createElement("DateTimePicker", props),
  DateTimePickerAndroid: { open: jest.fn() },
}));

import DateTimePicker, {
  DateTimePickerAndroid,
} from "@react-native-community/datetimepicker";
import { Button } from "../../../components/ui";
import { DateTimeFields } from "./DateTimeFields";

const openAndroid = DateTimePickerAndroid.open as jest.Mock;

afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
  setPlatform("ios");
});

function setPlatform(os: "ios" | "android") {
  Object.defineProperty(Platform, "OS", { value: os, configurable: true });
}

function mount(value: Date, onChange = jest.fn()) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<DateTimeFields value={value} onChange={onChange} />);
  });
  return { renderer, onChange };
}

function text(root: ReactTestRenderer["root"]): string[] {
  return root
    .findAllByType(Text)
    .map((node) => String(node.props.children))
    .filter((value) => value !== "Date" && value !== "Time");
}

function field(root: ReactTestRenderer["root"], label: string) {
  const match = root.findAll(
    (node) =>
      typeof node.props.accessibilityLabel === "string" &&
      node.props.accessibilityLabel.startsWith(`${label}: `)
  )[0];
  if (!match) throw new Error(`field ${label} not found`);
  return match;
}

describe("DateTimeFields — formatted values", () => {
  it("formats a date with a zero-padded day and short month", () => {
    const value = new Date(2026, 5, 7, 14, 5);
    const { renderer } = mount(value);
    expect(field(renderer.root, "Date").props.accessibilityLabel).toBe(
      "Date: 07 Jun 2026"
    );
    expect(text(renderer.root)).toEqual(["07 Jun 2026", "2:05 PM"]);
  });

  it("formats midnight and noon as 12 with the right meridiem", () => {
    const midnight = mount(new Date(2026, 0, 1, 0, 5));
    expect(text(midnight.renderer.root)).toEqual(["01 Jan 2026", "12:05 AM"]);

    const noon = mount(new Date(2026, 11, 31, 12, 0));
    expect(text(noon.renderer.root)).toEqual(["31 Dec 2026", "12:00 PM"]);
  });

  it("uses 1–11 across morning and evening hours", () => {
    expect(text(mount(new Date(2026, 6, 4, 9, 7)).renderer.root)[1]).toBe(
      "9:07 AM"
    );
    expect(text(mount(new Date(2026, 6, 4, 23, 59)).renderer.root)[1]).toBe(
      "11:59 PM"
    );
  });
});

describe("DateTimeFields — Android system dialog", () => {
  beforeEach(() => setPlatform("android"));

  it("opens the date dialog with today as minimum and reports the picked date", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 17, 10, 0));
    const value = new Date(2026, 5, 17, 10, 0);
    const { renderer, onChange } = mount(value);
    const picked = new Date(2026, 5, 18, 10, 0);

    act(() => {
      field(renderer.root, "Date").props.onPress();
    });

    expect(openAndroid).toHaveBeenCalledTimes(1);
    const options = openAndroid.mock.calls[0][0] as Record<string, unknown>;
    expect(options).toMatchObject({
      value,
      mode: "date",
      is24Hour: false,
    });
    expect(options.minimumDate).toBeInstanceOf(Date);
    const minimumDate = options.minimumDate as Date;
    expect(minimumDate.getFullYear()).toBe(2026);
    expect(minimumDate.getMonth()).toBe(5);
    expect(minimumDate.getDate()).toBe(17);
    expect(minimumDate.getHours()).toBe(10);
    expect(minimumDate.getMinutes()).toBe(0);
    expect(options).not.toHaveProperty("onChange");

    (options.onValueChange as (e: unknown, d: Date) => void)({}, picked);
    expect(onChange).toHaveBeenCalledWith(picked);
  });

  it("opens the time dialog without a minimum date and reports the picked time", () => {
    const value = new Date(2026, 5, 17, 10, 0);
    const { renderer, onChange } = mount(value);
    const picked = new Date(2026, 5, 17, 16, 30);

    act(() => {
      field(renderer.root, "Time").props.onPress();
    });

    const options = openAndroid.mock.calls[0][0] as Record<string, unknown>;
    expect(options).toMatchObject({ value, mode: "time", is24Hour: false });
    expect(options.minimumDate).toBeUndefined();

    (options.onValueChange as (e: unknown, d: Date) => void)({}, picked);
    expect(onChange).toHaveBeenCalledWith(picked);
  });

  it("never renders the iOS sheet on Android even after a picker tap", () => {
    const { renderer } = mount(new Date(2026, 5, 17, 10, 0));
    act(() => {
      field(renderer.root, "Date").props.onPress();
    });
    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
  });
});

describe("DateTimeFields — iOS sheet", () => {
  it("opens the date sheet without committing until Done", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 5, 17, 10, 0));
    const value = new Date(2026, 5, 17, 10, 0);
    const picked = new Date(2026, 5, 18, 10, 0);
    const { renderer, onChange } = mount(value);

    act(() => {
      field(renderer.root, "Date").props.onPress();
    });
    const picker = renderer.root.findByType(DateTimePicker as never);
    expect(picker.props).toMatchObject({
      value,
      mode: "date",
      display: "spinner",
    });
    expect(picker.props.minimumDate).toBeInstanceOf(Date);
    const minimumDate = picker.props.minimumDate as Date;
    expect(minimumDate.getFullYear()).toBe(2026);
    expect(minimumDate.getMonth()).toBe(5);
    expect(minimumDate.getDate()).toBe(17);
    expect(minimumDate.getHours()).toBe(10);
    expect(minimumDate.getMinutes()).toBe(0);

    // Moving the spinner only updates the draft, not the caller's value.
    act(() => {
      picker.props.onValueChange({}, picked);
    });
    expect(onChange).not.toHaveBeenCalled();

    // Done commits exactly once with the draft and closes the sheet.
    const done = renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Done");
    act(() => {
      done!.props.onPress();
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith(picked);
    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
  });

  it("opens the time sheet with no minimum date", () => {
    const value = new Date(2026, 5, 17, 10, 0);
    const { renderer } = mount(value);
    act(() => {
      field(renderer.root, "Time").props.onPress();
    });
    const picker = renderer.root.findByType(DateTimePicker as never);
    expect(picker.props.mode).toBe("time");
    expect(picker.props.minimumDate).toBeUndefined();
  });

  it("discards draft edits on a backdrop tap", () => {
    const value = new Date(2026, 5, 17, 10, 0);
    const { renderer, onChange } = mount(value);
    act(() => {
      field(renderer.root, "Date").props.onPress();
    });
    const picker = renderer.root.findByType(DateTimePicker as never);
    act(() => {
      picker.props.onValueChange({}, new Date(2026, 5, 20, 10, 0));
    });

    // The backdrop is the full-screen absolute pressable inside the modal.
    const backdrop = renderer.root.findAll(
      (node) =>
        typeof node.props.onPress === "function" &&
        Array.isArray(node.props.style) === false &&
        node.props.style?.position === "absolute"
    )[0];
    expect(backdrop).toBeDefined();
    act(() => {
      backdrop.props.onPress();
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);
  });

  it("closes on the modal back request and reseeds the draft on the next open", () => {
    const value = new Date(2026, 5, 17, 10, 0);
    const { renderer, onChange } = mount(value);
    act(() => {
      field(renderer.root, "Date").props.onPress();
    });
    const picker = renderer.root.findByType(DateTimePicker as never);
    act(() => {
      picker.props.onValueChange({}, new Date(2026, 5, 20, 10, 0));
    });
    act(() => {
      renderer.root.findByType(Modal).props.onRequestClose();
    });
    expect(renderer.root.findAllByType(Modal)).toHaveLength(0);

    // A later open starts from the caller's value, not the discarded draft.
    act(() => {
      field(renderer.root, "Date").props.onPress();
    });
    expect(
      renderer.root.findByType(DateTimePicker as never).props.value
    ).toEqual(value);
    act(() => {
      renderer.root
        .findAllByType(Button)
        .find((b) => b.props.children === "Done")!
        .props.onPress();
    });
    expect(onChange).toHaveBeenCalledWith(value);
  });
});
