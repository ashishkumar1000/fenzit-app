/**
 * AttachmentGrid — the remaining interactive edges beyond the root viewer
 * suite: photo report flow (viewer closes, report sheet opens for the chosen
 * attachment, closing it clears the selection), failed image loads falling
 * back to the refresh placeholder, the optional Re-capture button, and the
 * report affordance being absent without a jobId.
 */
import React from "react";
import {
  act,
  create,
  type ReactTestRenderer,
  type ReactTestRendererJSON,
} from "react-test-renderer";
import { Image } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ReportPhotoSheet } from "../../../components/ReportPhotoSheet";
import { AttachmentGrid } from "./AttachmentGrid";
import type { JobAttachment } from "../../../services";

const SAFE_METRICS = {
  insets: { top: 0, bottom: 34, left: 0, right: 0 },
  frame: { x: 0, y: 0, width: 0, height: 0 },
};

function photo(
  id: string,
  url = `https://r2.example/${id}.jpg`
): JobAttachment {
  return { id, type: "photo", url, createdAt: "2026-09-05T00:01:00.000Z" };
}

function signature(
  url: string | null = "https://r2.example/sig.jpg"
): JobAttachment {
  return {
    id: "sig-1",
    type: "signature",
    url,
    createdAt: "2026-09-05T01:00:00.000Z",
  };
}

const mounted: ReactTestRenderer[] = [];

async function render(props: Parameters<typeof AttachmentGrid>[0]) {
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <AttachmentGrid {...props} />
      </SafeAreaProvider>
    );
  });
  mounted.push(renderer);
  return renderer;
}

afterEach(() => {
  act(() => {
    mounted.splice(0).forEach((renderer) => renderer.unmount());
  });
});

function allText(renderer: ReactTestRenderer): string[] {
  const out: string[] = [];
  const walk = (node: ReactTestRendererJSON | string) => {
    if (!node || typeof node === "string") return;
    if (node.type === "Text") {
      const direct = (node.children ?? []).filter(
        (child): child is string => typeof child === "string"
      );
      if (direct.length) out.push(direct.join(""));
    }
    (node.children ?? []).forEach((child) => {
      if (typeof child !== "string") walk(child);
    });
  };
  const json = renderer.toJSON();
  const roots = Array.isArray(json) ? json : json ? [json] : [];
  roots.forEach((root) => walk(root));
  return out;
}

function imageButtons(renderer: ReactTestRenderer) {
  return renderer.root.findAll(
    (node) =>
      node.props.accessibilityRole === "imagebutton" &&
      typeof node.props.onPress === "function"
  );
}

describe("AttachmentGrid report flow", () => {
  it("closes the viewer, opens the report sheet for that photo, and closes it", async () => {
    const renderer = await render({
      attachments: [photo("p1"), photo("p2"), signature()],
      jobId: "job-1",
    });

    const tile = imageButtons(renderer).find(
      (node) => node.props.accessibilityLabel === "View photo 1 of 3"
    )!;
    await act(async () => {
      tile.props.onPress();
    });

    const report = renderer.root.findByProps({
      testID: "attachment-viewer-report",
    });
    await act(async () => {
      report.props.onPress();
    });

    const sheet = renderer.root.findByType(ReportPhotoSheet);
    expect(sheet.props).toMatchObject({
      visible: true,
      jobId: "job-1",
      attachmentId: "p1",
    });
    expect(allText(renderer)).toContain("Report photo");

    act(() => {
      sheet.props.onClose();
    });
    expect(renderer.root.findByType(ReportPhotoSheet).props.visible).toBe(
      false
    );
    expect(renderer.root.findByType(ReportPhotoSheet).props.attachmentId).toBe(
      null
    );
  });

  it("offers no Report action when no jobId is supplied", async () => {
    const renderer = await render({
      attachments: [photo("p1")],
    });
    const tile = imageButtons(renderer)[0]!;
    await act(async () => {
      tile.props.onPress();
    });
    expect(
      renderer.root.findAll(
        (node) => node.props.testID === "attachment-viewer-report"
      )
    ).toHaveLength(0);
    expect(renderer.root.findAllByType(ReportPhotoSheet)).toHaveLength(0);
  });
});

describe("image failure and re-capture", () => {
  it("replaces a failed photo with the refresh placeholder", async () => {
    const renderer = await render({ attachments: [photo("p1")] });
    const image = renderer.root
      .findAllByType(Image)
      .find((node) => node.props.source?.uri === "https://r2.example/p1.jpg")!;
    expect(image).toBeDefined();

    await act(async () => {
      image.props.onError();
    });
    expect(allText(renderer)).toContain("Tap refresh");
    expect(
      renderer.root
        .findAllByType(Image)
        .some((node) => node.props.source?.uri === "https://r2.example/p1.jpg")
    ).toBe(false);
  });

  it("replaces a failed signature image with the placeholder", async () => {
    const renderer = await render({ attachments: [signature()] });
    const image = renderer.root
      .findAllByType(Image)
      .find((node) => node.props.source?.uri === "https://r2.example/sig.jpg")!;
    expect(image).toBeDefined();

    act(() => {
      image.props.onError();
    });
    expect(allText(renderer)).toContain("Tap refresh");
    expect(imageButtons(renderer)).toHaveLength(0);
  });

  it("shows Re-capture only when the handler is supplied and invokes it", async () => {
    const onRecapture = jest.fn();
    const renderer = await render({
      attachments: [signature()],
      onRecapture,
    });
    const recapture = renderer.root
      .findAll((node) => node.props.children === "Re-capture")
      .find((node) => typeof node.props.onPress === "function")!;
    expect(recapture).toBeDefined();
    act(() => {
      recapture.props.onPress();
    });
    expect(onRecapture).toHaveBeenCalledTimes(1);

    const noHandler = await render({ attachments: [signature()] });
    expect(allText(noHandler)).not.toContain("Re-capture");
  });

  it("renders a placeholder with no tappable signature when the signature URL is null", async () => {
    const renderer = await render({ attachments: [signature(null)] });
    expect(allText(renderer)).toEqual(
      expect.arrayContaining(["Customer signature", "Tap refresh"])
    );
    expect(imageButtons(renderer)).toHaveLength(0);
  });
});
