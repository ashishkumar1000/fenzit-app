/**
 * EditJobSheet — the sheet's guard rails beyond the root suite's save/error
 * cases:
 *
 *  - dismissing the sheet is blocked while a PATCH is in flight and during
 *    the 409 auto-close countdown, but allowed when idle;
 *  - reopening before the 409 countdown fires cancels the old timer;
 *  - a schedule inversion is rejected before the network, and a past slot is
 *    rejected client-side; editing either clears the error;
 *  - notes edits clear stale errors and send only the changed field;
 *  - measuring the floating footer updates the form's bottom clearance.
 */
jest.mock("../../../services", () => ({
  jobService: { update: jest.fn() },
}));
jest.mock("../../profile", () => ({ loadMyProfile: jest.fn() }));

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { TextInput } from "react-native";
import { Sheet } from "../../../components/ui";
import { jobService } from "../../../services";
import type { ApiError, ApiJob, JobDetail } from "../../../services";
import { EditJobSheet } from "./EditJobSheet";
import { DateTimeFields } from "../../newJob/components/DateTimeFields";

const update = jobService.update as jest.Mock;

function detail(overrides: Partial<JobDetail> = {}): JobDetail {
  const start = new Date("2030-09-04T10:00:00.000Z");
  const end = new Date("2030-09-04T12:00:00.000Z");
  return {
    id: "job-1",
    jobNumber: "JB-2026-0042",
    tenantId: "t1",
    customerId: "cust-1",
    technicianId: "tech-1",
    serviceLocation: "12 MG Road",
    skill: { id: "skill-1", name: "Plumbing" },
    scheduledStart: start.toISOString(),
    scheduledEnd: end.toISOString(),
    status: "scheduled",
    currentStepIndex: null,
    currentStep: null,
    priority: "normal",
    description: "AC not cooling",
    notesForTechnician: "Gate code 1234",
    createdAt: "2026-09-01T06:00:00.000Z",
    completedAt: null,
    updatedAt: "2026-09-01T06:00:00.000Z",
    requireCompletionPhoto: false,
    requireCompletionSignature: false,
    workflowTemplate: null,
    technician: {
      id: "tech-1",
      name: "Suresh Kumar",
      countryCode: "+91",
      phoneNumber: "9876543210",
      skills: ["Plumbing"],
    },
    customer: {
      id: "cust-1",
      name: "Anita Rao",
      countryCode: "+91",
      phoneNumber: "9123456780",
      address: null,
      city: null,
      latitude: null,
      longitude: null,
      addressDetails: null,
      formattedAddress: null,
    },
    activityLog: [],
    attachments: [],
    ...overrides,
  };
}

const mounted: ReactTestRenderer[] = [];

function mount(
  options: {
    visible?: boolean;
    job?: JobDetail;
    onClose?: () => void;
    onSaved?: (job: ApiJob) => void;
  } = {}
) {
  const onClose = options.onClose ?? jest.fn();
  const onSaved = options.onSaved ?? jest.fn();
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <EditJobSheet
        visible={options.visible ?? true}
        job={options.job ?? detail()}
        technicians={[]}
        onClose={onClose}
        onSaved={onSaved}
      />
    );
  });
  mounted.push(renderer);
  return { renderer, onClose, onSaved };
}

function changePriority(
  renderer: ReactTestRenderer,
  value: "urgent" | "normal"
) {
  const match = renderer.root.findAll(
    (node) =>
      typeof node.props.onPress === "function" &&
      node.props.testID === `edit-job-priority-${value}`
  )[0];
  if (!match) throw new Error("priority pill not found");
  act(() => {
    match.props.onPress();
  });
}

function pressSave(renderer: ReactTestRenderer) {
  const button = renderer.root.findAll(
    (node) =>
      node.props.testID === "edit-job-save" &&
      typeof node.props.onPress === "function"
  )[0];
  act(() => {
    button.props.onPress();
  });
}

function errorText(renderer: ReactTestRenderer): string | undefined {
  return renderer.root.findByProps({ testID: "edit-job-form-error" }).props
    .children;
}

function sheetProps(renderer: ReactTestRenderer) {
  return renderer.root
    .findAllByType(Sheet as never)
    .find((node) => typeof node.props.onClose === "function")!.props;
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
  jest.useRealTimers();
});

