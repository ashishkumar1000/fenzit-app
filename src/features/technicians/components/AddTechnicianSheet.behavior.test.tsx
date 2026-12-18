/**
 * AddTechnicianSheet — edge behaviors around the Reports-to stage and submit
 * guards not in the root sheet suite:
 *
 *  - a refused manager assignment surfaces the server message with a full
 *    stop and "No invite was sent." (or the generic line when no message);
 *  - a directory read failure shows the fallback copy and Retry retries the
 *    load; a server message is shown verbatim;
 *  - dismissing the sheet while the invite is in flight is ignored and does
 *    not reset the form; dismissing when idle resets and closes;
 *  - opening Reports-to is blocked while submitting;
 *  - the picker footer's Cancel returns to the employee form.
 */
jest.mock("../../skills", () => ({
  loadSkills: jest.fn().mockResolvedValue(undefined),
  useSkills: jest.fn(),
}));

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Text } from "react-native";
import { Button, Input, Sheet } from "../../../components/ui";
import { membersService } from "../../../services";
import type { ApiError, CompanyMember } from "../../../services";
import { useSkills } from "../../skills";
import { AddTechnicianSheet } from "./AddTechnicianSheet";
import { ManagerPickerStage } from "./ManagerPickerStage";

const useSkillsMock = useSkills as jest.Mock;
const listMembers = jest.spyOn(membersService, "listMembers");

const MEENA: CompanyMember = {
  userId: "u-meena",
  name: "Meena Iyer",
  countryCode: "+91",
  phoneNumber: "7700099001",
  employeeCode: "EMP-002",
  role: "viewer",
  status: "active",
  createdAt: "2026-11-20T00:00:00Z",
  avatarUrl: null,
  canCreateJobs: false,
  jobApprovalRequired: false,
  managerId: null,
  managerName: null,
  chain: [],
  headcount: 0,
  directReports: 0,
};

const mounted: ReactTestRenderer[] = [];

function renderSheet(
  props: {
    visible?: boolean;
    onClose?: () => void;
    onSubmit?: (input: unknown) => Promise<void>;
  } = {}
) {
  const onClose = props.onClose ?? jest.fn();
  const onSubmit = props.onSubmit ?? jest.fn().mockResolvedValue(undefined);
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <AddTechnicianSheet
        visible={props.visible ?? true}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, onClose, onSubmit };
}

function fillValidForm(
  root: ReactTestInstance,
  name = "Vel Murugan",
  phone = "9123456780"
) {
  const inputs = root.findAllByType(Input);
  act(() => inputs[0].props.onChangeText(name));
  act(() => inputs[1].props.onChangeText(phone));
}

function sendButton(root: ReactTestInstance) {
  return root
    .findAllByType(Button)
    .find(
      (b) =>
        b.props.children === "Send invite" || b.props.children === "Sending…"
    )!;
}

function texts(root: ReactTestInstance): unknown[] {
  return root.findAllByType(Text).map((node) => node.props.children);
}

function managerRow(root: ReactTestInstance) {
  return root
    .findAll(
      (node) =>
        typeof node.props.accessibilityLabel === "string" &&
        node.props.accessibilityLabel.startsWith("Reports to ") &&
        typeof node.props.onPress === "function"
    )
    .at(0)!;
}

function sheetProps(root: ReactTestInstance) {
  return root.findAllByType(Sheet as never)[0]!.props;
}

beforeEach(() => {
  jest.clearAllMocks();
  useSkillsMock.mockReturnValue({
    skills: [{ id: "s1", name: "AC repair" }],
    isLoading: false,
    error: null,
  });
  listMembers.mockResolvedValue([MEENA]);
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("manager refusal copy", () => {
  it.each([
    [
      { code: "HIERARCHY_CYCLE", message: "That would make a loop" },
      "That would make a loop. No invite was sent.",
    ],
    [
      { code: "MEMBER_IS_ADMIN", message: "Admins cannot report to someone" },
      "Admins cannot report to someone. No invite was sent.",
    ],
    [
      { code: "HIERARCHY_DEPTH", message: "Too many levels." },
      "Too many levels. No invite was sent.",
    ],
    [
      { code: "MANAGER_NOT_ACTIVE", message: "" },
      "The reporting manager could not be set. No invite was sent.",
    ],
    [
      { code: "MANAGER_NOT_ACTIVE", message: "   " },
      "The reporting manager could not be set. No invite was sent.",
    ],
    [
      { code: "RESOURCE_NOT_FOUND", message: "Not found" },
      "Not found. No invite was sent.",
    ],
  ])("maps %j", async (error, expected) => {
    const onSubmit = jest
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("x"), error as Partial<ApiError>)
      );
    const { root } = renderSheet({ onSubmit });
    fillValidForm(root);
    await act(async () => {
      sendButton(root).props.onPress();
      await Promise.resolve();
    });
    expect(texts(root)).toContain(expected);
  });
});

