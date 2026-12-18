/**
 * ConnectionErrorState — the two faces of the state: a failed load (the
 * server did not answer) and a device that is actually offline. Only the
 * second may say "No internet connection", so the copy is pinned here rather
 * than left to a caller to guess.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { Text } from "react-native";
import {
  // @ts-expect-error — mock-only named exports (the root __mocks__ module)
  __setNetInfoState,
  // @ts-expect-error — mock-only named exports
  __resetNetInfoMock,
} from "@react-native-community/netinfo";
import { Button } from "./ui";
import { ConnectionErrorState } from "./ConnectionErrorState";

const offlineState = {
  type: "none",
  isConnected: false,
  isInternetReachable: false,
  details: { isConnectionExpensive: false },
};

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAll((n) => n.type === Text)
    .map((n) => (typeof n.props.children === "string" ? n.props.children : ""))
    .filter(Boolean);
}

async function renderState(
  onRetry: () => void
): Promise<ReactTestRenderer.ReactTestInstance> {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <ConnectionErrorState
        title="We could not load today's details."
        onRetry={onRetry}
      />
    );
  });
  mounted.push(renderer);
  return renderer.root;
}

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  __resetNetInfoMock();
});

describe("ConnectionErrorState", () => {
  it("a failed load names the screen, not the connection", async () => {
    const onRetry = jest.fn();
    const root = await renderState(onRetry);

    expect(texts(root)).toContain("We could not load today's details.");
    expect(texts(root)).toContain(
      "Something went wrong. Please try again in a moment."
    );
    expect(texts(root)).not.toContain("No internet connection");

    act(() => {
      root.findByType(Button).props.onPress();
    });
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('an offline device gets "No internet connection" and the data or Wi-Fi advice', async () => {
    const root = await renderState(jest.fn());
    // The mock only notifies existing listeners, so the device goes offline
    // after the component subscribed — the live transition it will see.
    act(() => {
      __setNetInfoState(offlineState as never);
    });

    expect(texts(root)).toContain("No internet connection");
    expect(texts(root)).toContain(
      "Check your mobile data or Wi-Fi, then try again."
    );
    expect(texts(root)).not.toContain("We could not load today's details.");
  });
});

it('an unknown connectivity answer stays a failed load, never "No internet connection"', async () => {
  const root = await renderState(jest.fn());
  act(() => {
    __setNetInfoState({
      type: "unknown",
      isConnected: null,
      isInternetReachable: null,
      details: null,
    } as never);
  });

  expect(texts(root)).toContain("We could not load today's details.");
  expect(texts(root)).not.toContain("No internet connection");
});

describe("ConnectionErrorState — fetch/listener race", () => {
  const NetInfo = require("@react-native-community/netinfo").default as {
    fetch: () => Promise<unknown>;
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("a fetch that resolves offline shows the offline state", async () => {
    jest.spyOn(NetInfo, "fetch").mockResolvedValueOnce(offlineState);
    const root = await renderState(jest.fn());
    expect(texts(root)).toContain("No internet connection");
  });

  it("a fetch that answers unknown stays a failed load", async () => {
    jest.spyOn(NetInfo, "fetch").mockResolvedValueOnce({
      type: "unknown",
      isConnected: null,
      isInternetReachable: null,
      details: null,
    });
    const root = await renderState(jest.fn());
    expect(texts(root)).toContain("We could not load today's details.");
    expect(texts(root)).not.toContain("No internet connection");
  });

  it("a listener update before the fetch settles wins over the stale fetch answer", async () => {
    let resolveFetch!: (v: unknown) => void;
    jest.spyOn(NetInfo, "fetch").mockReturnValueOnce(
      new Promise((r) => {
        resolveFetch = r;
      })
    );
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(
        <ConnectionErrorState title="Could not load" onRetry={jest.fn()} />
      );
    });
    mounted.push(renderer);

    act(() => {
      __setNetInfoState(offlineState as never);
    });
    expect(texts(renderer.root)).toContain("No internet connection");

    await act(async () => {
      resolveFetch({
        type: "wifi",
        isConnected: true,
        isInternetReachable: true,
        details: null,
      });
      await Promise.resolve();
    });
    // The stale online fetch must not flip the card back to the failed-load title.
    expect(texts(renderer.root)).toContain("No internet connection");
    expect(texts(renderer.root)).not.toContain("Could not load");
  });
});
