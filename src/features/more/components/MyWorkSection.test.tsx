/**
 * MyWorkSection (plan 28-20): rows only for a tracked admin/viewer; the
 * payslips row follows the `payslips` module; taps open the right route.
 */
let mockSession: {
  role: string | null;
  isOwner: boolean | null;
} | null = null;
let mockPayslips = true;

jest.mock("../../auth", () => ({
  useAuth: () => ({ session: mockSession }),
}));
jest.mock("../../appModules", () => ({
  useModuleVisible: (m: string) => (m === "payslips" ? mockPayslips : true),
}));

import React from "react";
import { act, create } from "react-test-renderer";
import { SettingsRow } from "../../../components/SettingsRow";
import { MyWorkSection } from "./MyWorkSection";

function render(onOpen = jest.fn()) {
  let r!: ReturnType<typeof create>;
  act(() => {
    r = create(<MyWorkSection onOpen={onOpen} />);
  });
  const titles = r.root.findAllByType(SettingsRow).map((x) => x.props.title);
  return { r, onOpen, titles };
}

beforeEach(() => {
  mockPayslips = true;
  mockSession = { role: "viewer", isOwner: false };
});

describe("MyWorkSection visibility", () => {
  it.each(["company_admin", "viewer"])(
    "%s (not owner) sees both rows",
    (role) => {
      mockSession = { role, isOwner: false };
      expect(render().titles).toEqual(["My attendance", "My payslips"]);
    }
  );

  it.each([
    ["the owner", { role: "company_admin", isOwner: true }],
    [
      "an unsynced session (isOwner null)",
      { role: "company_admin", isOwner: null },
    ],
    ["an employee", { role: "employee", isOwner: false }],
    ["no role", { role: null, isOwner: false }],
    ["signed out", null],
  ])("%s sees nothing", (_n, session) => {
    mockSession = session;
    const { r, titles } = render();
    expect(titles).toEqual([]);
    expect(r.toJSON()).toBeNull();
  });

  it("hides the payslips row when the module is off, keeps attendance", () => {
    mockPayslips = false;
    expect(render().titles).toEqual(["My attendance"]);
  });
});

describe("MyWorkSection taps", () => {
  it("opens MyAttendance and MyPayslips", () => {
    const { r, onOpen } = render();
    const rows = r.root.findAllByType(SettingsRow);
    act(() => rows[0].props.onPress());
    act(() => rows[1].props.onPress());
    expect(onOpen.mock.calls).toEqual([["MyAttendance"], ["MyPayslips"]]);
  });
});
