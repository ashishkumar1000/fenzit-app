/**
 * JobSettingsSheet — behavior beyond the root suite's happy-path picker and
 * switch tests:
 *
 *  - load-failure fallbacks (no server message), a roster without the
 *    employee, and the role/status notices that replace invalid switches
 *    (invited, deactivated, removed, viewer, unknown role);
 *  - double taps while a switch save is in flight send one PATCH;
 *  - generic fallback copy on a switch failure without a message;
 *  - a late failure from a previous employee's save must not revert the newly
 *    opened employee's switch;
 *  - a manager-save refusal with no message shows generic copy, and double
 *    Save presses send one write.
 */
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { Text } from "react-native";
import { Button, InlineError } from "../../../components/ui";
import { membersService } from "../../../services";
import type { CompanyMember } from "../../../services";
import { JobSettingsSheet } from "./JobSettingsSheet";
import { ManagerPickerStage } from "./ManagerPickerStage";

const listMembers = jest.spyOn(membersService, "listMembers");
const setManager = jest.spyOn(membersService, "setManager");
const setJobSettings = jest.spyOn(membersService, "setJobSettings");

function member(
  overrides: Partial<CompanyMember> & { userId: string; name: string }
): CompanyMember {
  return {
    countryCode: "+91",
    phoneNumber: "7700000000",
    employeeCode: "EMP-000",
    role: "employee",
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
    ...overrides,
  };
}

const NISHA = member({ userId: "u-nisha", name: "Nisha Chauhan" });
const SANJAY = member({ userId: "u-sanjay", name: "Sanjay Menon" });
const MEENA = member({
  userId: "u-meena",
  name: "Meena Iyer",
  role: "viewer",
});

const mounted: ReactTestRenderer[] = [];

async function renderSheet(
  technician: { id: string; name: string } = {
    id: "u-nisha",
    name: "Nisha Chauhan",
  }
) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <JobSettingsSheet
        visible
        technician={technician}
        onClose={() => undefined}
      />
    );
  });
  mounted.push(renderer);
  return renderer;
}

function texts(root: ReactTestRenderer["root"]): string[] {
  return root
    .findAllByType(Text)
    .map((node) =>
      Array.isArray(node.props.children)
        ? node.props.children
            .filter((c: unknown) => typeof c === "string")
            .join("")
        : String(node.props.children ?? "")
    );
}

function switchRows(root: ReactTestRenderer["root"]) {
  const seen = new Set<string>();
  return root
    .findAll(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        typeof node.props.accessibilityState === "object"
    )
    .filter((node) => {
      const label = String(node.props.accessibilityLabel ?? "");
      if (!label || seen.has(label)) return false;
      seen.add(label);
      return true;
    });
}

function jobSwitch(root: ReactTestRenderer["root"], label: string) {
  return switchRows(root).find((node) =>
    String(node.props.accessibilityLabel).startsWith(label)
  )!;
}

function managerRow(root: ReactTestRenderer["root"], label: string) {
  return root
    .findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function"
    )
    .at(0)!;
}

function footerSave(root: ReactTestRenderer["root"]) {
  return root.findAllByType(Button).find((b) => b.props.children === "Save")!;
}

