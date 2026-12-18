/**
 * ReportPhotoSheet — the report-a-photo form: a report always needs a reason,
 * an optional note (trimmed, omitted when blank), never double-submits while
 * in flight, maps each API failure to fixed plain-English copy (server
 * wording is never shown), and starts blank on every open.
 */
jest.mock("../services/resources/attachments", () => ({
  attachmentService: { reportPhoto: jest.fn() },
}));

import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { TextInput } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { attachmentService } from "../services/resources/attachments";
import { FALLBACK_ERROR_MESSAGE } from "../services/api/apiError";
import { Button, InlineError, InlineNotice, Sheet } from "./ui";
import { ReportPhotoSheet } from "./ReportPhotoSheet";

const reportPhoto = attachmentService.reportPhoto as jest.Mock;

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

type Props = React.ComponentProps<typeof ReportPhotoSheet>;

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

function render(props: Partial<Props> = {}) {
  const onClose = jest.fn();
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ReportPhotoSheet
          visible
          jobId="job-1"
          attachmentId="att-1"
          onClose={onClose}
          {...props}
        />
      </SafeAreaProvider>
    );
  });
  mounted.push(renderer);
  return { root: renderer.root, onClose, renderer };
}

function reasonRadio(root: ReactTestRenderer.ReactTestInstance, label: string) {
  return root.findAll(
    (n) =>
      n.props.accessibilityRole === "radio" &&
      typeof n.props.onPress === "function" &&
      n.findAll((child) => child.props?.children === label).length > 0
  )[0];
}

function sendButton(root: ReactTestRenderer.ReactTestInstance) {
  return root
    .findAllByType(Button)
    .find((b) => b.props.children === "Send report")!;
}

function doneButton(root: ReactTestRenderer.ReactTestInstance) {
  return root.findAllByType(Button).find((b) => b.props.children === "Done")!;
}

function noteInput(root: ReactTestRenderer.ReactTestInstance) {
  return root
    .findAllByType(TextInput)
    .find((i) => i.props.placeholder === "What should we look at?")!;
}

beforeEach(() => {
  jest.clearAllMocks();
  reportPhoto.mockResolvedValue({ id: "r1" });
});

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

describe("ReportPhotoSheet — choosing a reason", () => {
  it("cannot send before a reason is picked", () => {
    const { root } = render();
    expect(sendButton(root).props.disabled).toBe(true);
    expect(reportPhoto).not.toHaveBeenCalled();
  });

  it("picking a reason enables Send and marks that radio checked", () => {
    const { root } = render();
    const spam = reasonRadio(root, "Spam or unrelated photo");
    act(() => {
      spam.props.onPress();
    });
    expect(sendButton(root).props.disabled).toBe(false);
    expect(
      reasonRadio(root, "Spam or unrelated photo").props.accessibilityState
        .checked
    ).toBe(true);
    expect(
      reasonRadio(root, "Inappropriate content").props.accessibilityState
        .checked
    ).toBe(false);
  });

  it("switching the reason replaces the previous check", () => {
    const { root } = render();
    act(() => {
      reasonRadio(root, "Harassment or abuse").props.onPress();
    });
    act(() => {
      reasonRadio(root, "Inappropriate content").props.onPress();
    });
    expect(
      reasonRadio(root, "Harassment or abuse").props.accessibilityState.checked
    ).toBe(false);
    expect(
      reasonRadio(root, "Inappropriate content").props.accessibilityState
        .checked
    ).toBe(true);
  });
});

