/**
 * AddCustomerScreen — draft mode (technician stack) and screen-level guard
 * rails not covered by the owner-stack suite:
 *
 *  - draft mode ("Use customer") never calls the create API and pops back to
 *    TechNewJob with a trimmed draft; a re-open seed fills the form;
 *  - the draft save bypasses the discard guard, while ordinary dirty input
 *    still asks before leaving;
 *  - edit mode's not-found view has working back affordances;
 *  - the header back button pops normally;
 *  - cancelling the no-pin confirm sends nothing, and "Save anyway" re-checks
 *    the form gate at press time;
 *  - an edit form without a seeded baseline cannot save silently;
 *  - editing a field after a failed save clears the stale error.
 */
jest.mock("./useCustomers", () => ({
  upsertCustomer: jest.fn(),
  loadCustomers: jest.fn().mockResolvedValue(undefined),
}));

import React from "react";
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from "react-test-renderer";
import { ActivityIndicator, Text, TextInput } from "react-native";
import { Button, ConfirmDialog } from "../../components/ui";
import { customerService } from "../../services";
import type { CustomerDetail } from "../../services";
import AddCustomerScreen from "./AddCustomerScreen";
import { NO_PIN_DIALOG_TITLE } from "./locationStatus";

const createSpy = jest.spyOn(customerService, "create");
const getByIdSpy = jest.spyOn(customerService, "getById");
const updateSpy = jest.spyOn(customerService, "update");

const mounted: ReactTestRenderer[] = [];

function makeNavigation() {
  return {
    navigate: jest.fn(),
    goBack: jest.fn(),
    setParams: jest.fn(),
    popTo: jest.fn(),
    dispatch: jest.fn(),
    addListener: jest.fn(() => jest.fn()),
  };
}

type RouteParams = Record<string, unknown> | undefined;

function renderScreen(params: RouteParams = {}, nav = makeNavigation()) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(
      <AddCustomerScreen
        navigation={nav as never}
        route={{ params } as never}
      />
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, renderer, navigation: nav };
}

function input(root: ReactTestInstance, placeholder: string) {
  const match = root
    .findAllByType(TextInput)
    .find((node) => node.props.placeholder === placeholder);
  if (!match) throw new Error(`input ${placeholder} not found`);
  return match;
}

function type(root: ReactTestInstance, placeholder: string, value: string) {
  act(() => {
    input(root, placeholder).props.onChangeText(value);
  });
}

function fillValidAdd(
  root: ReactTestInstance,
  values: { name?: string; phone?: string; street?: string } = {}
) {
  type(root, "e.g. Ramesh Kumar", values.name ?? "Ramesh Kumar");
  type(root, "98765 43210", values.phone ?? "9876543210");
  type(root, "e.g. Opposite Metro Station", values.street ?? "12 MG Road");
}

function submitButton(root: ReactTestInstance, label: string) {
  const match = root
    .findAllByType(Button)
    .find((b) => b.props.children === label);
  if (!match) throw new Error(`button ${label} not found`);
  return match;
}

function visibleNoPinDialog(root: ReactTestInstance) {
  return root
    .findAllByType(ConfirmDialog)
    .find((d) => d.props.title === NO_PIN_DIALOG_TITLE && d.props.visible);
}

function allText(root: ReactTestInstance): unknown[] {
  return root.findAllByType(Text).map((node) => node.props.children);
}

function saveHint(root: ReactTestInstance): string | null {
  const hint = root
    .findAll(
      (node) =>
        node.props.accessibilityLiveRegion === "polite" &&
        typeof node.props.children === "string"
    )
    .at(0);
  return (hint?.props.children as string | undefined) ?? null;
}

