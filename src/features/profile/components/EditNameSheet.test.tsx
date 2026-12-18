/**
 * Tests for the EditNameSheet contract (story 5.2): prefill + disabled
 * logic, the success path (PATCH response stored wholesale via
 * `setProfileFromServer`, sheet closes), and the 422/network path (inline
 * message, sheet stays open).
 *
 * Both collaborators are mocked: `usersApi.updateMe` (the network) and
 * `setProfileFromServer` (the store write) — this file tests that the sheet
 * wires them together correctly. The store-level behaviour of
 * `setProfileFromServer` itself is covered in `__tests__/useMyProfile.test.ts`.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";
import { Text, TextInput } from "react-native";
import { Button, Sheet } from "../../../components/ui";
import { EditNameSheet } from "./EditNameSheet";

jest.mock("../../../services", () => ({
  usersApi: { updateMe: jest.fn() },
}));

jest.mock("../useMyProfile", () => ({
  setProfileFromServer: jest.fn(),
}));

import { usersApi } from "../../../services";
import { runAllResets } from "../../../services/resetRegistry";
import { setProfileFromServer } from "../useMyProfile";

const updateMe = usersApi.updateMe as jest.Mock;
const storeProfile = setProfileFromServer as jest.Mock;

function renderSheet(props: Parameters<typeof EditNameSheet>[0]) {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(<EditNameSheet {...props} />);
  });
  return renderer.root;
}

function typeName(root: ReactTestRenderer.ReactTestInstance, text: string) {
  act(() => {
    root.findByType(TextInput).props.onChangeText(text);
  });
}

function findSave(root: ReactTestRenderer.ReactTestInstance) {
  const save = root
    .findAllByType(Button)
    .find((b) => b.props.children === "Save");
  if (!save) throw new Error("Save button not found");
  return save;
}

function submit(root: ReactTestRenderer.ReactTestInstance) {
  act(() => {
    void findSave(root).props.onPress?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
});

it("prefills with the current name and disables Save while unchanged or empty", () => {
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  expect(root.findByType(TextInput).props.value).toBe("Kumar");

  // Unchanged (trim-normalized, like the server): disabled.
  typeName(root, "Kumar ");
  expect(findSave(root).props.disabled).toBe(true);

  // Whitespace only — trimmed-empty is invalid even though the current
  // name is non-empty: disabled.
  typeName(root, "   ");
  expect(findSave(root).props.disabled).toBe(true);

  // A real change: enabled.
  typeName(root, "Kumar S");
  expect(findSave(root).props.disabled).toBe(false);
});

it("starts empty and disabled when the profile has no name yet", () => {
  // A fresh owner's `name` is null until this sheet saves one.
  const root = renderSheet({
    visible: true,
    currentName: null,
    onClose: () => {},
  });
  expect(root.findByType(TextInput).props.value).toBe("");
  expect(findSave(root).props.disabled).toBe(true);
});

it("sends the trimmed name, stores the response wholesale, and closes on success", async () => {
  const onClose = jest.fn();
  const patchedProfile = { id: "u-1", name: "Kumar S" };
  updateMe.mockResolvedValueOnce(patchedProfile);
  const root = renderSheet({ visible: true, currentName: "Kumar", onClose });

  typeName(root, "  Kumar S  ");
  await act(async () => {
    submit(root);
  });

  expect(updateMe).toHaveBeenCalledWith({ name: "Kumar S" });
  // The PATCH response IS the fresh profile — passed to the store as-is,
  // not refetched.
  expect(storeProfile).toHaveBeenCalledWith(patchedProfile);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("shows the 422 message inline and keeps the sheet open", async () => {
  const onClose = jest.fn();
  updateMe.mockRejectedValueOnce({
    status: 422,
    code: "VALIDATION_ERROR",
    message: "name must be longer than or equal to 1 characters",
    details: null,
  });
  const root = renderSheet({ visible: true, currentName: "Kumar", onClose });

  typeName(root, "Kumar S");
  await act(async () => {
    submit(root);
  });

  expect(onClose).not.toHaveBeenCalled();
  const texts = root.findAllByType(Text).map((t) => t.props.children);
  expect(texts).toContain("name must be longer than or equal to 1 characters");
});

it("does not store the PATCH response or close when the session resets mid-request", async () => {
  let resolvePatch!: (profile: unknown) => void;
  updateMe.mockReturnValueOnce(
    new Promise((resolve) => {
      resolvePatch = resolve;
    })
  );
  const onClose = jest.fn();
  const root = renderSheet({ visible: true, currentName: "Kumar", onClose });

  typeName(root, "Kumar S");
  submit(root);
  // A concurrent request's 401 fires the global reset while the PATCH is
  // still in flight — writing the previous session's response back would
  // repopulate the just-cleared profile store (and stamp `lastLoadedAt`).
  runAllResets();

  await act(async () => {
    resolvePatch({ id: "u-1", name: "Kumar S" });
  });

  expect(storeProfile).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();
});

it("shows network failures inline too, and clears the error on the next edit", async () => {
  const onClose = jest.fn();
  updateMe.mockRejectedValueOnce({
    status: 0,
    code: "NETWORK_ERROR",
    message: "Could not reach the server. Check your connection and try again.",
  });
  const root = renderSheet({ visible: true, currentName: "Kumar", onClose });

  typeName(root, "Kumar S");
  await act(async () => {
    submit(root);
  });

  expect(onClose).not.toHaveBeenCalled();
  let texts = root.findAllByType(Text).map((t) => t.props.children);
  expect(texts).toContain(
    "Could not reach the server. Check your connection and try again."
  );

  // Editing again clears the stale error while the user fixes the input.
  act(() => {
    root.findByType(TextInput).props.onChangeText("Kumar S2");
  });
  texts = root.findAllByType(Text).map((t) => t.props.children);
  expect(texts).not.toContain(
    "Could not reach the server. Check your connection and try again."
  );
});

it("resyncs on reopen but keeps the draft when the profile updates mid-edit", () => {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <EditNameSheet visible={false} currentName="Kumar" onClose={() => {}} />
    );
  });
  const root = renderer.root;

  // Opening prefills with the (possibly changed) server name.
  act(() => {
    renderer.update(
      <EditNameSheet visible currentName="Kumar" onClose={() => {}} />
    );
  });
  expect(root.findByType(TextInput).props.value).toBe("Kumar");

  // The user starts typing...
  typeName(root, "Kumar S");

  // ...and a background profile update lands while the sheet is open: the
  // draft must survive (the resync fires on the open transition only).
  act(() => {
    renderer.update(
      <EditNameSheet visible currentName="Renamed" onClose={() => {}} />
    );
  });
  expect(root.findByType(TextInput).props.value).toBe("Kumar S");

  // Closing and reopening resyncs to the new server name.
  act(() => {
    renderer.update(
      <EditNameSheet visible={false} currentName="Renamed" onClose={() => {}} />
    );
  });
  act(() => {
    renderer.update(
      <EditNameSheet visible currentName="Renamed" onClose={() => {}} />
    );
  });
  expect(root.findByType(TextInput).props.value).toBe("Renamed");
});

it("uses the Button loading state while the PATCH is in flight", async () => {
  const onClose = jest.fn();
  const patchedProfile = { id: "u-1", name: "Kumar S" };
  let resolve!: (value: typeof patchedProfile) => void;
  updateMe.mockImplementationOnce(
    () => new Promise<typeof patchedProfile>((res) => (resolve = res))
  );
  const root = renderSheet({ visible: true, currentName: "Kumar", onClose });

  typeName(root, "Kumar S");
  await act(async () => {
    submit(root);
  });
  expect(findSave(root).props.loading).toBe(true);
  expect(onClose).not.toHaveBeenCalled();

  await act(async () => {
    resolve(patchedProfile);
  });
  expect(findSave(root).props.loading).toBe(false);
  expect(onClose).toHaveBeenCalledTimes(1);
});

/** The one-line reason under Save, or null when no reason is shown. */
function saveHint(root: ReactTestRenderer.ReactTestInstance): string | null {
  const copy = ["Enter your name to save", "Change your name to save"];
  const hit = root
    .findAllByType(Text)
    .map((t) => t.props.children)
    .find((c) => typeof c === "string" && copy.includes(c));
  return typeof hit === "string" ? hit : null;
}

