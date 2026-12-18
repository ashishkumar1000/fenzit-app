/**
 * CustomerRow — optional location line, job count/date stats, pin warning
 * and the non-interactive variant (no onPress).
 */
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { Card } from "../../../components/ui";
import { CustomerRow } from "./CustomerRow";
import type { Customer } from "../types";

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

function render(props: Partial<React.ComponentProps<typeof CustomerRow>> = {}) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<CustomerRow customer={customer()} {...props} />);
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children)
    );
}

describe("CustomerRow", () => {
  it("shows destination details, job count/date and no-pin notice when unpinned", () => {
    const renderer = render();
    const copy = texts(renderer);
    expect(copy).toEqual(
      expect.arrayContaining([
        "Ravi Kumar",
        "Chennai · 12 Anna Nagar",
        "+91 9000000002",
        "2 jobs",
        "Last 12 Aug 26",
        "No map pin",
      ])
    );
  });

  it("hides the pin notice and last-job line when pinned and no history", () => {
    const renderer = render({
      customer: customer({
        latitude: 13.08,
        longitude: 80.27,
        jobCount: 0,
        lastJobDate: null,
      }),
    });
    const copy = texts(renderer);
    expect(copy).toContain("No jobs");
    expect(copy).not.toContain("No map pin");
    expect(copy.some((line) => line.startsWith("Last "))).toBe(false);
  });

  it("renders a singular job label and omits an empty location line", () => {
    const renderer = render({
      customer: customer({
        address: null,
        city: null,
        jobCount: 1,
        latitude: 13.08,
        longitude: 80.27,
      }),
    });
    const copy = texts(renderer);
    expect(copy).toEqual(
      expect.arrayContaining([
        "Ravi Kumar",
        "+91 9000000002",
        "1 job",
        "Last 12 Aug 26",
      ])
    );
    expect(copy).not.toContain("Chennai · 12 Anna Nagar");
    expect(copy.some((line) => line.includes("·"))).toBe(false);
    expect(copy.some((line) => line.includes("Chennai"))).toBe(false);
    expect(copy.some((line) => line.includes("Anna Nagar"))).toBe(false);
    expect(copy.some((line) => /null|undefined/.test(line))).toBe(false);
  });

  it("is non-interactive without onPress and invokes onPress with the customer", () => {
    const plain = render();
    const card = () => plain.root.findByType(Card);
    expect(typeof card().props.onPress).toBe("undefined");
    expect(card().props.interactive).toBe(false);

    const onPress = jest.fn();
    const clickable = render({ onPress });
    expect(clickable.root.findByType(Card).props.interactive).toBe(true);
    act(() => {
      clickable.root.findByType(Card).props.onPress();
    });
    expect(onPress).toHaveBeenCalledWith(customer());
  });
});
