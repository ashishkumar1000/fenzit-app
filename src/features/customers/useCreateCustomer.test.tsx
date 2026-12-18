/**
 * useCreateCustomer — the submit chain contract:
 *
 *  - create-mode error statuses map to the documented plain-English copy and
 *    unknown failures fall through to the server message; edit-mode errors
 *    map 404 to the removed-customer copy;
 *  - an in-flight request ignores a second submit (double-tap guard);
 *  - back is blocked while in flight, but the hook's own post-save navigation
 *    passes through the still-armed guard;
 *  - a successful create writes the shared store + refreshes it; NewJob
 *    receives the created id via popTo; edit PATCH skips the store upsert.
 */
jest.mock("../../services", () => ({
  customerService: { create: jest.fn(), update: jest.fn() },
}));
jest.mock("./useCustomers", () => ({
  loadCustomers: jest.fn().mockResolvedValue(undefined),
  upsertCustomer: jest.fn(),
}));

import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { customerService } from "../../services";
import { loadCustomers, upsertCustomer } from "./useCustomers";
import { useCreateCustomer } from "./useCreateCustomer";

const createCustomer = customerService.create as jest.Mock;
const updateCustomer = customerService.update as jest.Mock;
const loadCustomersMock = loadCustomers as jest.Mock;
const upsertCustomerMock = upsertCustomer as jest.Mock;

type HookResult = ReturnType<typeof useCreateCustomer>;
let current: HookResult;

function Probe(props: {
  navigation: Record<string, unknown>;
  returnRouteName?: "NewJob" | "Customers" | "Home";
  customerId?: string;
}) {
  current = useCreateCustomer({
    navigation: props.navigation as never,
    returnRouteName: (props.returnRouteName ?? "Customers") as never,
    customerId: props.customerId,
  });
  return null;
}

function makeNavigation() {
  const listeners: Array<(event: { preventDefault: jest.Mock }) => void> = [];
  const dispatchBeforeRemove = () => {
    const event = { preventDefault: jest.fn() };
    listeners.slice().forEach((listener) => listener(event));
    return event;
  };
  const navigation = {
    goBack: jest.fn(() => dispatchBeforeRemove()),
    navigate: jest.fn(),
    popTo: jest.fn(() => dispatchBeforeRemove()),
    addListener: jest.fn(
      (event: string, listener: (e: { preventDefault: jest.Mock }) => void) => {
        if (event === "beforeRemove") listeners.push(listener);
        return jest.fn(() => {
          const index = listeners.indexOf(listener);
          if (index >= 0) listeners.splice(index, 1);
        });
      }
    ),
  };
  return { navigation, listeners };
}

function mount(props: Parameters<typeof Probe>[0]) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(<Probe {...props} />);
  });
  return renderer;
}

const mounted: ReactTestRenderer[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  loadCustomersMock.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((r) => r.unmount());
  });
});

async function submitFail(
  error: Record<string, unknown>,
  options: { customerId?: string } = {}
) {
  const { navigation } = makeNavigation();
  if (options.customerId) updateCustomer.mockRejectedValueOnce(error);
  else createCustomer.mockRejectedValueOnce(error);
  const renderer = mount({
    navigation,
    customerId: options.customerId,
  });
  mounted.push(renderer);
  await act(async () => {
    await current.handleSubmit({ name: "Ramesh" } as never);
  });
  return current;
}

describe("create error mapping", () => {
  it.each([
    [
      { status: 409, message: "Conflict" },
      "A customer with this phone number already exists.",
    ],
    [
      { status: 400, code: "DUPLICATE_RESOURCE", message: "dup" },
      "A customer with this phone number already exists.",
    ],
    [
      { status: 422, message: "invalid" },
      "Check the name and phone number — one of them looks invalid.",
    ],
    [
      { status: 400, code: "VALIDATION_ERROR", message: "invalid" },
      "Check the name and phone number — one of them looks invalid.",
    ],
    [
      { status: 403, message: "no" },
      "Only the business owner can add customers.",
    ],
    [
      { status: 400, message: "setup" },
      "Finish setting up your company before adding customers.",
    ],
    [{ status: 500, message: "Server exploded" }, "Server exploded"],
  ])("maps %j to %s", async (error, expected) => {
    const result = await submitFail(error);
    expect(result.submitError).toBe(expected);
    expect(result.submitting).toBe(false);
  });
});

