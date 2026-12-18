/**
 * TechnicianRow — the compact directory row (2026-11-29 redesign).
 * The row reads name + full phone + status; the employee code stays
 * searchable in `format.ts` but is no longer a chip in the row.
 */
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { TechnicianRow } from "./TechnicianRow";
import type { Technician } from "../types";

const BASE: Technician = {
  id: "tech-1",
  name: "Ravi Kumar",
  countryCode: "+91",
  phone: "9111111111",
  status: "active",
  invitedAt: "2026-06-01T00:00:00Z",
  skillIds: ["skill-1"],
};

function renderRow(technician: Technician) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <TechnicianRow technician={technician} onPress={() => {}} />
    );
  });
  const strings: string[] = [];
  const walk = (node: ReactTestRenderer.ReactTestInstance) => {
    const { children } = node.props as { children?: unknown };
    if (typeof children === "string") strings.push(children);
    if (Array.isArray(children)) {
      for (const c of children) if (typeof c === "string") strings.push(c);
    }
    node.children.forEach((child) => {
      if (typeof child === "string") strings.push(child);
      else walk(child as ReactTestRenderer.ReactTestInstance);
    });
  };
  walk(renderer.root);
  return strings;
}

describe("TechnicianRow — compact directory row", () => {
  // The approved Account design (2026-11-29) dropped the EMP chip: the row
  // reads name + phone + status. The code stays searchable (format.ts).
  it("keeps the employee code out of the row while showing the full phone", () => {
    const strings = renderRow({ ...BASE, employeeCode: "EMP-004" });
    expect(strings).not.toContain("EMP-004");
    // Story 21-4 AC 9 as changed on 2026-11-12: the full phone shows on the row.
    expect(strings).toContain("+91 9111111111");
    expect(strings).toContain("Ravi Kumar");
    expect(strings).toContain("Active");
  });

  it("stays name + phone only when the code has not hydrated yet", () => {
    const strings = renderRow(BASE);
    expect(strings.join("")).toContain("+91 9111111111");
    expect(strings.join("")).not.toContain("EMP-");
    expect(strings.join("")).not.toContain("undefined");
  });
});

describe("the row as a target", () => {
  function mount(overrides: Partial<Technician>) {
    const onPress = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(
        <TechnicianRow
          technician={{ ...BASE, ...overrides }}
          onPress={onPress}
        />
      );
    });
    return { renderer, onPress };
  }

  it("opens the employee settings sheet from the row body", () => {
    const { renderer, onPress } = mount({});
    const body = renderer.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        String(n.props.accessibilityLabel ?? "").startsWith("Ravi Kumar")
    )[0];
    act(() => {
      body.props.onPress();
    });
    expect(onPress).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Ravi Kumar" })
    );
    // Screen readers are told what the button does, not just that it is one.
    expect(body.props.accessibilityHint).toBe("Opens job settings");
  });

  it("the status pill is part of that target, not a dead patch", () => {
    const { renderer } = mount({});
    const body = renderer.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        typeof n.props.onPress === "function" &&
        String(n.props.accessibilityLabel ?? "").startsWith("Ravi Kumar")
    )[0];
    // Walking the body's own subtree finds the rendered status word.
    const words: string[] = [];
    const walk = (node: ReactTestRenderer.ReactTestInstance) => {
      const { children } = node.props as { children?: unknown };
      if (typeof children === "string") words.push(children);
      node.children.forEach((child) => {
        if (typeof child === "string") words.push(child);
        else walk(child as ReactTestRenderer.ReactTestInstance);
      });
    };
    walk(body);
    expect(words).toContain("Active");
  });

  it("shows a clean dial code even when the stored number carries spaces", () => {
    const strings = renderRow({ ...BASE, phone: "98765 43210" });
    expect(strings).toContain("+91 9876543210");
  });
});