describe("ReportPhotoSheet — submitting", () => {
  it("sends the chosen reason and trimmed note", async () => {
    const { root } = render();
    act(() => {
      reasonRadio(root, "Inappropriate content").props.onPress();
    });
    act(() => {
      noteInput(root).props.onChangeText("  not a job photo  ");
    });
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(reportPhoto).toHaveBeenCalledWith(
      "job-1",
      "att-1",
      "inappropriate",
      "not a job photo"
    );
  });

  it("omits the optional note when it is blank or whitespace", async () => {
    const { root } = render();
    act(() => {
      reasonRadio(root, "Spam or unrelated photo").props.onPress();
    });
    act(() => {
      noteInput(root).props.onChangeText("   ");
    });
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(reportPhoto).toHaveBeenCalledWith(
      "job-1",
      "att-1",
      "spam",
      undefined
    );
  });

  it("does nothing when there is no selected photo", async () => {
    const { root } = render({ attachmentId: null });
    act(() => {
      reasonRadio(root, "Spam or unrelated photo").props.onPress();
    });
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(reportPhoto).not.toHaveBeenCalled();
  });

  it("blocks a second tap while the first report is in flight and locks the sheet", async () => {
    let resolve!: (v: unknown) => void;
    reportPhoto.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    const { root } = render();
    act(() => {
      reasonRadio(root, "Spam or unrelated photo").props.onPress();
    });
    act(() => {
      void sendButton(root).props.onPress();
    });
    expect(sendButton(root).props.loading).toBe(true);
    expect(root.findByType(Sheet).props.dismissible).toBe(false);

    // A second tap while in flight must not fire another POST.
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(reportPhoto).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolve({ id: "r1" });
    });
    // Once the report resolves the in-flight lock releases: the sheet is
    // dismissible again and the success copy replaces the form.
    expect(root.findByType(Sheet).props.dismissible).toBe(true);
    expect(root.findByType(InlineNotice).props.message).toBe(
      "Thanks. We will review this photo."
    );
  });

  it("shows success copy and Done closes the sheet", async () => {
    const { root, onClose, renderer } = render();
    act(() => {
      reasonRadio(root, "Spam or unrelated photo").props.onPress();
    });
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(
      renderer.root.findAll(
        (n) => n.props?.message === "Thanks. We will review this photo."
      ).length
    ).toBeGreaterThan(0);
    act(() => {
      doneButton(root).props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("ReportPhotoSheet — error copy", () => {
  const cases: Array<[number, string]> = [
    [
      0,
      "No connection or the request timed out. Check your network and try again.",
    ],
    [404, "This photo is no longer available. Go back to the job and refresh."],
    [403, "This photo can't be reported from this account."],
    [422, "Check the reason and note, then try again."],
    [500, FALLBACK_ERROR_MESSAGE],
  ];

  it.each(cases)(
    "maps status %i to fixed plain-English copy",
    async (status, expected) => {
      reportPhoto.mockRejectedValueOnce({ status, message: "raw server text" });
      const { root } = render();
      act(() => {
        reasonRadio(root, "Spam or unrelated photo").props.onPress();
      });
      await act(async () => {
        await sendButton(root).props.onPress();
      });
      expect(root.findByType(InlineError).props.message).toBe(expected);
      expect(sendButton(root).props.disabled).toBe(false);
    }
  );

  it("starts a blank form on every open (stale error/note/reason gone)", async () => {
    reportPhoto.mockRejectedValueOnce({ status: 422 });
    const { root, renderer } = render();
    act(() => {
      reasonRadio(root, "Spam or unrelated photo").props.onPress();
    });
    act(() => {
      noteInput(root).props.onChangeText("secret note");
    });
    await act(async () => {
      await sendButton(root).props.onPress();
    });
    expect(root.findAllByType(InlineError)).toHaveLength(1);

    const onClose = jest.fn();
    act(() => {
      renderer.update(
        <SafeAreaProvider initialMetrics={SAFE_METRICS}>
          <ReportPhotoSheet
            visible
            jobId="job-1"
            attachmentId="att-2"
            onClose={onClose}
          />
        </SafeAreaProvider>
      );
    });
    expect(root.findAllByType(InlineError)).toHaveLength(0);
    expect(noteInput(root).props.value).toBe("");
    expect(sendButton(root).props.disabled).toBe(true);
  });

  it("resets the form when closed and reopened for the same attachment", async () => {
    reportPhoto.mockRejectedValueOnce({ status: 422 });
    const onClose = jest.fn();
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    const element = (visible: boolean) => (
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <ReportPhotoSheet
          visible={visible}
          jobId="job-1"
          attachmentId="att-1"
          onClose={onClose}
        />
      </SafeAreaProvider>
    );
    act(() => {
      renderer = create(element(true));
    });
    mounted.push(renderer);
    const root = () => renderer.root;

    act(() => {
      reasonRadio(root(), "Spam or unrelated photo").props.onPress();
    });
    act(() => {
      noteInput(root()).props.onChangeText("secret note");
    });
    await act(async () => {
      await sendButton(root()).props.onPress();
    });
    expect(root().findAllByType(InlineError)).toHaveLength(1);

    act(() => {
      renderer.update(element(false));
    });
    act(() => {
      renderer.update(element(true));
    });
    expect(root().findAllByType(InlineError)).toHaveLength(0);
    expect(noteInput(root()).props.value).toBe("");
    expect(sendButton(root()).props.disabled).toBe(true);
    expect(
      reasonRadio(root(), "Spam or unrelated photo").props.accessibilityState
        .checked
    ).toBe(false);
  });
});
