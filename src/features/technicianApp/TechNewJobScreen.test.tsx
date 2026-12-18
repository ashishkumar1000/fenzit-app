/**
 * TechNewJobScreen — behaviour coverage beyond the root suite's happy paths:
 * blocked/loading profile views, skill/customer section postures, draft
 * customer card open/remove, DateTimeFields/notes edits, the "address
 * missing" gate, missing self-id, notes trimming, stale submit-error
 * suppression when the user edits mid-flight, the approval-off success copy,
 * and the unmount cleanup of the success auto-close timer.
 */
import React from "react";
import ReactTestRenderer from "react-test-renderer";
import { ActivityIndicator, Text, TextInput } from "react-native";

const mockNavigate = jest.fn();
const mockSetParams = jest.fn();
const mockGoBack = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useFocusEffect: () => {},
}));

jest.mock("../../services", () => ({
  jobService: { create: jest.fn() },
}));
jest.mock("../../services/telemetry", () => ({ logEvent: jest.fn() }));
jest.mock("../../utils/idempotency", () => ({
  generateIdempotencyKey: jest.fn(),
}));
jest.mock("../profile", () => ({
  loadMyProfile: jest.fn(),
  useMyProfile: jest.fn(),
}));
jest.mock("../skills", () => ({
  loadSkills: jest.fn(),
  useSkills: jest.fn(),
}));
jest.mock("../customers", () => ({
  loadCustomers: jest.fn(),
  useCustomers: jest.fn(),
}));
jest.mock("../jobs/useJobs", () => ({ upsertJob: jest.fn() }));
jest.mock("./useTechnicianJobs", () => ({ loadToday: jest.fn() }));
jest.mock("../newJob/components/DateTimeFields", () => ({
  DateTimeFields: jest.fn(() => null),
}));
jest.mock("../newJob/components/SkillPicker", () => ({
  SkillPicker: jest.fn(() => null),
}));
jest.mock("../newJob/components/CustomerPicker", () => ({
  CustomerPicker: jest.fn(() => null),
}));

import TechNewJobScreen from "./TechNewJobScreen";
import { jobService } from "../../services";
import { generateIdempotencyKey } from "../../utils/idempotency";
import { useMyProfile } from "../profile";
import { loadSkills, useSkills } from "../skills";
import { useCustomers } from "../customers";
import { Button } from "../../components/ui";
import type {
  ApiCustomer,
  ApiJob,
  MyProfile,
  NewCustomerPayload,
  Skill,
} from "../../services";

const create = jobService.create as jest.Mock;
const useMyProfileMock = useMyProfile as jest.Mock;
const useSkillsMock = useSkills as jest.Mock;
const useCustomersMock = useCustomers as jest.Mock;
const loadSkillsMock = loadSkills as jest.Mock;
const idempotencyKey = generateIdempotencyKey as jest.Mock;

jest.useFakeTimers({ now: Date.parse("2026-11-13T12:00:00.000Z") });

const PROFILE = {
  id: "emp-1",
  name: "Amit Sharma",
  countryCode: "+91",
  phoneNumber: "9123456789",
  status: "active",
  role: "employee",
  canCreateJobs: true,
  jobApprovalRequired: false,
  tenant: {
    id: "t-1",
    companyName: "Fenzit Services",
    gstin: null,
    address: null,
    stateCode: "TN",
    upiVpa: null,
  },
  technicians: [],
  technicianCount: 1,
  customers: { data: [], nextCursor: null, hasMore: false },
  jobs: { data: [], nextCursor: null, hasMore: false },
  jobCounts: { today: 0, upcoming: 0, overdue: 0, completed: 0, cancelled: 0 },
} as unknown as MyProfile;

const SKILL = {
  id: "sk-1",
  name: "Plumbing",
  description: "Plumbing work",
  icon: "wrench",
} as unknown as Skill;

