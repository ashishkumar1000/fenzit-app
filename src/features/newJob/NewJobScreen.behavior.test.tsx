/**
 * NewJobScreen — wiring not exercised by the feature's main suite:
 *
 *  - header back pops, Date & time edits update the draft and re-evaluate
 *    the past-slot warning, notes ride the create body only when nonblank;
 *  - re-selecting the current skill leaves the chosen customer/employee
 *    intact; a technician with no skillIds never crashes filtering;
 *  - Browse-all employees with no pick passes `selectedTechnicianId:
 *    undefined`; the inline Add-employee sheet closes, refreshes the profile
 *    and (when the refreshed roster carries the newcomer with the skill)
 *    auto-selects them, otherwise leaves the selection alone;
 *  - while create is in flight the button shows Creating….
 */
const mockAddTechnician = jest.fn();

jest.mock("../auth", () => ({
  useSessionRole: () => "company_admin",
}));
jest.mock("../auth/roles", () => ({
  isAdminRole: () => true,
}));
jest.mock("../../services", () => ({
  jobService: { create: jest.fn() },
}));
jest.mock("../../services/telemetry", () => ({
  logEvent: jest.fn(),
}));
jest.mock("../jobs", () => ({ upsertJob: jest.fn() }));

const mockProfileState = {
  profile: { technicians: [] as Array<Record<string, unknown>> },
  isLoading: false,
  error: null as string | null,
  refresh: jest.fn(),
};
const mockLoadMyProfile = jest.fn().mockResolvedValue(undefined);
let mockSnapshot: { technicians?: Array<Record<string, unknown>> } | null =
  null;
jest.mock("../profile", () => ({
  useMyProfile: () => mockProfileState,
  loadMyProfile: (...args: unknown[]) => mockLoadMyProfile(...args),
  getMyProfileSnapshot: () => mockSnapshot,
}));

const mockCustomersState = {
  customers: [] as Array<Record<string, unknown>>,
  isLoading: false,
  error: null as string | null,
  hasLoaded: true,
  refresh: jest.fn(),
};
jest.mock("../customers", () => ({
  useCustomers: () => mockCustomersState,
}));

const mockSkillsState = {
  skills: [] as Array<{ id: string; name: string }>,
  isLoading: false,
  error: null as string | null,
  refresh: jest.fn(),
};
jest.mock("../skills", () => ({
  useSkills: () => mockSkillsState,
  loadSkills: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("../technicians", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    AddTechnicianSheet: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, {
        testID: "add-technician-sheet",
        ...props,
      }),
    InviteSmsNotice: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "invite-sms-notice", ...props }),
    membershipUserIdOf: (id: string) => id.replace(/^invite_/, ""),
    useTechnicians: () => ({
      add: (...args: unknown[]) => mockAddTechnician(...args),
    }),
  };
});

jest.mock("./components/SkillPicker", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    SkillPicker: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "skill-picker", ...props }),
  };
});
jest.mock("./components/CustomerPicker", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    CustomerPicker: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "customer-picker", ...props }),
  };
});
jest.mock("./components/TechnicianPicker", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    TechnicianPicker: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "technician-picker", ...props }),
  };
});
jest.mock("./components/DateTimeFields", () => {
  const ReactLib = require("react");
  const { View } = require("react-native");
  return {
    DateTimeFields: (props: Record<string, unknown>) =>
      ReactLib.createElement(View, { testID: "date-time-fields", ...props }),
  };
});

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { Button } from "../../components/ui";
import NewJobScreen from "./NewJobScreen";
import { jobService } from "../../services";
import type { ApiJob } from "../../services";

const createJob = jobService.create as jest.Mock;
const mounted: ReactTestRenderer[] = [];

function tech(
  id: string,
  name: string,
  skillIds?: string[]
): Record<string, unknown> {
  return {
    id,
    name,
    countryCode: "+91",
    phoneNumber: `90000000${id.length}`,
    skillIds,
  };
}

async function render(params: Record<string, unknown> = {}) {
  const navigation = {
    navigate: jest.fn(),
    goBack: jest.fn(),
    setParams: jest.fn(),
  };
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <NewJobScreen
        navigation={navigation as never}
        route={{ params } as never}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, navigation };
}

function picker(root: ReactTestInstance, name: string) {
  return root.findByProps({ testID: name });
}

function allTexts(root: ReactTestInstance): string[] {
  return root
    .findAll((node) => typeof node.props.children === "string")
    .map((node) => node.props.children as string);
}

function notesInput(root: ReactTestInstance) {
  return root.findAll(
    (node) =>
      node.props.accessibilityLabel === "Notes for employee" &&
      typeof node.props.onChangeText === "function"
  )[0]!;
}

