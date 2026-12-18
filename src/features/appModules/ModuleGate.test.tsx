/**
 * ModuleGate — the route guard for the employee-app components
 * (SPEC-employee-app-visibility). A direct link, a notification tap or a card
 * left open all meet the same rule: an unavailable component's screen never
 * opens. The gate must also wait for the truth on a cold start rather than
 * flash a refusal, and the blocked screen must never name the setting (the
 * person cannot act on their owner's choice).
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import { ActivityIndicator, Text } from "react-native";
import { ModuleGate } from "./ModuleGate";
import {
  resetAppModulesStoreForTests,
  seedModulesFromProfile,
} from "./visibilityStore";

const mockGoBack = jest.fn();

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ goBack: mockGoBack }),
}));

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];

async function render(module: "payslips" | "create_jobs") {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <ModuleGate module={module}>
        <Text>the real screen</Text>
      </ModuleGate>
    );
  });
  mounted.push(renderer);
  return renderer.root;
}

function texts(root: ReactTestRenderer.ReactTestInstance): string[] {
  return root
    .findAll((n) => n.type === Text)
    .map((n) => n.props.children)
    .filter((child): child is string => typeof child === "string");
}

afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => {
      renderer.unmount();
    });
  }
  resetAppModulesStoreForTests();
  mockGoBack.mockReset();
});

describe("ModuleGate", () => {
  it("waits on the loader while the map is unknown — no refusal flash, but a way out", async () => {
    const root = await render("payslips");

    expect(root.findAllByType(ActivityIndicator)).toHaveLength(1);
    expect(texts(root)).toContain("Loading");
    expect(texts(root)).not.toContain("the real screen");
    expect(texts(root)).not.toContain("Not available");

    // A cold offline start never seeds the map: the wait state must not trap
    // the person on a spinner.
    const back = root
      .findAll(
        (n) =>
          typeof n.type === "function" &&
          typeof n.props.onPress === "function" &&
          (n.props.accessibilityLabel === "Go back" ||
            n.props.label === "Go back")
      )
      .at(0);
    act(() => {
      back?.props.onPress();
    });
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it("renders the screen when the component is on", async () => {
    seedModulesFromProfile({ appModules: { payslips: true } });
    const root = await render("payslips");

    expect(texts(root)).toContain("the real screen");
    expect(root.findAllByType(ActivityIndicator)).toHaveLength(0);
  });

  it("blocks the screen when the component is off, without naming it", async () => {
    seedModulesFromProfile({ appModules: { payslips: false } });
    const root = await render("payslips");

    const copy = texts(root);
    expect(copy).toContain("Not available");
    expect(copy).toContain("This screen is not available right now.");
    expect(copy).toContain("Go back and try another option.");
    expect(copy).not.toContain("the real screen");
    // The setting's name never reaches the person.
    expect(copy.join(" ")).not.toMatch(/payslip/i);
  });

  it("a default-off component stays blocked until an override turns it on", async () => {
    // No appModules mirror and no legacy flag: create_jobs keeps its
    // catalog default (off).
    seedModulesFromProfile({});
    const blocked = await render("create_jobs");
    expect(texts(blocked)).not.toContain("the real screen");
    expect(texts(blocked)).toContain("Not available");

    resetAppModulesStoreForTests();
    seedModulesFromProfile({ appModules: { create_jobs: true } });
    const allowed = await render("create_jobs");
    expect(texts(allowed)).toContain("the real screen");
  });

  it("Go back leaves the blocked screen", async () => {
    seedModulesFromProfile({ appModules: { payslips: false } });
    const root = await render("payslips");

    const goBackCta = root
      .findAll((n) => typeof n.type === "function" && n.props.onPress)
      .find((n) => texts(n).includes("Go back"));
    act(() => {
      goBackCta?.props.onPress();
    });

    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});
