/**
 * useAvatarUpload — the photo change flow behind Edit profile.
 *
 * The hook's upload callback is internal; every real entry point is either
 * the photo-source alert (`changePhoto` → `showPhotoSourceAlert`) or the
 * front-camera override (`onTakePhoto` → `takePhoto`). These tests drive
 * those boundaries the way the picker does and pin the contract:
 *   - only JPG/PNG up to 2 MB reach the network;
 *   - an unknown size (0) is sent as 1 byte so the server can measure it;
 *   - presign → PUT → confirm → store, in that order;
 *   - server messages show as-is, everything else gets generic copy;
 *   - a concurrent reset (logout) discards the late response and its error.
 */
import type ReactTestRenderer from "react-test-renderer";
import React from "react";
import { act, create } from "react-test-renderer";

jest.mock("../../services", () => ({
  usersApi: {
    requestAvatarUpload: jest.fn(),
    confirmAvatar: jest.fn(),
  },
}));

let mockEpoch = 0;
jest.mock("../../services/resetRegistry", () => ({
  currentResetEpoch: () => mockEpoch,
}));

jest.mock("../../utils/r2Upload", () => ({
  putToPresignedUrl: jest.fn(),
}));

jest.mock("../technicianApp/photoPicker", () => ({
  showPhotoSourceAlert: jest.fn(),
  takePhoto: jest.fn(),
}));

jest.mock("../profile", () => ({
  setProfileFromServer: jest.fn(),
}));

import { usersApi } from "../../services";
import { putToPresignedUrl } from "../../utils/r2Upload";
import {
  showPhotoSourceAlert,
  takePhoto,
  type PickOutcome,
} from "../technicianApp/photoPicker";
import { setProfileFromServer } from "../profile";
import { AVATAR_MAX_BYTES, AVATAR_MAX_DIMENSION } from "./profileDraft";
import { useAvatarUpload } from "./useAvatarUpload";

const requestUpload = usersApi.requestAvatarUpload as jest.Mock;
const confirmAvatar = usersApi.confirmAvatar as jest.Mock;
const putMock = putToPresignedUrl as jest.Mock;
const alertMock = showPhotoSourceAlert as jest.Mock;
const takePhotoMock = takePhoto as jest.Mock;
const storeProfile = setProfileFromServer as jest.Mock;

type Hook = ReturnType<typeof useAvatarUpload>;
let hook: Hook;
let renderer: ReactTestRenderer.ReactTestRenderer | null = null;

function Probe() {
  hook = useAvatarUpload();
  return null;
}

function mount() {
  act(() => {
    renderer = create(<Probe />);
  });
}

function unmount() {
  if (renderer) {
    act(() => renderer!.unmount());
    renderer = null;
  }
}

/** Triggers changePhoto and returns the callbacks the alert was handed. */
function openPicker() {
  act(() => {
    hook.changePhoto();
  });
  const [remaining, onPicked, options] = alertMock.mock.calls.at(-1)!;
  return {
    remaining,
    onPicked: onPicked as (outcome: PickOutcome) => void,
    options: options as {
      maxDimension: number;
      onTakePhoto: () => void;
    },
  };
}

function pick(file: {
  fileUri: string;
  filename: string;
  mimeType: string;
  fileSize: number;
}) {
  const { onPicked } = openPicker();
  act(() => {
    onPicked({ files: [file] });
  });
}

const FILE = {
  fileUri: "file:///tmp/photo.jpg",
  filename: "photo.jpg",
  mimeType: "image/jpeg",
  fileSize: 1234,
};

const TICKET = {
  uploadUrl: "https://r2.example/put?sign=abc",
  key: "avatars/user-1/photo.jpg",
  maxBytes: 2 * 1024 * 1024,
};

function happyPathMocks(profile = { id: "u-1", avatarUrl: "https://cdn/a" }) {
  requestUpload.mockResolvedValueOnce(TICKET);
  putMock.mockResolvedValueOnce(FILE.fileSize);
  confirmAvatar.mockResolvedValueOnce(profile);
  return profile;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockEpoch = 0;
});

afterEach(() => {
  unmount();
});