describe("dismiss guards", () => {
  it("closes when idle", () => {
    const { renderer, onClose } = mount();
    act(() => {
      sheetProps(renderer).onClose();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores a dismiss while the save is in flight, then success closes once", async () => {
    let resolveSave!: (job: ApiJob) => void;
    update.mockReturnValueOnce(
      new Promise<ApiJob>((resolve) => (resolveSave = resolve))
    );
    const { renderer, onClose } = mount();
    changePriority(renderer, "urgent");

    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    act(() => {
      sheetProps(renderer).onClose();
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolveSave({ ...detail(), priority: "urgent" } as ApiJob);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("reopening before the 409 countdown fires cancels the close timer", async () => {
    jest.useFakeTimers();
    update.mockRejectedValueOnce(
      Object.assign(new Error("started"), {
        status: 409,
        code: "JOB_NOT_MODIFIABLE",
      } satisfies Partial<ApiError>)
    );
    const onClose = jest.fn();
    const { renderer } = mount({ onClose });
    changePriority(renderer, "urgent");

    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    // A dismiss is ignored during the auto-close countdown too.
    act(() => {
      sheetProps(renderer).onClose();
    });
    expect(onClose).not.toHaveBeenCalled();

    // Parent hides and reopens the sheet before 1.5s elapses.
    act(() => {
      renderer.update(
        <EditJobSheet
          visible={false}
          job={detail()}
          technicians={[]}
          onClose={onClose}
          onSaved={jest.fn()}
        />
      );
    });
    act(() => {
      renderer.update(
        <EditJobSheet
          visible
          job={detail()}
          technicians={[]}
          onClose={onClose}
          onSaved={jest.fn()}
        />
      );
    });
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("schedule validation", () => {
  it("rejects a start after the stored end before PATCHing and clears the error on edit", async () => {
    const { renderer } = mount();
    const dateTime = renderer.root.findByType(DateTimeFields);

    act(() => {
      dateTime.props.onChange(new Date("2030-09-04T13:00:00.000Z"));
    });
    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    expect(errorText(renderer)).toBe("End time can't be before start time");
    expect(update).not.toHaveBeenCalled();

    // A valid edit clears the message; Save now sends the new start.
    update.mockResolvedValueOnce({
      ...detail(),
      scheduledStart: "2030-09-04T11:00:00.000Z",
    } as ApiJob);
    await act(async () => {
      renderer.root
        .findByType(DateTimeFields)
        .props.onChange(new Date("2030-09-04T11:00:00.000Z"));
      await Promise.resolve();
    });
    expect(
      renderer.root.findAllByProps({ testID: "edit-job-form-error" })
    ).toHaveLength(0);
    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledWith("job-1", {
      scheduledStart: "2030-09-04T11:00:00.000Z",
    });
  });

  it("rejects a past rescheduled slot client-side", async () => {
    const { renderer } = mount();
    act(() => {
      renderer.root
        .findByType(DateTimeFields)
        .props.onChange(new Date("2020-01-01T10:00:00.000Z"));
    });
    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    expect(errorText(renderer)).toBe("Pick a time in the future.");
    expect(update).not.toHaveBeenCalled();
  });
});

describe("text and layout edits", () => {
  it("notes edits clear a stale error and send only the changed notes", async () => {
    update.mockRejectedValueOnce(
      Object.assign(new Error("Try again"), {
        status: 500,
        code: "SERVER_ERROR",
      } satisfies Partial<ApiError>)
    );
    const { renderer } = mount();
    changePriority(renderer, "urgent");
    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    expect(
      renderer.root.findByProps({ testID: "edit-job-form-error" }).props
        .children
    ).toBe("Try again");

    const notes = renderer.root
      .findAllByType(TextInput)
      .find((input) => input.props.value === "Gate code 1234")!;
    act(() => {
      notes.props.onChangeText("Call on arrival");
    });
    expect(
      renderer.root.findAllByProps({ testID: "edit-job-form-error" })
    ).toHaveLength(0);

    // Undo the priority change so only notes differ from the saved job.
    changePriority(renderer, "normal");

    update.mockResolvedValueOnce(detail() as unknown as ApiJob);
    await act(async () => {
      pressSave(renderer);
      await Promise.resolve();
    });
    expect(update).toHaveBeenCalledWith("job-1", {
      notesForTechnician: "Call on arrival",
    });
  });

  it("measures the pinned footer to pad the scrolled content clear of it", () => {
    const { renderer } = mount();
    const saveButton = renderer.root.findByProps({ testID: "edit-job-save" });
    let footer: ReactTestInstance | null = saveButton;
    while (footer && typeof footer.props.onLayout !== "function") {
      footer = footer.parent;
    }
    expect(footer).not.toBeNull();
    act(() => {
      footer!.props.onLayout({ nativeEvent: { layout: { height: 140 } } });
    });
    const scroll = renderer.root.findAll(
      (node) =>
        Array.isArray(node.props.contentContainerStyle) &&
        node.props.keyboardShouldPersistTaps === "handled"
    )[0];
    expect(scroll).toBeDefined();
    const styles = Object.assign({}, ...scroll.props.contentContainerStyle);
    expect(styles.paddingBottom).toBeGreaterThan(140);
  });
});