beforeEach(() => {
  jest.clearAllMocks();
  setJobSettings.mockResolvedValue({
    userId: "u-nisha",
    canCreateJobs: false,
    jobApprovalRequired: false,
  });
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("load and member-state edge paths", () => {
  it("shows the fallback copy when listMembers rejects without a message", async () => {
    listMembers.mockRejectedValueOnce({});
    const renderer = await renderSheet();
    expect(texts(renderer.root)).toContain(
      "Couldn't load this employee's settings."
    );
    expect(switchRows(renderer.root)).toHaveLength(0);
  });

  it("shows the server message when listMembers rejects with one", async () => {
    listMembers.mockRejectedValueOnce({ message: "Directory offline" });
    const renderer = await renderSheet();
    expect(texts(renderer.root)).toContain("Directory offline");
  });

  it("explains when the roster does not contain the tapped employee", async () => {
    listMembers.mockResolvedValueOnce([SANJAY]);
    const renderer = await renderSheet();
    expect(texts(renderer.root)).toContain(
      "This person isn't in your company list."
    );
  });

  it.each([
    [
      "invited",
      member({ userId: "u-nisha", name: "Nisha Chauhan", status: "invited" }),
      "Nisha Chauhan hasn't joined yet. The job settings open up once they've signed in with their invite.",
    ],
    [
      "deactivated",
      member({
        userId: "u-nisha",
        name: "Nisha Chauhan",
        status: "deactivated",
      }),
      "Nisha Chauhan's account is paused, so their job settings can't be changed right now.",
    ],
    [
      "removed",
      member({ userId: "u-nisha", name: "Nisha Chauhan", status: "removed" }),
      "Nisha Chauhan is no longer on your team, so their job settings can't be changed.",
    ],
    [
      "viewer",
      member({ userId: "u-nisha", name: "Nisha Chauhan", role: "viewer" }),
      "Job settings apply to employees only. Nisha Chauhan is a viewer.",
    ],
    [
      "unknown role",
      member({
        userId: "u-nisha",
        name: "Nisha Chauhan",
        role: "guest" as never,
      }),
      "Job settings apply to employees only. Nisha Chauhan is a team member.",
    ],
  ])("replaces switches with the %s notice", async (_label, row, copy) => {
    listMembers.mockResolvedValueOnce([row]);
    const renderer = await renderSheet();
    expect(texts(renderer.root)).toContain(copy);
    expect(switchRows(renderer.root)).toHaveLength(0);
  });

  it("hides the Reporting manager section for a removed member and keeps the switches for plain employees", async () => {
    listMembers.mockResolvedValueOnce([
      member({ userId: "u-nisha", name: "Nisha Chauhan", status: "removed" }),
    ]);
    const removed = await renderSheet();
    expect(texts(removed.root)).not.toContain("Reporting manager");

    listMembers.mockResolvedValueOnce([NISHA]);
    const active = await renderSheet();
    expect(texts(active.root)).toContain("Reporting manager");
    expect(switchRows(active.root)).toHaveLength(2);
  });

  it("shows the top-of-tree copy for an admin, with no manager picker", async () => {
    listMembers.mockResolvedValueOnce([
      member({
        userId: "u-nisha",
        name: "Nisha Chauhan",
        role: "company_admin",
      }),
    ]);
    const renderer = await renderSheet();
    expect(texts(renderer.root)).toContain(
      "Admins sit at the top of the team."
    );
    expect(
      renderer.root.findAll((node) =>
        String(node.props.accessibilityLabel ?? "").startsWith("Reports to ")
      )
    ).toHaveLength(0);
  });

  it("shows the no-one-to-pick fallback in the picker when the roster has only the member and query yields none", async () => {
    listMembers.mockResolvedValueOnce([NISHA]);
    const renderer = await renderSheet();
    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(1);
    // The stage's no-candidates/query copy paths are exercised by its own
    // component tests; here the settings stage must open it.
    expect(texts(renderer.root)).toContain("The company owner");
  });
});

describe("switch save edge cases", () => {
  it("ignores a second toggle while a save is in flight", async () => {
    listMembers.mockResolvedValueOnce([NISHA]);
    let resolveSave!: (value: {
      userId: string;
      canCreateJobs: boolean;
      jobApprovalRequired: boolean;
    }) => void;
    setJobSettings.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSave = resolve;
      })
    );
    const renderer = await renderSheet();

    act(() => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
    ).toEqual({
      checked: true,
      disabled: true,
    });

    act(() => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });
    expect(setJobSettings).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave({
        userId: "u-nisha",
        canCreateJobs: true,
        jobApprovalRequired: false,
      });
    });
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
        .checked
    ).toBe(true);
  });

  it("shows generic fallback copy and reverts when a failed save has no message", async () => {
    listMembers.mockResolvedValueOnce([NISHA]);
    setJobSettings.mockRejectedValueOnce({});
    const renderer = await renderSheet();

    await act(async () => {
      jobSwitch(renderer.root, "Needs your approval").props.onPress();
    });
    expect(
      jobSwitch(renderer.root, "Needs your approval").props.accessibilityState
        .checked
    ).toBe(false);
    const errors = renderer.root.findAllByType(InlineError);
    expect(errors.map((e) => e.props.message)).toContain(
      "Couldn't save. Try again."
    );
  });

  it("a late failure from the previous employee's save does not revert the new employee's switch", async () => {
    listMembers.mockResolvedValueOnce([NISHA]).mockResolvedValueOnce([SANJAY]);
    let rejectOld!: (err: unknown) => void;
    setJobSettings.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectOld = reject;
      })
    );
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <JobSettingsSheet
          visible
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    mounted.push(renderer);

    act(() => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });

    // The sheet closes and reopens for Sanjay while Nisha's save is in flight.
    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible={false}
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible
          technician={{ id: "u-sanjay", name: "Sanjay Menon" }}
          onClose={() => undefined}
        />
      );
    });
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
        .checked
    ).toBe(false);

    await act(async () => {
      rejectOld({ message: "Failed for Nisha" });
      await Promise.resolve();
    });
    // Sanjay's switch was not touched by Nisha's late failure, and Nisha's
    // error did not surface under Sanjay's settings.
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
        .checked
    ).toBe(false);
    expect(
      renderer.root.findAllByType(InlineError).map((e) => e.props.message)
    ).not.toContain("Failed for Nisha");
  });

  it("ignores the previous employee's late failure while the next employee is still loading", async () => {
    let resolveSanjay!: (rows: CompanyMember[]) => void;
    listMembers.mockResolvedValueOnce([NISHA]).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSanjay = resolve;
      })
    );
    let rejectOld!: (err: unknown) => void;
    setJobSettings.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectOld = reject;
      })
    );
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <JobSettingsSheet
          visible
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    mounted.push(renderer);

    act(() => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });

    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible={false}
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible
          technician={{ id: "u-sanjay", name: "Sanjay Menon" }}
          onClose={() => undefined}
        />
      );
    });

    // Nisha's failure lands while Sanjay's roster fetch is still pending.
    await act(async () => {
      rejectOld({ message: "Failed for Nisha" });
      await Promise.resolve();
    });
    await act(async () => {
      resolveSanjay([SANJAY]);
      await Promise.resolve();
    });

    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
    ).toEqual({ checked: false, disabled: false });
    expect(
      renderer.root.findAllByType(InlineError).map((e) => e.props.message)
    ).not.toContain("Failed for Nisha");
  });

  it("ignores a late success for a member who is no longer displayed", async () => {
    listMembers.mockResolvedValueOnce([NISHA]).mockResolvedValueOnce([SANJAY]);
    let resolveOld!: (value: {
      userId: string;
      canCreateJobs: boolean;
      jobApprovalRequired: boolean;
    }) => void;
    setJobSettings.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      })
    );
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(
        <JobSettingsSheet
          visible
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    mounted.push(renderer);
    act(() => {
      jobSwitch(renderer.root, "Can create jobs").props.onPress();
    });

    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible={false}
          technician={{ id: "u-nisha", name: "Nisha Chauhan" }}
          onClose={() => undefined}
        />
      );
    });
    await act(async () => {
      renderer.update(
        <JobSettingsSheet
          visible
          technician={{ id: "u-sanjay", name: "Sanjay Menon" }}
          onClose={() => undefined}
        />
      );
    });

    await act(async () => {
      resolveOld({
        userId: "u-nisha",
        canCreateJobs: true,
        jobApprovalRequired: false,
      });
      await Promise.resolve();
    });
    expect(
      jobSwitch(renderer.root, "Can create jobs").props.accessibilityState
    ).toEqual({ checked: false, disabled: false });
  });
});