describe("client-side gates before upload", () => {
  it.each(["image/gif", "image/heic", "image/webp", "application/pdf", ""])(
    "rejects %p with the JPG/PNG message and never touches the network",
    async (mimeType) => {
      mount();
      pick({ ...FILE, mimeType });
      await act(async () => {});

      expect(hook.error).toBe("Use a JPG or PNG photo.");
      expect(requestUpload).not.toHaveBeenCalled();
      expect(putMock).not.toHaveBeenCalled();
      expect(confirmAvatar).not.toHaveBeenCalled();
      expect(hook.busy).toBe(false);
    }
  );

  it("rejects a file one byte over 2 MB and keeps the message local", async () => {
    mount();
    pick({ ...FILE, fileSize: AVATAR_MAX_BYTES + 1 });
    await act(async () => {});

    expect(hook.error).toBe(
      "Photo must be 2 MB or smaller. Try a smaller photo."
    );
    expect(requestUpload).not.toHaveBeenCalled();
  });

  it("accepts a file at exactly 2 MB", async () => {
    mount();
    happyPathMocks();
    pick({ ...FILE, fileSize: AVATAR_MAX_BYTES });
    await act(async () => {});

    expect(requestUpload).toHaveBeenCalledWith({
      mimeType: "image/jpeg",
      sizeBytes: AVATAR_MAX_BYTES,
    });
    expect(hook.error).toBe("");
  });
});

describe("the upload flow", () => {
  it("signs, puts, confirms and stores the fresh profile", async () => {
    mount();
    const profile = happyPathMocks();
    pick(FILE);
    expect(hook.busy).toBe(true);

    await act(async () => {});

    expect(requestUpload).toHaveBeenCalledWith({
      mimeType: "image/jpeg",
      sizeBytes: FILE.fileSize,
    });
    expect(putMock).toHaveBeenCalledWith(
      TICKET.uploadUrl,
      FILE.fileUri,
      "image/jpeg",
      TICKET.maxBytes
    );
    expect(confirmAvatar).toHaveBeenCalledWith({ key: TICKET.key });
    expect(storeProfile).toHaveBeenCalledWith(profile);
    expect(hook.busy).toBe(false);
    expect(hook.error).toBe("");
  });

  it.each(["image/jpeg", "image/png"])("accepts %s", async (mimeType) => {
    mount();
    happyPathMocks();
    pick({ ...FILE, mimeType });
    await act(async () => {});

    expect(requestUpload).toHaveBeenCalledWith({
      mimeType,
      sizeBytes: FILE.fileSize,
    });
  });

  it("sends unknown size (0) as 1 byte so the server measures the real file", async () => {
    mount();
    happyPathMocks();
    pick({ ...FILE, fileSize: 0 });
    await act(async () => {});

    expect(requestUpload).toHaveBeenCalledWith({
      mimeType: "image/jpeg",
      sizeBytes: 1,
    });
  });

  it("stays busy until all three network steps settle", async () => {
    mount();
    const ticket = deferred<typeof TICKET>();
    const put = deferred<number>();
    const confirm = deferred<{ id: string }>();
    requestUpload.mockReturnValueOnce(ticket.promise);
    putMock.mockReturnValueOnce(put.promise);
    confirmAvatar.mockReturnValueOnce(confirm.promise);

    pick(FILE);
    await act(async () => {});
    expect(hook.busy).toBe(true);

    await act(async () => {
      ticket.resolve(TICKET);
    });
    expect(hook.busy).toBe(true);
    expect(putMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      put.resolve(FILE.fileSize);
    });
    expect(hook.busy).toBe(true);
    expect(confirmAvatar).toHaveBeenCalledTimes(1);

    await act(async () => {
      confirm.resolve({ id: "u-1" });
    });
    expect(hook.busy).toBe(false);
    expect(storeProfile).toHaveBeenCalledTimes(1);
  });

  it("a new attempt clears a previous local validation error", async () => {
    mount();
    pick({ ...FILE, mimeType: "image/gif" });
    await act(async () => {});
    expect(hook.error).toBe("Use a JPG or PNG photo.");

    happyPathMocks();
    pick(FILE);
    expect(hook.error).toBe("");
    await act(async () => {});
    expect(hook.error).toBe("");
  });
});

