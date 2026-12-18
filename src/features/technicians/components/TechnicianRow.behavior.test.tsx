/**
 * TechnicianRow — the call button's dial target (10-digit mobile vs a short
 * non-mobile number) and the SMS status callback wired into InviteSmsNotice.
 */
const mockSetTechnicianSmsStatus = jest.fn();
jest.mock("../useTechnicians", () => ({
  setTechnicianSmsStatus: (...args: unknown[]) =>
    mockSetTechnicianSmsStatus(...args),
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Linking } from "react-native";
import { InviteSmsNotice } from "./InviteSmsNotice";
import { TechnicianRow } from "./TechnicianRow";
import type { Technician } from "../types";

const BASE: Technician = {
  id: "invite_abc",
  name: "Ravi Kumar",
  countryCode: "+91",
  phone: "91111 11111",
  status: "offline",
  isInvited: true,
  invitedAt: "2026-11-11T00:00:00Z",
  skillIds: [],
};

function render(technician: Technician = BASE, canResend = false) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <TechnicianRow technician={technician} canResend={canResend} />
    );
  });
  return renderer;
}

function callButton(renderer: ReactTestRenderer) {
  return renderer.root.findAll(
    (node) =>
      node.props.accessibilityLabel === "Call Ravi Kumar" &&
      typeof node.props.onPress === "function"
  )[0]!;
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("TechnicianRow call target", () => {
  it("dials a spaced 10-digit number with +91 and digits only", () => {
    const renderer = render();
    act(() => {
      callButton(renderer).props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith("tel:+919111111111");
  });

  it("dials a non-10-digit stored number as its digits only", () => {
    const renderer = render({ ...BASE, phone: "123-45" });
    act(() => {
      callButton(renderer).props.onPress();
    });
    expect(Linking.openURL).toHaveBeenCalledWith("tel:12345");
  });

  it("uses the technician's country code for the row display", () => {
    const renderer = render({
      ...BASE,
      countryCode: "+1",
      phone: "4155550100",
    });
    const labels = renderer.root
      .findAll(
        (node) =>
          typeof node.props.accessibilityLabel === "string" &&
          node.props.accessibilityLabel.startsWith("Ravi Kumar")
      )
      .map((node) => node.props.accessibilityLabel);
    expect(labels).toContain("Ravi Kumar, +1 4155550100, offline");
  });
});

describe("TechnicianRow SMS status callback", () => {
  it("forwards the notice's status callback with the technician id", () => {
    const renderer = render(BASE, true);
    const notice = renderer.root.findByType(InviteSmsNotice);
    act(() => {
      notice.props.onStatus("failed");
    });
    expect(mockSetTechnicianSmsStatus).toHaveBeenCalledWith(
      "invite_abc",
      "failed"
    );
  });

  it("does not render the notice for a non-admin", () => {
    const renderer = render(BASE, false);
    expect(renderer.root.findAllByType(InviteSmsNotice)).toHaveLength(0);
  });
});