const CUSTOMER: ApiCustomer = {
  id: "c-1",
  name: "Ravi Kumar",
  countryCode: "+91",
  phoneNumber: "9000000002",
  address: "12 Anna Nagar",
  city: "Chennai",
  jobCount: 0,
  lastJobDate: null,
};

const makeJob = (overrides: Partial<ApiJob> = {}): ApiJob => ({
  id: "j-new",
  jobNumber: "JB-2026-0101",
  tenantId: "t-1",
  customerId: "c-1",
  technicianId: "emp-1",
  serviceLocation: "12 Anna Nagar, Chennai",
  skill: { id: "sk-1", name: "Plumbing" },
  scheduledStart: "2026-11-14T10:00:00.000Z",
  scheduledEnd: null,
  status: "pending_approval",
  currentStep: null,
  priority: "normal",
  requireCompletionPhoto: false,
  requireCompletionSignature: false,
  description: null,
  notesForTechnician: null,
  createdAt: "2026-11-13T12:00:00.000Z",
  completedAt: null,
  updatedAt: "2026-11-13T12:00:00.000Z",
  ...overrides,
});

type RouteParams = {
  selectedSkillId?: string | null;
  selectedCustomerId?: string | null;
  newCustomerDraft?: unknown;
};

let routeParams: RouteParams = {};
let mockProfile: MyProfile | null = PROFILE;
let mockProfileLoading = false;
let mockProfileError: string | null = null;
const mockRefreshProfile = jest.fn();
let mockSkills: Skill[] = [SKILL];
let mockSkillsLoading = false;
let mockSkillsError: string | null = null;
const mockRefreshSkills = jest.fn();
let mockCustomers: ApiCustomer[] = [CUSTOMER];
let mockCustomersLoading = false;
let mockCustomersError: string | null = null;
let mockCustomersLoaded = true;
const mockRefreshCustomers = jest.fn();

function seedStores() {
  useMyProfileMock.mockReturnValue({
    profile: mockProfile,
    isLoading: mockProfileLoading,
    error: mockProfileError,
    refresh: mockRefreshProfile,
  });
  useSkillsMock.mockReturnValue({
    skills: mockSkills,
    isLoading: mockSkillsLoading,
    error: mockSkillsError,
    refresh: mockRefreshSkills,
  });
  useCustomersMock.mockReturnValue({
    customers: mockCustomers,
    isLoading: mockCustomersLoading,
    error: mockCustomersError,
    hasLoaded: mockCustomersLoaded,
    refresh: mockRefreshCustomers,
  });
}

const rendered: ReactTestRenderer.ReactTestRenderer[] = [];

async function mount(
  params: RouteParams = {}
): Promise<ReactTestRenderer.ReactTestRenderer> {
  routeParams = params;
  seedStores();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await ReactTestRenderer.act(async () => {
    renderer = ReactTestRenderer.create(
      React.createElement(TechNewJobScreen, {
        navigation: {
          navigate: mockNavigate,
          goBack: mockGoBack,
          setParams: mockSetParams,
        },
        route: { key: "TechNewJob", name: "TechNewJob", params: routeParams },
      } as never)
    );
  });
  rendered.push(renderer);
  return renderer;
}

function allText(renderer: ReactTestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((t) => {
      const c = t.props.children;
      if (typeof c === "string" || typeof c === "number") return String(c);
      if (Array.isArray(c)) {
        return c
          .filter(
            (x: unknown) => typeof x === "string" || typeof x === "number"
          )
          .join("");
      }
      return "";
    })
    .join(" ");
}

function pickerOf(
  renderer: ReactTestRenderer.ReactTestRenderer,
  title: string
): ReactTestRenderer.ReactTestInstance {
  const match = renderer.root
    .findAll((n) => n.props?.title === title)
    .find((n) => typeof n.props.onChange === "function");
  if (!match) throw new Error(`picker not found: ${title}`);
  return match;
}

async function pickSkill(renderer: ReactTestRenderer.ReactTestRenderer) {
  await ReactTestRenderer.act(async () => {
    (
      pickerOf(renderer, "Skill").props as { onChange: (v: string) => void }
    ).onChange("sk-1");
  });
}

