/**
 * RejectJobSheet — reason form behavior: a fresh reason on every open,
 * trimmed reason on confirm, optional error line, and dismiss/confirm guards
 * while the rejection is in flight.
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Button, Input, Sheet } from "../../../components/ui";
import { RejectJobSheet } from "./RejectJobSheet";

function render(
  props: Partial<React.ComponentProps<typeof RejectJobSheet>> = {}
) {
  const onClose = props.onClose ?? jest.fn();
  const onConfirm = props.onConfirm ?? jest.fn();
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <RejectJobSheet
        visible
        jobNumber="JB-2026-0042"
        employeeName="Anil Kumar"
        submitting={false}
        onClose={onClose}
        onConfirm={onConfirm}
        {...props}
      />
    );
  });
  return { renderer, onClose, onConfirm };
}

function reasonInput(renderer: ReactTestRenderer) {
  return renderer.root.findByType(Input);
}

function rejectButton(renderer: ReactTestRenderer) {
  return renderer.root
    .findAllByType(Button)
    .find((button) => button.props.children === "Reject job")!;
}

describe("RejectJobSheet", () => {
  it("quotes the employee and job, and submits a trimmed reason", () => {
    const onConfirm = jest.fn();
    const { renderer } = render({ onConfirm });
    expect(renderer.root.findByType(Sheet).props.subtitle).toContain(
      "Anil Kumar created JB-2026-0042."
    );

    act(() => {
      reasonInput(renderer).props.onChangeText("  Already fixed  ");
    });
    act(() => {
      rejectButton(renderer).props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledWith("Already fixed");
  });

  it("submits an empty string when no reason is entered", () => {
    const onConfirm = jest.fn();
    const { renderer } = render({ onConfirm });
    act(() => {
      rejectButton(renderer).props.onPress();
    });
    expect(onConfirm).toHaveBeenCalledWith("");
  });

  it("resets the reason on each open", () => {
    const onConfirm = jest.fn();
    const { renderer } = render({ onConfirm });
    act(() => {
      reasonInput(renderer).props.onChangeText("Old reason");
    });

    act(() => {
      renderer.update(
        <RejectJobSheet
          visible={false}
          jobNumber="JB-2026-0042"
          employeeName="Anil Kumar"
          submitting={false}
          onClose={jest.fn()}
          onConfirm={onConfirm}
        />
      );
    });
    act(() => {
      renderer.update(
        <RejectJobSheet
          visible
          jobNumber="JB-2026-0043"
          employeeName="Meena"
          submitting={false}
          onClose={jest.fn()}
          onConfirm={onConfirm}
        />
      );
    });
    expect(reasonInput(renderer).props.value).toBe("");
    expect(renderer.root.findByType(Sheet).props.subtitle).toContain(
      "Meena created JB-2026-0043."
    );
  });

  it("falls back to generic copy without a job number or employee name", () => {
    const { renderer } = render({ jobNumber: null, employeeName: null });
    expect(renderer.root.findByType(Sheet).props.subtitle).toBe(
      "A reason is optional — they'll see it on the job."
    );
  });

  it("blocks dismissal and submit while submitting and shows an error line", () => {
    const onConfirm = jest.fn();
    const onClose = jest.fn();
    const { renderer } = render({
      submitting: true,
      error: "Couldn't reject",
      onConfirm,
      onClose,
    });
    expect(renderer.root.findByType(Sheet).props.dismissible).toBe(false);
    expect(rejectButton(renderer).props.disabled).toBe(true);
    expect(
      renderer.root.findAllByProps({ message: "Couldn't reject" })
    ).not.toHaveLength(0);
  });

  it("closes through the sheet onClose callback", () => {
    const onClose = jest.fn();
    const { renderer } = render({ onClose });
    act(() => {
      renderer.root.findByType(Sheet).props.onClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