describe("update error mapping", () => {
  it.each([
    [
      { status: 404, message: "missing" },
      "This customer is no longer available. It may have been removed.",
    ],
    [
      { status: 422, message: "invalid" },
      "Check the fields — one of the values looks invalid.",
    ],
    [
      { status: 400, code: "VALIDATION_ERROR", message: "invalid" },
      "Check the fields — one of the values looks invalid.",
    ],
    [
      { status: 403, message: "no" },
      "Only the business owner can edit customers.",
    ],
    [
      { status: 400, message: "setup" },
      "Finish setting up your company before editing customers.",
    ],
    [{ status: 500, message: "Odd failure" }, "Odd failure"],
  ])("maps %j to %s", async (error, expected) => {
    const result = await submitFail(error, { customerId: "cust-1" });
    expect(result.submitError).toBe(expected);
    expect(updateCustomer).toHaveBeenCalledTimes(1);
  });

  it("clears the error on request", async () => {
    await submitFail({ status: 403, message: "no" });
    expect(current.submitError).not.toBe("");
    act(() => {
      current.clearSubmitError();
    });
    expect(current.submitError).toBe("");
  });
});

describe("submit guards and post-success wiring", () => {
  it("ignores a second submit while the first is in flight", async () => {
    let resolveCreate!: (value: unknown) => void;
    createCustomer.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      })
    );
    const { navigation } = makeNavigation();
    const renderer = mount({ navigation });
    mounted.push(renderer);

    act(() => {
      void current.handleSubmit({ name: "A" } as never);
    });
    expect(createCustomer).toHaveBeenCalledTimes(1);
    expect(current.submitting).toBe(true);

    await act(async () => {
      await current.handleSubmit({ name: "B" } as never);
    });
    expect(createCustomer).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveCreate({ id: "cust-1", name: "A" });
    });
    expect(current.submitting).toBe(false);
  });

  it("blocks back while in flight and lets its own goBack through after success", async () => {
    let resolveCreate!: (value: unknown) => void;
    createCustomer.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      })
    );
    const { navigation, listeners } = makeNavigation();
    const renderer = mount({ navigation });
    mounted.push(renderer);

    await act(async () => {
      void current.handleSubmit({ name: "A" } as never);
    });
    // The hook has armed its beforeRemove guard while submitting.
    expect(listeners.length).toBeGreaterThan(0);
    const blocked = { preventDefault: jest.fn() };
    act(() => {
      listeners.forEach((listener) => listener(blocked));
    });
    expect(blocked.preventDefault).toHaveBeenCalled();

    // On success the hook's own navigation runs while the listener is still
    // armed — that removal must not be prevented or the screen stays open.
    await act(async () => {
      resolveCreate({ id: "cust-1", name: "A" });
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    const ownRemoval = navigation.goBack.mock.results[0].value as {
      preventDefault: jest.Mock;
    };
    expect(ownRemoval.preventDefault).not.toHaveBeenCalled();
  });

  it("a successful NewJob create saves to the store and returns the id via popTo", async () => {
    let resolveCreate!: (value: unknown) => void;
    createCustomer.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveCreate = resolve;
      })
    );
    const { navigation, listeners } = makeNavigation();
    const renderer = mount({ navigation, returnRouteName: "NewJob" });
    mounted.push(renderer);

    await act(async () => {
      void current.handleSubmit({
        name: "Suresh",
        phone: "9876500000",
      } as never);
    });
    expect(listeners.length).toBeGreaterThan(0);
    await act(async () => {
      resolveCreate({ id: "cust-9", name: "Suresh" });
    });

    expect(createCustomer).toHaveBeenCalledWith({
      name: "Suresh",
      phone: "9876500000",
    });
    expect(upsertCustomerMock).toHaveBeenCalledWith({
      id: "cust-9",
      name: "Suresh",
    });
    expect(loadCustomersMock).toHaveBeenCalledWith({ force: true });
    expect(navigation.popTo).toHaveBeenCalledWith(
      "NewJob",
      { createdCustomerId: "cust-9" },
      { merge: true }
    );
    // The own-navigation removal passed through the still-armed guard.
    const ownRemoval = navigation.popTo.mock.results[0].value as {
      preventDefault: jest.Mock;
    };
    expect(ownRemoval.preventDefault).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(current.submitError).toBe("");
  });

  it("edit PATCH skips the store upsert and goes back on success", async () => {
    updateCustomer.mockResolvedValueOnce({ id: "cust-1", name: "Patched" });
    const { navigation } = makeNavigation();
    const renderer = mount({ navigation, customerId: "cust-1" });
    mounted.push(renderer);

    await act(async () => {
      await current.handleSubmit({ name: "Patched" } as never);
    });

    expect(updateCustomer).toHaveBeenCalledWith("cust-1", { name: "Patched" });
    expect(upsertCustomerMock).not.toHaveBeenCalled();
    expect(loadCustomersMock).toHaveBeenCalledWith({ force: true });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("a refresh failure after a successful save does not surface as a save error", async () => {
    createCustomer.mockResolvedValueOnce({ id: "cust-1", name: "A" });
    loadCustomersMock.mockRejectedValueOnce(new Error("offline"));
    const { navigation } = makeNavigation();
    const renderer = mount({ navigation });
    mounted.push(renderer);

    await act(async () => {
      await current.handleSubmit({ name: "A" } as never);
    });

    expect(current.submitError).toBe("");
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});