describe("directory load failures", () => {
  it("shows the fallback copy when listMembers rejects without a message, and Retry reloads", async () => {
    listMembers.mockRejectedValueOnce({});
    const { root } = renderSheet();

    await act(async () => {
      managerRow(root).props.onPress();
      await Promise.resolve();
    });
    expect(texts(root)).toContain("Couldn't load your team.");
    expect(listMembers).toHaveBeenCalledTimes(1);

    listMembers.mockResolvedValueOnce([MEENA]);
    const retry = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Retry")!;
    await act(async () => {
      retry.props.onPress();
      await Promise.resolve();
    });
    expect(listMembers).toHaveBeenCalledTimes(2);
    expect(texts(root)).toContain("Meena Iyer");
    expect(texts(root)).not.toContain("Couldn't load your team.");
  });

  it("shows the server's load message when present", async () => {
    listMembers.mockRejectedValueOnce({ message: "Members unavailable" });
    const { root } = renderSheet();
    await act(async () => {
      managerRow(root).props.onPress();
      await Promise.resolve();
    });
    expect(texts(root)).toContain("Members unavailable");
  });
});

describe("sheet dismissal and stage guards", () => {
  it("dismissing when idle resets the form, stage and manager selection and closes", async () => {
    const { root, onClose } = renderSheet();
    fillValidForm(root);
    // Pick a manager, then leave the sheet on the manager stage so reset's
    // stage and selection restore are observable.
    await act(async () => {
      managerRow(root).props.onPress();
    });
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(1);
    act(() => {
      root.findByType(ManagerPickerStage).props.onSelect(MEENA);
    });
    act(() => {
      root
        .findAllByType(Button)
        .find((b) => b.props.children === "Save")!
        .props.onPress();
    });
    expect(managerRow(root).props.accessibilityLabel).toBe(
      "Reports to Meena Iyer"
    );
    await act(async () => {
      managerRow(root).props.onPress();
    });
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(1);

    act(() => {
      sheetProps(root).onClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(0);
    expect(root.findAllByType(Input)[0].props.value).toBe("");
    expect(root.findAllByType(Input)[1].props.value).toBe("");
    expect(managerRow(root).props.accessibilityLabel).toBe(
      "Reports to the company owner"
    );
    expect(texts(root)).toContain("The company owner");
    expect(texts(root)).not.toContain("Meena Iyer");
  });

  it("falls back to the company owner in the manager label when the chosen manager's name is blank", async () => {
    const blankManager: CompanyMember = {
      ...MEENA,
      userId: "u-blank",
      name: "   ",
    };
    listMembers.mockResolvedValueOnce([blankManager]);
    const { root } = renderSheet();
    await act(async () => {
      managerRow(root).props.onPress();
    });
    act(() => {
      root.findByType(ManagerPickerStage).props.onSelect(blankManager);
    });
    act(() => {
      root
        .findAllByType(Button)
        .find((b) => b.props.children === "Save")!
        .props.onPress();
    });
    expect(managerRow(root).props.accessibilityLabel).toBe(
      "Reports to the company owner"
    );
    expect(texts(root)).toContain("The company owner");
  });

  it("dismissing while the invite is in flight is ignored and the form keeps its values", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        })
    );
    const { root, onClose } = renderSheet({ onSubmit });
    fillValidForm(root);

    act(() => {
      sendButton(root).props.onPress();
    });
    expect(texts(root)).toContain("Sending…");

    act(() => {
      sheetProps(root).onClose();
    });
    expect(onClose).not.toHaveBeenCalled();
    expect(root.findAllByType(Input)[0].props.value).toBe("Vel Murugan");

    await act(async () => {
      resolveSubmit();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("opening Reports to is ignored while the invite is in flight", async () => {
    const onSubmit = jest.fn(() => new Promise<void>(() => {}));
    const { root } = renderSheet({ onSubmit });
    fillValidForm(root);
    act(() => {
      sendButton(root).props.onPress();
    });
    await act(async () => {
      managerRow(root).props.onPress();
    });
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(0);
    expect(listMembers).not.toHaveBeenCalled();
  });

  it("the picker footer's Cancel returns to the employee form without resetting it", async () => {
    const { root } = renderSheet();
    fillValidForm(root, "Vel Murugan", "9123456780");
    await act(async () => {
      managerRow(root).props.onPress();
    });
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(1);

    const cancel = root
      .findAllByType(Button)
      .find((b) => b.props.children === "Cancel")!;
    act(() => {
      cancel.props.onPress();
    });
    expect(root.findAllByType(ManagerPickerStage)).toHaveLength(0);
    expect(root.findAllByType(Input)[0].props.value).toBe("Vel Murugan");
    expect(root.findAllByType(Input)[1].props.value).toBe("9123456780");
  });
});