function createButton(root: ReactTestInstance) {
  return root
    .findAllByType(Button)
    .find(
      (b) =>
        b.props.children === "Create job" || b.props.children === "Creating…"
    )!;
}

function selectAll(root: ReactTestInstance) {
  act(() => {
    picker(root, "skill-picker").props.onChange("skill-1");
  });
  act(() => {
    picker(root, "customer-picker").props.onChange("cust-1");
  });
  act(() => {
    picker(root, "technician-picker").props.onChange("tech-1");
  });
  act(() => {
    picker(root, "date-time-fields").props.onChange(
      new Date("2030-01-01T10:00:00.000Z")
    );
  });
}

function addNewEmployeeLink(root: ReactTestInstance) {
  const textNode = root.findAll(
    (node) => node.props.children === "Add new employee"
  )[0]!;
  let node: ReactTestInstance | null = textNode;
  while (node && typeof node.props.onPress !== "function") node = node.parent;
  return node!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockProfileState.profile = {
    technicians: [tech("tech-1", "Anil", ["skill-1"])],
  };
  mockProfileState.isLoading = false;
  mockProfileState.error = null;
  mockCustomersState.customers = [
    {
      id: "cust-1",
      name: "Ravi Kumar",
      countryCode: "+91",
      phoneNumber: "9000000002",
      address: "12 MG Road",
      city: "Pune",
      jobCount: 0,
      lastJobDate: null,
    },
  ];
  mockCustomersState.isLoading = false;
  mockCustomersState.error = null;
  mockCustomersState.hasLoaded = true;
  mockSkillsState.skills = [{ id: "skill-1", name: "Plumbing" }];
  mockSkillsState.isLoading = false;
  mockSkillsState.error = null;
  mockLoadMyProfile.mockResolvedValue(undefined);
  mockSnapshot = null;
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("header, date and notes wiring", () => {
  it("header back pops the screen", async () => {
    const { root, navigation } = await render();
    const back = root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Go back" &&
        typeof node.props.onPress === "function"
    )[0]!;
    act(() => {
      back.props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("a past slot edit updates the draft, shows the warning and disables submit", async () => {
    const { root } = await render();
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    act(() => {
      picker(root, "customer-picker").props.onChange("cust-1");
    });
    act(() => {
      picker(root, "technician-picker").props.onChange("tech-1");
    });
    expect(picker(root, "date-time-fields").props.value).toBeInstanceOf(Date);

    act(() => {
      picker(root, "date-time-fields").props.onChange(
        new Date("2020-01-01T10:00:00.000Z")
      );
    });
    expect(picker(root, "date-time-fields").props.value.toISOString()).toBe(
      "2020-01-01T10:00:00.000Z"
    );
    expect(allTexts(root)).toContain("Pick a time in the future.");
    expect(allTexts(root)).toContain("Pick a time that is still to come");
    expect(createButton(root).props.disabled).toBe(true);
  });

  it("omits blank notes from the create body and trims non-blank notes", async () => {
    const created = { id: "job-1" } as ApiJob;
    createJob.mockResolvedValue(created);
    const { root, navigation } = await render();
    selectAll(root);
    act(() => {
      notesInput(root).props.onChangeText("   ");
    });
    await act(async () => {
      createButton(root).props.onPress();
      await Promise.resolve();
    });
    expect(createJob.mock.calls[0][0]).not.toHaveProperty("description");
    expect(createJob.mock.calls[0][0]).not.toHaveProperty("notesForTechnician");
    expect(createJob.mock.calls[0][0]).toMatchObject({
      customerId: "cust-1",
      technicianId: "tech-1",
      skillId: "skill-1",
      serviceLocation: "12 MG Road, Pune",
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);

    // Non-blank notes travel trimmed on both fields.
    createJob.mockResolvedValueOnce(created);
    const second = await render();
    selectAll(second.root);
    act(() => {
      notesInput(second.root).props.onChangeText("  Ring twice  ");
    });
    await act(async () => {
      createButton(second.root).props.onPress();
      await Promise.resolve();
    });
    expect(createJob.mock.calls[1][0]).toMatchObject({
      description: "Ring twice",
      notesForTechnician: "Ring twice",
    });
  });

  it("shows Creating… while the create is in flight", async () => {
    let resolveCreate!: (value: ApiJob) => void;
    createJob.mockReturnValueOnce(
      new Promise<ApiJob>((resolve) => {
        resolveCreate = resolve;
      })
    );
    const { root, navigation } = await render();
    selectAll(root);
    act(() => {
      createButton(root).props.onPress();
    });
    expect(allTexts(root)).toContain("Creating…");
    expect(createButton(root).props.disabled).toBe(true);

    await act(async () => {
      resolveCreate({ id: "job-1" } as ApiJob);
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});

describe("skill and roster edge cases", () => {
  it("re-selecting the current skill keeps the chosen customer and employee", async () => {
    const { root } = await render();
    selectAll(root);
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    expect(picker(root, "skill-picker").props.value).toBe("skill-1");
    expect(picker(root, "customer-picker").props.value).toBe("cust-1");
    expect(picker(root, "technician-picker").props.value).toBe("tech-1");
  });

  it("handles a technician with missing skillIds and degrades to the full roster with a notice", async () => {
    mockProfileState.profile = {
      technicians: [tech("tech-1", "Anil", undefined)],
    };
    const { root } = await render();
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    expect(picker(root, "technician-picker").props.options).toHaveLength(1);
    expect(allTexts(root)).toContain(
      "No employee is tagged with this skill — showing everyone. Pick whoever will do the job."
    );
  });

  it("Browse all employees without a pick omits selectedTechnicianId", async () => {
    const { root, navigation } = await render();
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    act(() => {
      picker(root, "technician-picker").props.onBrowseAll();
    });
    expect(navigation.navigate).toHaveBeenCalledWith("SelectTechnicians", {
      selectedTechnicianId: undefined,
      skillId: "skill-1",
    });
  });
});

describe("inline Add employee sheet", () => {
  it("opens and closes through the sheet onClose prop", async () => {
    const { root } = await render();
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    const sheet = () => root.findByProps({ testID: "add-technician-sheet" });
    expect(sheet().props.visible).toBe(false);
    act(() => {
      addNewEmployeeLink(root).props.onPress();
    });
    expect(sheet().props.visible).toBe(true);
    act(() => {
      sheet().props.onClose();
    });
    expect(sheet().props.visible).toBe(false);
  });

  it("invites, refreshes the roster, shows the SMS notice and auto-selects a matching newcomer", async () => {
    mockAddTechnician.mockResolvedValueOnce({
      id: "invite_9",
      name: "Vel Murugan",
      phone: "9000000099",
      status: "offline",
      invitedAt: "2026-09-20T10:00:00Z",
      skillIds: ["skill-1"],
      smsStatus: null,
    });
    mockSnapshot = {
      technicians: [
        {
          id: "user-99",
          name: "Vel Murugan",
          phoneNumber: "9000000099",
          skillIds: ["skill-1"],
        },
      ],
    };
    const { root } = await render();
    act(() => {
      picker(root, "skill-picker").props.onChange("skill-1");
    });
    const sheet = root.findByProps({ testID: "add-technician-sheet" });
    await act(async () => {
      await sheet.props.onSubmit({
        name: " Vel Murugan ",
        phone: " 9000000099 ",
        skillIds: ["skill-1"],
      });
    });
    expect(mockAddTechnician).toHaveBeenCalledWith({
      name: " Vel Murugan ",
      phone: " 9000000099 ",
      skillIds: ["skill-1"],
    });
    expect(mockLoadMyProfile).toHaveBeenCalledWith({ force: true });
    expect(
      root.findByProps({ testID: "invite-sms-notice" }).props
    ).toMatchObject({
      membershipUserId: "9",
      isInvited: true,
      canResend: true,
    });
    expect(picker(root, "technician-picker").props.value).toBe("user-99");
  });

  it.each<[string, string[] | undefined]>([
    ["missing", undefined],
    ["mismatched", ["skill-2"]],
  ])(
    "does not select a newcomer whose skillIds are %s",
    async (_case, skillIds) => {
      mockAddTechnician.mockResolvedValueOnce({
        id: "invite_9",
        name: "Vel Murugan",
        phone: "9000000099",
        status: "offline",
        invitedAt: "2026-09-20T10:00:00Z",
        skillIds: ["skill-1"],
      });
      mockSnapshot = {
        technicians: [
          {
            id: "user-99",
            name: "Vel Murugan",
            phoneNumber: "9000000099",
            ...(skillIds ? { skillIds } : {}),
          },
        ],
      };
      const { root } = await render();
      act(() => {
        picker(root, "skill-picker").props.onChange("skill-1");
      });
      await act(async () => {
        await root
          .findByProps({ testID: "add-technician-sheet" })
          .props.onSubmit({
            name: "Vel",
            phone: "9000000099",
            skillIds: ["skill-1"],
          });
      });
      expect(picker(root, "technician-picker").props.value).toBeNull();
    }
  );
});