async function pickCustomer(
  renderer: ReactTestRenderer.ReactTestRenderer,
  id = "c-1"
) {
  await ReactTestRenderer.act(async () => {
    (
      pickerOf(renderer, "Customer").props as { onChange: (v: string) => void }
    ).onChange(id);
  });
}

function submitPressable(
  renderer: ReactTestRenderer.ReactTestRenderer
): ReactTestRenderer.ReactTestInstance {
  const found = renderer.root
    .findAll((t) => t.props.children === "Create job")
    .map((t) => {
      let p = t.parent as ReactTestRenderer.ReactTestInstance | null;
      while (p && p.props?.onPress === undefined) p = p.parent;
      return p;
    })
    .filter(Boolean)[0] as ReactTestRenderer.ReactTestInstance | undefined;
  if (!found) throw new Error("Create job button not rendered");
  return found;
}

async function pressSubmit(renderer: ReactTestRenderer.ReactTestRenderer) {
  const submit = submitPressable(renderer);
  await ReactTestRenderer.act(async () => {
    submit.props.onPress?.();
  });
}

function textInput(
  renderer: ReactTestRenderer.ReactTestRenderer
): ReactTestRenderer.ReactTestInstance {
  return renderer.root
    .findAllByType(TextInput)
    .find((n) => typeof n.props.onChangeText === "function")!;
}

beforeEach(() => {
  jest.clearAllMocks();
  mockNavigate.mockClear();
  mockGoBack.mockClear();
  mockSetParams.mockClear();
  mockRefreshProfile.mockClear();
  mockRefreshSkills.mockClear();
  mockRefreshCustomers.mockClear();
  loadSkillsMock.mockClear();
  routeParams = {};
  mockProfile = PROFILE;
  mockProfileLoading = false;
  mockProfileError = null;
  mockSkills = [SKILL];
  mockSkillsLoading = false;
  mockSkillsError = null;
  mockCustomers = [CUSTOMER];
  mockCustomersLoading = false;
  mockCustomersError = null;
  mockCustomersLoaded = true;
  idempotencyKey.mockReturnValue("key-1");
  create.mockResolvedValue(makeJob());
});

afterEach(() => {
  ReactTestRenderer.act(() => {
    while (rendered.length) rendered.pop()!.unmount();
  });
  jest.clearAllTimers();
  jest.setSystemTime(Date.parse("2026-11-13T12:00:00.000Z"));
});