function fireBeforeRemove(
  navigation: { addListener: jest.Mock },
  event: { preventDefault: jest.Mock; data: { action: { type: string } } }
) {
  const listeners = navigation.addListener.mock.calls
    .filter(([name]: [string]) => name === "beforeRemove")
    .map(([, fn]) => fn);
  act(() => {
    listeners.forEach((fn) => fn(event));
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

describe("draft mode (technician stack)", () => {
  it("returns the trimmed draft via popTo and never POSTs a customer", () => {
    const navigation = makeNavigation();
    const { root } = renderScreen({ returnTo: "TechNewJob" }, navigation);

    expect(submitButton(root, "Use customer")).toBeDefined();
    fillValidAdd(root, {
      name: "  Ramesh Kumar ",
      phone: "9876543210",
      street: " 12 MG Road ",
    });
    act(() => {
      type(root, "Mumbai", " Pune ");
      type(root, "e.g. Flat 402, Sunshine Towers", " Flat 3B ");
    });

    act(() => {
      submitButton(root, "Use customer").props.onPress();
    });
    // No map pin was picked, so answer the save-without-pin confirm.
    act(() => {
      visibleNoPinDialog(root)!.props.onSecondary();
    });

    expect(createSpy).not.toHaveBeenCalled();
    expect(updateSpy).not.toHaveBeenCalled();
    expect(navigation.popTo).toHaveBeenCalledWith(
      "TechNewJob",
      {
        newCustomerDraft: {
          name: "Ramesh Kumar",
          phone: "9876543210",
          city: "Pune",
          area: "",
          street: "12 MG Road",
          addressDetails: "Flat 3B",
          snapshot: null,
          previewLine: "",
        },
      },
      { merge: true }
    );
  });

  it("seeds the form from a returned draft", () => {
    const { root } = renderScreen({
      returnTo: "TechNewJob",
      draft: {
        name: "Suresh Rao",
        phone: "9876500000",
        city: "Pune",
        area: "411045",
        street: "Baner Road",
        addressDetails: "Shop 4",
        snapshot: null,
        previewLine: "Baner Road, Pune",
      },
    });

    expect(input(root, "e.g. Ramesh Kumar").props.value).toBe("Suresh Rao");
    expect(input(root, "98765 43210").props.value).toBe("9876500000");
    expect(input(root, "e.g. Opposite Metro Station").props.value).toBe(
      "Baner Road"
    );
    expect(input(root, "e.g. 400058").props.value).toBe("411045");
    expect(input(root, "e.g. Flat 402, Sunshine Towers").props.value).toBe(
      "Shop 4"
    );
    expect(allText(root)).toContain("Baner Road, Pune");
  });

  it("a draft save bypasses the dirty discard guard while ordinary input still asks", () => {
    const navigation = makeNavigation();
    const { root } = renderScreen({ returnTo: "TechNewJob" }, navigation);
    fillValidAdd(root);

    const event = {
      data: { action: { type: "GO_BACK" } },
      preventDefault: jest.fn(),
    };
    fireBeforeRemove(navigation, event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(root.findAllByType(ConfirmDialog).some((d) => d.props.visible)).toBe(
      true
    );

    // Leave via the draft save, then a late removal dispatch (e.g. the
    // navigator settling the popTo) must not be blocked by the guard.
    const second = {
      data: { action: { type: "POP_TO" } },
      preventDefault: jest.fn(),
    };
    act(() => {
      submitButton(root, "Use customer").props.onPress();
    });
    act(() => {
      visibleNoPinDialog(root)!.props.onSecondary();
    });
    fireBeforeRemove(navigation, second);
    expect(second.preventDefault).not.toHaveBeenCalled();
  });
});

describe("add mode guards", () => {
  it("renders the add form even when route.params is undefined", () => {
    const { root } = renderScreen(undefined);
    expect(allText(root)).toContain("Add customer");
    expect(submitButton(root, "Save customer")).toBeDefined();
  });

  it("header back pops the screen", () => {
    const navigation = makeNavigation();
    const { root } = renderScreen({}, navigation);
    const back = root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Go back" &&
        typeof node.props.onPress === "function"
    )[0];
    act(() => {
      back.props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("cancelling the no-pin confirm closes it and sends nothing", () => {
    const { root } = renderScreen();
    fillValidAdd(root);
    act(() => {
      submitButton(root, "Save customer").props.onPress();
    });
    const dialog = visibleNoPinDialog(root);
    expect(dialog).toBeDefined();

    act(() => {
      dialog!.props.onCancel();
    });
    expect(visibleNoPinDialog(root)).toBeUndefined();
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("Save anyway re-checks the form gate and sends nothing if the form became invalid", () => {
    const { root } = renderScreen();
    fillValidAdd(root);
    act(() => {
      submitButton(root, "Save customer").props.onPress();
    });
    const dialog = visibleNoPinDialog(root);
    expect(dialog).toBeDefined();

    // The user cleared the name while the dialog was open.
    type(root, "e.g. Ramesh Kumar", "");
    act(() => {
      dialog!.props.onSecondary();
    });
    expect(createSpy).not.toHaveBeenCalled();
  });

  it("typing after a failed save clears the stale server error", async () => {
    createSpy.mockRejectedValueOnce({
      status: 409,
      code: "DUPLICATE_RESOURCE",
      message: "Conflict",
    });
    const { root } = renderScreen();
    fillValidAdd(root);
    const dialogButton = submitButton(root, "Save customer");
    await act(async () => {
      dialogButton.props.onPress();
    });
    // Answer the no-pin confirm with "Save anyway" to reach the POST.
    await act(async () => {
      visibleNoPinDialog(root)!.props.onSecondary();
      await Promise.resolve();
    });
    expect(allText(root)).toContain(
      "A customer with this phone number already exists."
    );

    type(root, "e.g. Ramesh Kumar", "Ramesh K");
    expect(allText(root)).not.toContain(
      "A customer with this phone number already exists."
    );
  });
});

describe("edit mode guard rails", () => {
  const DETAIL: CustomerDetail = {
    id: "cust-77",
    name: "Priya Sharma",
    countryCode: "+91",
    phoneNumber: "9876543210",
    address: "12 MG Road",
    city: "Bengaluru",
    formattedAddress: null,
    pincode: null,
    latitude: null,
    longitude: null,
    placeId: null,
    addressDetails: null,
    createdVia: "manual",
    createdAt: "2026-06-21T00:00:00Z",
    tenantId: "t-1",
    jobHistory: { data: [], nextCursor: null, hasMore: false },
  };

  it("the not-found view has two working back affordances", async () => {
    getByIdSpy.mockRejectedValueOnce({ status: 404 });
    const navigation = makeNavigation();
    const { root } = renderScreen({ customerId: "cust-77" }, navigation);
    await act(async () => {});
    expect(allText(root)).toContain(
      "This customer is no longer available. It may have been removed."
    );

    const headerBack = root.findAll(
      (node) =>
        node.props.accessibilityLabel === "Go back" &&
        typeof node.props.onPress === "function"
    )[0];
    act(() => {
      headerBack.props.onPress();
    });
    act(() => {
      submitButton(root, "Go back").props.onPress();
    });
    expect(navigation.goBack).toHaveBeenCalledTimes(2);
  });

  it("a load failure disables Save and explains the load failure even after typing a name", async () => {
    getByIdSpy.mockRejectedValueOnce({ status: 500 });
    const navigation = makeNavigation();
    const { root } = renderScreen({ customerId: "cust-77" }, navigation);
    await act(async () => {});
    expect(allText(root)).toContain(
      "Could not load this customer. Go back and try again."
    );

    type(root, "e.g. Ramesh Kumar", "Someone");
    const save = submitButton(root, "Save changes");
    expect(save.props.disabled).toBe(true);
    expect(saveHint(root)).toBe(
      "Could not load this customer. Go back and try again."
    );
    expect(allText(root)).not.toContain(
      "Add the customer's location to continue"
    );
    act(() => {
      save.props.onPress();
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(createSpy).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it("ignores a late seed response after unmount without throwing or navigating", async () => {
    let resolveDetail!: (detail: CustomerDetail) => void;
    getByIdSpy.mockReturnValueOnce(
      new Promise<CustomerDetail>((resolve) => {
        resolveDetail = resolve;
      })
    );
    const navigation = makeNavigation();
    const { renderer } = renderScreen({ customerId: "cust-77" }, navigation);
    act(() => {
      renderer.unmount();
    });
    await act(async () => {
      expect(() => resolveDetail(DETAIL)).not.toThrow();
      await Promise.resolve();
    });
    expect(navigation.setParams).not.toHaveBeenCalled();
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(navigation.navigate).not.toHaveBeenCalled();
  });

  it("shows the spinner while the edit seed is loading", () => {
    getByIdSpy.mockReturnValueOnce(new Promise(() => {}));
    const { root } = renderScreen({ customerId: "cust-77" });
    expect(root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(root.findAllByType(TextInput)).toHaveLength(0);
  });
});
