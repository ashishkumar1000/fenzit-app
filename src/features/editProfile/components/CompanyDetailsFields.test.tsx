/**
 * CompanyDetailsFields — GST number and business-type picker on Edit profile.
 *
 * Owner view: editable GST input; business-type picker shows a loading
 * skeleton, an inline error with Retry, an empty-list hint, or the MultiSelect
 * when options exist; a typesError renders under the picker.
 * Viewer view: read-only GST with the owner-only helper, and saved business
 * types listed as labels (or "None added yet").
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import {
  Button,
  InlineError,
  Input,
  MultiSelect,
} from "../../../components/ui";
import type { BusinessType } from "../../../services";
import type { BusinessTypeOptionsState } from "../useBusinessTypeOptions";
import { CompanyDetailsFields } from "./CompanyDetailsFields";

type Options = BusinessTypeOptionsState & { retry: () => void };
type Props = Parameters<typeof CompanyDetailsFields>[0];

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(overrides: Partial<Props> = {}) {
  const props: Props = {
    canEdit: true,
    gstin: "",
    onChangeGstin: jest.fn(),
    gstinError: null,
    selectedCodes: [],
    onChangeCodes: jest.fn(),
    typesError: null,
    savedTypes: [],
    options: { status: "loading", options: [], retry: jest.fn() } as Options,
    ...overrides,
  };
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<CompanyDetailsFields {...props} />);
  });
  mounted.push(renderer);
  return { root: renderer.root, props };
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAllByType(Text)
    .flatMap((node) => [node.props.children])
    .flat()
    .filter((child): child is string => typeof child === "string");
}

const TYPES: BusinessType[] = [
  { code: "ac", label: "AC service" },
  { code: "plumbing", label: "Plumbing" },
];

describe("owner view", () => {
  it("renders the editable GST field and forwards edits and errors", () => {
    const onChangeGstin = jest.fn();
    const { root } = render({
      gstin: "29ABCDE1234F1Z5",
      onChangeGstin,
      gstinError: "Enter a 15-character GST number, like 29ABCDE1234F1Z5.",
    });
    const gst = root
      .findAllByType(Input)
      .find((i) => i.props.label === "GST number (optional)")!;

    expect(gst.props.disabled).toBe(false);
    expect(gst.props.helper).toBeUndefined();
    expect(gst.props.error).toBe(
      "Enter a 15-character GST number, like 29ABCDE1234F1Z5."
    );

    act(() => {
      gst.props.onChangeText("29ABCDE1234F1Z5");
    });
    expect(onChangeGstin).toHaveBeenCalledWith("29ABCDE1234F1Z5");
  });

  it("shows the loading skeleton while options load", () => {
    const { root } = render({
      options: { status: "loading", options: [], retry: jest.fn() },
    });

    expect(
      root.findAllByProps({ accessibilityLabel: "Loading business types" })
        .length
    ).toBeGreaterThanOrEqual(1);
    expect(root.findAllByType(MultiSelect)).toHaveLength(0);
  });

  it("shows the load error with a working Retry action", () => {
    const retry = jest.fn();
    const { root } = render({
      options: { status: "error", options: [], retry },
    });

    expect(texts(root)).toContain("Could not load business types.");
    const button = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Try again")!;
    act(() => {
      button.props.onPress();
    });
    expect(retry).toHaveBeenCalledTimes(1);
    expect(root.findAllByType(MultiSelect)).toHaveLength(0);
  });

  it("says when no business types are available yet", () => {
    const { root } = render({
      options: { status: "ready", options: [], retry: jest.fn() },
    });

    expect(texts(root)).toContain("No business types are available yet.");
    expect(root.findAllByType(MultiSelect)).toHaveLength(0);
  });

  it("maps ready options into the MultiSelect and forwards selections", () => {
    const onChangeCodes = jest.fn();
    const { root } = render({
      options: { status: "ready", options: TYPES, retry: jest.fn() },
      selectedCodes: ["ac"],
      onChangeCodes,
    });
    const multi = root.findByType(MultiSelect);

    expect(multi.props.options).toEqual([
      { value: "ac", label: "AC service" },
      { value: "plumbing", label: "Plumbing" },
    ]);
    expect(multi.props.value).toEqual(["ac"]);
    expect(multi.props.helper).toBe("Pick up to 10.");
    expect(multi.props.searchable).toBe(true);

    act(() => {
      multi.props.onChange(["ac", "plumbing"]);
    });
    expect(onChangeCodes).toHaveBeenCalledWith(["ac", "plumbing"]);
  });

  it("shows the types validation error under the picker", () => {
    const { root } = render({
      options: { status: "ready", options: TYPES, retry: jest.fn() },
      typesError: "Pick at least one business type.",
    });

    const errors = root.findAllByType(InlineError);
    expect(errors.map((e) => e.props.message)).toContain(
      "Pick at least one business type."
    );
  });
});

describe("viewer / read-only view", () => {
  it("disables the GST field, explains why, and lists saved business types", () => {
    const { root } = render({
      canEdit: false,
      gstin: "29ABCDE1234F1Z5",
      savedTypes: TYPES,
    });
    const gst = root
      .findAllByType(Input)
      .find((i) => i.props.label === "GST number (optional)")!;

    expect(gst.props.disabled).toBe(true);
    expect(gst.props.helper).toBe("Only the company owner can change this.");
    const shown = texts(root);
    expect(shown).toContain("Business types");
    expect(shown).toContain("AC service, Plumbing");
    expect(shown).toContain("Only the company owner can change this.");
    expect(root.findAllByType(MultiSelect)).toHaveLength(0);
  });

  it("shows None added yet when the company has no business types", () => {
    const { root } = render({ canEdit: false, savedTypes: [] });
    expect(texts(root)).toContain("None added yet");
  });

  it("does not render loading/error options UI for a viewer", () => {
    const { root } = render({
      canEdit: false,
      options: { status: "error", options: [], retry: jest.fn() },
    });
    expect(texts(root)).not.toContain("Could not load business types.");
    expect(root.findAllByType(Button)).toHaveLength(0);
  });
});