it("says why Save is off when the name is blank, with or without a current name", () => {
  // Brand-new profile: nothing to compare against, so the hint is "enter".
  const fresh = renderSheet({
    visible: true,
    currentName: null,
    onClose: () => {},
  });
  expect(saveHint(fresh)).toBe("Enter your name to save");

  // Existing name, but the user clears the field: still "enter", not "change".
  const cleared = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  typeName(cleared, "");
  expect(saveHint(cleared)).toBe("Enter your name to save");
});

it("treats whitespace-only input as blank, not as a change", () => {
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  typeName(root, "   \t ");
  expect(saveHint(root)).toBe("Enter your name to save");
});

it("says to change the name when the trimmed input equals the current name", () => {
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  expect(saveHint(root)).toBe("Change your name to save");

  // Padding around the same name is still "unchanged" (the server trims).
  typeName(root, "  Kumar  ");
  expect(saveHint(root)).toBe("Change your name to save");
});

it("hides the hint as soon as the name is a real change", () => {
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  typeName(root, "Kumar S");
  expect(saveHint(root)).toBeNull();
  expect(findSave(root).props.disabled).toBe(false);
});

it("hides the hint while the save is in flight", async () => {
  let resolve!: (value: { id: string; name: string }) => void;
  updateMe.mockImplementationOnce(
    () => new Promise<{ id: string; name: string }>((res) => (resolve = res))
  );
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  typeName(root, "Kumar S");
  await act(async () => {
    submit(root);
  });
  expect(saveHint(root)).toBeNull();

  await act(async () => {
    resolve({ id: "u-1", name: "Kumar S" });
  });
});