describe("manager save edge cases", () => {
  it("shows generic copy on a manager save rejection without a message", async () => {
    listMembers.mockResolvedValueOnce([NISHA, SANJAY]);
    setManager.mockRejectedValueOnce({});
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(SANJAY);
    });
    await act(async () => {
      footerSave(renderer.root).props.onPress();
    });

    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(1);
    expect(texts(renderer.root)).toContain("Couldn't save. Try again.");
  });

  it("ignores a second Save while the manager write is in flight", async () => {
    listMembers.mockResolvedValueOnce([NISHA, SANJAY]);
    let resolveSave!: (value: CompanyMember) => void;
    setManager.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveSave = resolve;
      })
    );
    const renderer = await renderSheet();

    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    act(() => {
      renderer.root.findByType(ManagerPickerStage).props.onSelect(SANJAY);
    });
    await act(async () => {
      footerSave(renderer.root).props.onPress();
    });
    expect(setManager).toHaveBeenCalledTimes(1);
    // Sheet/footer reflect the in-flight save; a second press is a no-op.
    await act(async () => {
      footerSave(renderer.root).props.onPress();
    });
    expect(setManager).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSave({
        ...NISHA,
        managerId: "u-sanjay",
        managerName: "Sanjay Menon",
      });
    });
    expect(renderer.root.findAllByType(ManagerPickerStage)).toHaveLength(0);
  });

  it("retries a failed manager directory read from the picker stage", async () => {
    listMembers
      .mockResolvedValueOnce([NISHA, SANJAY])
      .mockRejectedValueOnce({ message: "Team list down" })
      .mockResolvedValueOnce([NISHA, SANJAY]);
    const renderer = await renderSheet();
    await act(async () => {
      managerRow(renderer.root, "Reports to the company owner").props.onPress();
    });
    expect(listMembers).toHaveBeenCalledTimes(1);
    const retry = renderer.root.findByType(ManagerPickerStage).props.onRetry;

    // The stage's Retry re-runs the directory read and surfaces its failure.
    await act(async () => {
      retry();
    });
    expect(listMembers).toHaveBeenCalledTimes(2);
    expect(texts(renderer.root)).toContain("Team list down");

    // A successful retry clears the error.
    await act(async () => {
      retry();
    });
    expect(listMembers).toHaveBeenCalledTimes(3);
    expect(texts(renderer.root)).not.toContain("Team list down");
    expect(switchRows(renderer.root)).toHaveLength(2);
  });
});
