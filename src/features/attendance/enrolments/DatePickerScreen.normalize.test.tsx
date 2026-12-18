/**
 * DatePickerScreen — date normalisation boundaries and navigation beyond the
 * confirm-routing suite:
 *  - the library's onChange can emit a string, a dayjs-like object, a JS Date
 *    (local midnight — must not shift a day in a negative-offset timezone), or
 *    nothing;
 *  - clearing selection disables Confirm and shows "Pick a date";
 *  - the prefilled value drives the "Set <day> <Mon>" label;
 *  - header back leaves without returning a date.
 */
jest.mock("react-native-ui-datepicker", () => {
  const { Text } = require("react-native");
  return {
    __esModule: true,
    default: ({ onChange }: { onChange: (v: { date: unknown }) => void }) => {
      onChangeRef = onChange;
      return <Text>fake-calendar</Text>;
    },
  };
});

import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Button } from "../../../components/ui";
import DatePickerScreen from "./DatePickerScreen";

let onChangeRef: ((v: { date: unknown }) => void) | null = null;

const popTo = jest.fn();
const goBack = jest.fn();
const setParams = jest.fn();

function renderScreen(params: Record<string, unknown>) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <DatePickerScreen
        navigation={{ popTo, goBack, setParams } as never}
        route={{ key: "datepicker", name: "DatePicker", params } as never}
      />
    );
  });
  return renderer;
}

function choose(renderer: ReactTestRenderer.ReactTestRenderer, date: unknown) {
  act(() => {
    onChangeRef!({ date });
  });
  return renderer.root.findAllByType(Button)[0];
}

function confirm(renderer: ReactTestRenderer.ReactTestRenderer, date: unknown) {
  const button = choose(renderer, date);
  act(() => {
    button.props.onPress();
  });
}

beforeEach(() => {
  onChangeRef = null;
  popTo.mockClear();
  goBack.mockClear();
  setParams.mockClear();
});

describe("DatePickerScreen toIso normalisation", () => {
  it("slices an ISO timestamp string to the YYYY-MM-DD date", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: null,
      returnTo: "LeaveApply",
      context: "from",
    });
    confirm(renderer, "2026-10-05T00:00:00.000Z");
    expect(popTo).toHaveBeenCalledWith(
      "LeaveApply",
      { pickedDate: "2026-10-05", context: "from" },
      { merge: true }
    );
    act(() => renderer.unmount());
  });

  it("uses a dayjs-like object's format('YYYY-MM-DD')", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: null,
      returnTo: "AttendanceEnrolments",
      context: "start:e1",
    });
    confirm(renderer, { format: () => "2026-11-09" });
    expect(popTo).toHaveBeenCalledWith(
      "AttendanceEnrolments",
      { pickedDate: "2026-11-09", context: "start:e1" },
      { merge: true }
    );
    act(() => renderer.unmount());
  });

  it("reads a JS Date from its LOCAL components (tap 16 stays 16)", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: null,
      returnTo: "ApplyOnBehalf",
      context: "to",
    });
    confirm(renderer, new Date(2026, 9, 16));
    expect(popTo).toHaveBeenCalledWith(
      "ApplyOnBehalf",
      { pickedDate: "2026-10-16", context: "to" },
      { merge: true }
    );
    act(() => renderer.unmount());
  });

  it("an empty/falsy date clears selection, disables Confirm and makes it a no-op", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: "2026-10-01",
      returnTo: "AttendanceEnrolments",
      context: "start:e1",
    });
    const button = choose(renderer, null);

    expect(button.props.children).toBe("Pick a date");
    expect(button.props.disabled).toBe(true);
    act(() => button.props.onPress());
    expect(popTo).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });

  it("an unrecognised value clears selection rather than fabricating a date", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: "2026-10-01",
      returnTo: "AttendanceEnrolments",
      context: "start:e1",
    });
    const button = choose(renderer, { unexpected: true });

    expect(button.props.children).toBe("Pick a date");
    expect(button.props.disabled).toBe(true);
    act(() => renderer.unmount());
  });

  it("a prefilled value produces the compact Set label", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: "2026-10-03",
      returnTo: "AttendanceEnrolments",
      context: "start:e1",
    });
    const button = renderer.root.findAllByType(Button)[0];
    expect(button.props.children).toBe("Set Oct 3");
    expect(button.props.disabled).toBe(false);
    act(() => renderer.unmount());
  });
});

describe("DatePickerScreen navigation", () => {
  it("header back calls goBack without returning a picked date", () => {
    const renderer = renderScreen({
      title: "Pick a date",
      value: "2026-10-01",
      returnTo: "AttendanceEnrolments",
      context: "start:e1",
    });
    const back = renderer.root
      .findAll(
        (n) =>
          n.props?.label === "Go back" && typeof n.props.onPress === "function"
      )
      .at(-1)!;
    act(() => back.props.onPress());

    expect(goBack).toHaveBeenCalledTimes(1);
    expect(popTo).not.toHaveBeenCalled();
    act(() => renderer.unmount());
  });
});