describe("failure copy", () => {
  it("shows a server message with a numeric status as-is", async () => {
    mount();
    requestUpload.mockRejectedValueOnce({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Photo is too blurry. Try a sharper one.",
    });
    pick(FILE);
    await act(async () => {});

    expect(hook.error).toBe("Photo is too blurry. Try a sharper one.");
    expect(storeProfile).not.toHaveBeenCalled();
    expect(hook.busy).toBe(false);
  });

  it.each([
    ["a plain Error", new Error("network down")],
    ["null", null],
    ["undefined", undefined],
    ["a string", "boom"],
    ["a status that is not a number", { status: "500", message: "raw" }],
    ["a message without a status", { message: "raw" }],
    ["a numeric status with an empty message", { status: 500, message: "" }],
  ])("falls back to generic copy for %s", async (_name, rejection) => {
    mount();
    requestUpload.mockRejectedValueOnce(rejection);
    pick(FILE);
    await act(async () => {});

    expect(hook.error).toBe("Could not save your photo. Try again.");
    expect(storeProfile).not.toHaveBeenCalled();
    expect(hook.busy).toBe(false);
  });

  it("does not store the profile when the confirm call fails", async () => {
    mount();
    requestUpload.mockResolvedValueOnce(TICKET);
    putMock.mockResolvedValueOnce(FILE.fileSize);
    confirmAvatar.mockRejectedValueOnce({
      status: 422,
      message: "That image is not allowed.",
    });
    pick(FILE);
    await act(async () => {});

    expect(hook.error).toBe("That image is not allowed.");
    expect(storeProfile).not.toHaveBeenCalled();
  });

  it("does not confirm when the PUT to storage fails", async () => {
    mount();
    requestUpload.mockResolvedValueOnce(TICKET);
    putMock.mockRejectedValueOnce(new Error("R2 PUT failed: 403"));
    pick(FILE);
    await act(async () => {});

    expect(confirmAvatar).not.toHaveBeenCalled();
    expect(hook.error).toBe("Could not save your photo. Try again.");
    expect(hook.busy).toBe(false);
  });
});

describe("logout / reset races", () => {
  it("discards a success that lands after the session reset", async () => {
    mount();
    const ticket = deferred<typeof TICKET>();
    requestUpload.mockReturnValueOnce(ticket.promise);
    putMock.mockResolvedValueOnce(FILE.fileSize);
    confirmAvatar.mockResolvedValueOnce({ id: "u-1" });
    pick(FILE);

    mockEpoch = 1;
    await act(async () => {
      ticket.resolve(TICKET);
    });

    expect(storeProfile).not.toHaveBeenCalled();
    expect(hook.error).toBe("");
    expect(hook.busy).toBe(false);
  });

  it("does not surface an error that lands after the session reset", async () => {
    mount();
    const ticket = deferred<typeof TICKET>();
    requestUpload.mockReturnValueOnce(ticket.promise);
    pick(FILE);

    mockEpoch = 1;
    await act(async () => {
      ticket.reject({ status: 500, message: "Server exploded" });
    });

    expect(hook.error).toBe("");
    expect(hook.busy).toBe(false);
  });
});

describe("picker and camera wiring", () => {
  it("asks for one photo, downscaled to 512 px, with a front-camera take-photo path", () => {
    mount();
    const { remaining, options } = openPicker();

    expect(remaining).toBe(1);
    expect(options.maxDimension).toBe(AVATAR_MAX_DIMENSION);

    options.onTakePhoto();
    expect(takePhotoMock).toHaveBeenCalledTimes(1);
    expect(takePhotoMock.mock.calls[0][1]).toBe(AVATAR_MAX_DIMENSION);
    expect(takePhotoMock.mock.calls[0][2]).toBe("front");
    expect(typeof takePhotoMock.mock.calls[0][0]).toBe("function");
  });

  it("an outcome with an error shows it and starts no upload", async () => {
    mount();
    const { onPicked } = openPicker();
    act(() => {
      onPicked({
        files: [],
        error: "Camera permission is needed to take photos",
      });
    });
    await act(async () => {});

    expect(hook.error).toBe("Camera permission is needed to take photos");
    expect(requestUpload).not.toHaveBeenCalled();
    expect(hook.busy).toBe(false);
  });

  it("a cancelled pick (no files, no error) is a silent no-op", async () => {
    mount();
    const { onPicked } = openPicker();
    act(() => {
      onPicked({ files: [] });
    });
    await act(async () => {});

    expect(hook.error).toBe("");
    expect(hook.busy).toBe(false);
    expect(requestUpload).not.toHaveBeenCalled();
  });

  it("the take-photo callback's picked file runs the same upload", async () => {
    mount();
    happyPathMocks();
    openPicker().options.onTakePhoto();
    const onPicked = takePhotoMock.mock.calls[0][0] as (
      outcome: PickOutcome
    ) => void;

    act(() => {
      onPicked({ files: [FILE] });
    });
    await act(async () => {});

    expect(requestUpload).toHaveBeenCalledTimes(1);
    expect(storeProfile).toHaveBeenCalledTimes(1);
  });
});