describe("TechNewJobScreen — profile gates", () => {
  it("profile error renders the blocked view: Retry refreshes, Go back pops", async () => {
    mockProfile = null;
    mockProfileError = "Could not load your details from the server.";
    const renderer = await mount();

    expect(allText(renderer)).toContain("Could not load your details");
    expect(allText(renderer)).toContain(
      "Could not load your details from the server."
    );
    const tryAgain = renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Try again");
    await ReactTestRenderer.act(async () => {
      tryAgain!.props.onPress();
    });
    expect(mockRefreshProfile).toHaveBeenCalledTimes(1);

    const goBack = renderer.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Go back");
    await ReactTestRenderer.act(async () => {
      goBack!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("shows a spinner only while loading and there is no profile yet", async () => {
    mockProfile = null;
    mockProfileLoading = true;
    const renderer = await mount();
    expect(
      renderer.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);
    expect(allText(renderer)).not.toContain("New job");

    mockProfile = PROFILE;
    mockProfileLoading = true;
    const loaded = await mount();
    expect(allText(loaded)).toContain("New job");
    expect(loaded.root.findAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it("the form header back and both BlockedView back controls call goBack", async () => {
    // Main form header back.
    const form = await mount();
    const formBack = form.root
      .findAllByProps({ accessibilityLabel: "Go back" })
      .find((n) => typeof n.props.onPress === "function");
    expect(formBack).toBeDefined();
    await ReactTestRenderer.act(async () => {
      formBack!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);

    // BlockedView: header icon and footer "Go back" button.
    mockGoBack.mockClear();
    mockProfile = null;
    mockProfileError = "offline";
    const blocked = await mount();
    const blockedBack = blocked.root
      .findAllByProps({ accessibilityLabel: "Go back" })
      .find((n) => typeof n.props.onPress === "function");
    expect(blockedBack).toBeDefined();
    await ReactTestRenderer.act(async () => {
      blockedBack!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);

    const footerBack = blocked.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Go back");
    expect(footerBack).toBeDefined();
    await ReactTestRenderer.act(async () => {
      footerBack!.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(2);
  });
});

describe("TechNewJobScreen — skill and customer section postures", () => {
  it("loadSkills runs on mount; skill loading, error, empty and browse states render", async () => {
    mockSkills = [];
    mockSkillsLoading = true;
    const loading = await mount();
    expect(loadSkillsMock).toHaveBeenCalledTimes(1);
    expect(
      loading.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);

    mockSkillsLoading = false;
    mockSkillsError = "Skills failed";
    const errored = await mount();
    expect(allText(errored)).toContain("Skills failed");
    const retry = errored.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Try again");
    await ReactTestRenderer.act(async () => {
      retry!.props.onPress();
    });
    expect(mockRefreshSkills).toHaveBeenCalledTimes(1);

    mockSkillsError = null;
    mockSkills = [];
    const empty = await mount();
    expect(allText(empty)).toContain(
      "No skills are available yet. Try again shortly."
    );

    mockSkills = [SKILL];
    const ready = await mount();
    await ReactTestRenderer.act(async () => {
      pickerOf(ready, "Skill").props.onBrowseAll();
    });
    expect(mockNavigate).toHaveBeenCalledWith("SelectSkills", {
      selectedSkillId: null,
      returnTo: "TechNewJob",
    });
  });

  it("skill pick reveals the customer section; customer loading/error/empty/browse states render", async () => {
    mockCustomers = [];
    mockCustomersLoading = true;
    const loading = await mount();
    await pickSkill(loading);
    expect(
      loading.root.findAllByType(ActivityIndicator).length
    ).toBeGreaterThan(0);

    mockCustomersLoading = false;
    mockCustomersError = "Customers failed";
    const errored = await mount();
    await pickSkill(errored);
    expect(allText(errored)).toContain("Customers failed");
    const retry = errored.root
      .findAllByType(Button)
      .find((b) => b.props.children === "Try again");
    await ReactTestRenderer.act(async () => {
      retry!.props.onPress();
    });
    expect(mockRefreshCustomers).toHaveBeenCalledTimes(1);

    mockCustomersError = null;
    mockCustomers = [];
    mockCustomersLoaded = true;
    const empty = await mount();
    await pickSkill(empty);
    expect(allText(empty)).toContain("No saved customers yet.");
    expect(allText(empty)).toContain("Add new");

    mockCustomersLoaded = false;
    const notLoaded = await mount();
    await pickSkill(notLoaded);
    expect(pickerOf(notLoaded, "Customer")).toBeDefined();

    mockCustomersLoaded = true;
    mockCustomers = [CUSTOMER];
    const ready = await mount();
    await pickSkill(ready);
    await ReactTestRenderer.act(async () => {
      pickerOf(ready, "Customer").props.onBrowseAll();
    });
    expect(mockNavigate).toHaveBeenCalledWith("SelectCustomers", {
      selectedCustomerId: null,
      returnTo: "TechNewJob",
    });
  });

  it("the inline Add new customer row navigates to AddCustomer in draft mode", async () => {
    const renderer = await mount();
    await pickSkill(renderer);
    const add = renderer.root
      .findAllByProps({ accessibilityLabel: "Add new customer" })
      .find((n) => typeof n.props.onPress === "function");
    expect(add).toBeDefined();
    await ReactTestRenderer.act(async () => {
      add!.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("AddCustomer", {
      returnTo: "TechNewJob",
    });
  });
});

describe("TechNewJobScreen — draft customer card", () => {
  const draft = {
    name: "New Person",
    phone: "9876543210",
    street: "",
    city: "",
    area: "",
    addressDetails: "",
    previewLine: "12 Main Street",
  };

  it("tapping the draft card reopens AddCustomer seeded with it; Remove clears it", async () => {
    const renderer = await mount({ newCustomerDraft: draft });
    await pickSkill(renderer);
    expect(allText(renderer)).toContain("New Person");
    const change = renderer.root.findAll(
      (n) =>
        typeof n.props.accessibilityLabel === "string" &&
        n.props.accessibilityLabel.startsWith("Change the customer details.") &&
        typeof n.props.onPress === "function"
    )[0];
    expect(change).toBeDefined();
    await ReactTestRenderer.act(async () => {
      change.props.onPress();
    });
    expect(mockNavigate).toHaveBeenCalledWith("AddCustomer", {
      returnTo: "TechNewJob",
      draft,
    });

    const remove = renderer.root
      .findAllByProps({ accessibilityLabel: "Remove the customer details" })
      .find((n) => typeof n.props.onPress === "function");
    await ReactTestRenderer.act(async () => {
      remove!.props.onPress();
    });
    expect(allText(renderer)).not.toContain("New Person");
    expect(
      renderer.root.findAllByProps({ accessibilityLabel: "Add new customer" })
        .length
    ).toBeGreaterThan(0);
    expect(allText(renderer)).toContain("Pick a customer to continue");
  });
});

describe("TechNewJobScreen — submit gates and payload", () => {
  it("a customer with no address shows the address hint and blocks submit", async () => {
    mockCustomers = [{ ...CUSTOMER, address: null, city: null }];
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    expect(allText(renderer)).toContain(
      "Add the customer's address to continue"
    );
    expect(submitPressable(renderer).props.disabled).toBe(true);
  });

  it("a profile without an id cannot submit and shows no misleading hint", async () => {
    mockProfile = { ...PROFILE, id: undefined } as unknown as MyProfile;
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    expect(allText(renderer)).not.toContain("Pick a skill to continue");
    expect(allText(renderer)).not.toContain("Pick a customer to continue");
    expect(allText(renderer)).not.toContain(
      "Pick a time that is still to come"
    );
    expect(submitPressable(renderer).props.disabled).toBe(true);
    await pressSubmit(renderer);
    expect(create).not.toHaveBeenCalled();
  });

  it("initial form hints the missing skill; pressing the disabled submit posts nothing", async () => {
    const renderer = await mount();
    expect(allText(renderer)).toContain("Pick a skill to continue");
    await pressSubmit(renderer);
    expect(create).not.toHaveBeenCalled();
  });

  it("DateTimeFields change updates the scheduled slot used in the submit payload", async () => {
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    const fields = renderer.root.findAll(
      (n) =>
        n.props.value instanceof Date && typeof n.props.onChange === "function"
    );
    expect(fields.length).toBeGreaterThan(0);
    const next = new Date("2026-11-20T09:00:00.000Z");
    await ReactTestRenderer.act(async () => {
      fields[0].props.onChange(next);
    });
    await pressSubmit(renderer);
    expect(create).toHaveBeenCalledTimes(1);
    expect(
      (create.mock.calls[0][0] as { scheduledStart: string }).scheduledStart
    ).toBe(next.toISOString());
  });

  it("a past slot shows the field error, blocks submit and hints the time", async () => {
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    const fields = renderer.root.findAll(
      (n) =>
        n.props.value instanceof Date && typeof n.props.onChange === "function"
    );
    await ReactTestRenderer.act(async () => {
      fields[0].props.onChange(new Date("2026-11-12T09:00:00.000Z"));
    });
    expect(allText(renderer)).toContain("Pick a time in the future.");
    expect(allText(renderer)).toContain("Pick a time that is still to come");
    expect(submitPressable(renderer).props.disabled).toBe(true);
  });

  it("notes are trimmed into description/notesForTechnician; blank notes are omitted", async () => {
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    await ReactTestRenderer.act(async () => {
      textInput(renderer).props.onChangeText("   bring a ladder   ");
    });
    await pressSubmit(renderer);
    const payload = create.mock.calls[0][0] as Record<string, unknown>;
    expect(payload.description).toBe("bring a ladder");
    expect(payload.notesForTechnician).toBe("bring a ladder");

    create.mockClear();
    await ReactTestRenderer.act(async () => {
      textInput(renderer).props.onChangeText("   ");
    });
    await pressSubmit(renderer);
    const blankPayload = create.mock.calls[0][0] as Record<string, unknown>;
    expect("description" in blankPayload).toBe(false);
    expect("notesForTechnician" in blankPayload).toBe(false);
  });

  it("a draft with no snapshot/preview falls back to street/city/area and omits absent optional fields", async () => {
    const draft = {
      name: "Fallback Person",
      phone: "9876543210",
      street: "1 A",
      city: "B",
      area: "600001",
      addressDetails: "Floor 2",
      previewLine: "   ",
    };
    const renderer = await mount({ newCustomerDraft: draft });
    await pickSkill(renderer);
    await pressSubmit(renderer);
    expect(create).toHaveBeenCalledTimes(1);
    const payload = create.mock.calls[0][0] as {
      serviceLocation: string;
      newCustomer: NewCustomerPayload;
    };
    expect(payload.serviceLocation).toBe("1 A, B, 600001");
    expect(payload.newCustomer).toEqual({
      name: "Fallback Person",
      countryCode: "+91",
      phoneNumber: "9876543210",
      address: "1 A",
      city: "B",
      pincode: "600001",
      addressDetails: "Floor 2",
    });
    expect("latitude" in payload.newCustomer).toBe(false);
    expect("formattedAddress" in payload.newCustomer).toBe(false);
  });

  it("editing the form during an in-flight submit suppresses the stale error", async () => {
    let rejectCreate!: (reason: unknown) => void;
    create.mockImplementationOnce(
      () =>
        new Promise((_res, rej) => {
          rejectCreate = rej;
        })
    );
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    await pressSubmit(renderer);
    expect(create).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      textInput(renderer).props.onChangeText("changed while saving");
    });
    await ReactTestRenderer.act(async () => {
      rejectCreate(new Error("Lost old answer"));
    });
    expect(allText(renderer)).not.toContain("Lost old answer");
    expect(submitPressable(renderer).props.disabled).toBe(false);
  });

  it("a form edit clears a visible submit error", async () => {
    create.mockRejectedValueOnce(new Error("Network request failed"));
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    await pressSubmit(renderer);
    expect(allText(renderer)).toContain("Network request failed");
    await ReactTestRenderer.act(async () => {
      textInput(renderer).props.onChangeText("note");
    });
    expect(allText(renderer)).not.toContain("Network request failed");
  });

  it("approval-off success says 'Job created' and hides the approval hint", async () => {
    mockProfile = { ...PROFILE, jobApprovalRequired: false };
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    await pressSubmit(renderer);
    expect(allText(renderer)).toContain("Job created");
    expect(allText(renderer)).not.toContain("waiting for approval");
    expect(allText(renderer)).not.toContain(
      "Your owner approves new jobs first"
    );
  });

  it("unmounting after success clears the auto-close timer (never pops a dead screen)", async () => {
    const renderer = await mount();
    await pickSkill(renderer);
    await pickCustomer(renderer);
    await pressSubmit(renderer);
    expect(allText(renderer)).toContain("Job created");
    ReactTestRenderer.act(() => {
      renderer.unmount();
    });
    rendered.pop();
    await ReactTestRenderer.act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    expect(mockGoBack).not.toHaveBeenCalled();
  });
});