it("shows the server error instead of the hint when the save fails", async () => {
  updateMe.mockRejectedValueOnce({ message: "Name is too long" });
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });
  typeName(root, "Kumar S");
  await act(async () => {
    submit(root);
  });
  expect(saveHint(root)).toBeNull();
  const texts = root.findAllByType(Text).map((t) => t.props.children);
  expect(texts).toContain("Name is too long");
});

it("does not send the request when Save is pressed on a blank or unchanged name", async () => {
  const root = renderSheet({
    visible: true,
    currentName: "Kumar",
    onClose: () => {},
  });

  typeName(root, "   ");
  await act(async () => {
    submit(root);
  });
  typeName(root, "Kumar");
  await act(async () => {
    submit(root);
  });

  expect(updateMe).not.toHaveBeenCalled();
});

describe("sheet dismissal and presentation guards", () => {
  it("a close request while unchanged calls onClose straight through", () => {
    const onClose = jest.fn();
    const root = renderSheet({
      visible: true,
      currentName: "Kumar",
      onClose,
    });

    act(() => {
      root.findByType(Sheet).props.onClose();
    });

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("blocks every close path while a PATCH is in flight and disables native dismissal", async () => {
    const onClose = jest.fn();
    let resolvePatch!: (profile: unknown) => void;
    updateMe.mockReturnValueOnce(
      new Promise((resolve) => {
        resolvePatch = resolve;
      })
    );
    const root = renderSheet({
      visible: true,
      currentName: "Kumar",
      onClose,
    });
    typeName(root, "Kumar S");

    await act(async () => {
      submit(root);
    });
    const sheet = root.findByType(Sheet);
    expect(sheet.props.dismissible).toBe(false);

    act(() => {
      sheet.props.onClose();
    });
    expect(onClose).not.toHaveBeenCalled();

    await act(async () => {
      resolvePatch({ id: "u-1", name: "Kumar S" });
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(root.findByType(Sheet).props.dismissible).toBe(true);
  });

  it("focuses the name input when the native sheet finishes presenting", () => {
    const focusSpy = jest
      .spyOn(TextInput.prototype as unknown as { focus: () => void }, "focus")
      .mockImplementation(() => {});
    const root = renderSheet({
      visible: true,
      currentName: "Kumar",
      onClose: () => {},
    });

    act(() => {
      root.findByType(Sheet).props.onDidPresent?.();
    });

    expect(focusSpy).toHaveBeenCalledTimes(1);
    focusSpy.mockRestore();
  });
});

describe("error copy robustness", () => {
  it.each([
    ["an empty message", { status: 500, message: "" }],
    ["undefined rejection", undefined],
    ["null rejection", null],
  ])("falls back to generic copy for %s", async (_name, rejection) => {
    const onClose = jest.fn();
    updateMe.mockRejectedValueOnce(rejection);
    const root = renderSheet({ visible: true, currentName: "Kumar", onClose });
    typeName(root, "Kumar S");

    await act(async () => {
      submit(root);
    });

    expect(onClose).not.toHaveBeenCalled();
    const copy = root.findAllByType(Text).map((t) => t.props.children);
    expect(copy).toContain("Something went wrong. Try again.");
  });

  it("can save the first-ever name when the profile has no name yet", async () => {
    const onClose = jest.fn();
    const patched = { id: "u-1", name: "Kumar" };
    updateMe.mockResolvedValueOnce(patched);
    const root = renderSheet({ visible: true, currentName: null, onClose });
    typeName(root, "Kumar");

    await act(async () => {
      submit(root);
    });

    expect(updateMe).toHaveBeenCalledWith({ name: "Kumar" });
    expect(storeProfile).toHaveBeenCalledWith(patched);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
