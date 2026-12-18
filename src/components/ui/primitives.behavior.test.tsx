/**
 * Behaviour probes for the smaller DS primitives — press-feedback handlers,
 * disabled states, photo fallback, measured gradient surface, wheel gestures,
 * picker timers, and the stacked-label time field's clear action.
 */
import React from "react";
import type ReactTestRenderer from "react-test-renderer";
import { act, create } from "react-test-renderer";
import {
  Animated,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import Svg from "react-native-svg";
import { Avatar } from "./Avatar";
import { Button } from "./Button";
import { Card } from "./Card";
import { GradientSurface } from "./GradientSurface";
import { IconButton } from "./IconButton";
import { TimeField } from "./TimeField";
import { TimePickerSheet, toDraft, toHHMM } from "./TimePickerSheet";
import { TimeWheel, WHEEL_ROW_H } from "./TimeWheel";
import { spacing } from "../../theme";

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 0, height: 0 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const mounted: ReactTestRenderer.ReactTestRenderer[] = [];
afterEach(() => {
  for (const renderer of mounted.splice(0)) {
    act(() => renderer.unmount());
  }
});

function render(
  element: React.ReactElement
): ReactTestRenderer.ReactTestRenderer {
  let renderer!: ReactTestRenderer.ReactTestRenderer;
  act(() => {
    renderer = create(element);
  });
  mounted.push(renderer);
  return renderer;
}

function flatStyle(style: unknown): Record<string, unknown> {
  return (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;
}

describe("Card press feedback and holder", () => {
  it("animate the press scale on pressIn/pressOut", () => {
    const timing = jest.spyOn(Animated, "timing");
    const onPress = jest.fn();
    const renderer = render(
      <Card interactive onPress={onPress}>
        Body
      </Card>
    );
    const pressable = renderer.root.findAll(
      (n) =>
        typeof n.props.onPressIn === "function" && n.props.onPress === onPress
    )[0];
    expect(pressable).toBeDefined();
    act(() => {
      pressable.props.onPressIn();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0.99, ["useNativeDriver"]: true })
    );
    act(() => {
      pressable.props.onPressOut();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1 })
    );
    timing.mockRestore();
  });

  it("renders the view prop when there are no children", () => {
    const renderer = render(<Card view={<Text>From view</Text>} />);
    expect(
      renderer.root.findAllByType(Text).map((t) => t.props.children)
    ).toContain("From view");
  });

  it("honours the padding scale and drops the elevation shadow when asked", () => {
    const { root } = { root: render(<Card padding="lg">Content</Card>).root };
    const card = root
      .findAllByType(View)
      .find((v) => flatStyle(v.props.style).borderRadius);
    expect(flatStyle(card!.props.style).padding).toBeGreaterThan(0);

    const flat = render(<Card elevated={false}>Content</Card>).root;
    const plain = flat
      .findAllByType(View)
      .find((v) => flatStyle(v.props.style).borderRadius);
    expect(flatStyle(plain!.props.style).shadowOpacity).toBeUndefined();
  });
});

describe("IconButton", () => {
  it("animates the press scale while enabled", () => {
    const timing = jest.spyOn(Animated, "timing");
    const onPress = jest.fn();
    const renderer = render(
      <IconButton label="Close" onPress={onPress} size="lg" variant="solid">
        <Text>X</Text>
      </IconButton>
    );
    const pressable = renderer.root.findAll(
      (n) =>
        typeof n.props.onPress === "function" &&
        n.props.accessibilityLabel === "Close"
    )[0];
    expect(pressable.props.accessibilityRole).toBe("button");
    act(() => {
      pressable.props.onPressIn();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0.92 })
    );
    act(() => {
      pressable.props.onPressOut();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1 })
    );
    const sizeStyle = flatStyle(pressable.props.style);
    expect(sizeStyle.width).toBe(52);
    expect(sizeStyle.height).toBe(52);
    timing.mockRestore();
  });

  it("disabled drops the press handlers and dims to 45%", () => {
    const renderer = render(
      <IconButton
        label="Close"
        disabled
        onPress={jest.fn()}
        size="sm"
        variant="soft"
      >
        <Text>X</Text>
      </IconButton>
    );
    const pressable = renderer.root.findAll(
      (n) => n.props.accessibilityLabel === "Close" && n.props.disabled === true
    )[0];
    expect(pressable.props.onPressIn).toBeUndefined();
    expect(pressable.props.onPressOut).toBeUndefined();
    expect(flatStyle(pressable.props.style).opacity).toBe(0.45);
    expect(flatStyle(pressable.props.style).width).toBe(36);
  });
});

describe("Button press feedback", () => {
  it("runs the scale animation on pressIn and pressOut", () => {
    const timing = jest.spyOn(Animated, "timing");
    const renderer = render(
      <Button testID="cta" onPress={jest.fn()} shape="pill" fullWidth>
        Save
      </Button>
    );
    const pressable = renderer.root.findAll(
      (n) =>
        n.props.testID === "cta" &&
        typeof n.props.onPress === "function" &&
        typeof n.props.onPressIn === "function"
    )[0];
    act(() => {
      pressable.props.onPressIn();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 0.97 })
    );
    act(() => {
      pressable.props.onPressOut();
    });
    expect(timing).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ toValue: 1 })
    );
    timing.mockRestore();
  });
});

describe("Avatar photo lifecycle", () => {
  it("renders the photo when uri is usable and falls back to initials on load error", () => {
    const renderer = render(
      <Avatar name="Priya Sharma" uri="https://x/p.jpg" />
    );
    const image = renderer.root.findByType(Image);
    expect(image.props.source).toEqual({ uri: "https://x/p.jpg" });
    expect(image.props.accessibilityLabel).toBe("Priya Sharma");

    act(() => {
      image.props.onError();
    });
    expect(renderer.root.findAllByType(Image)).toHaveLength(0);
    expect(
      renderer.root.findAllByType(Text).map((t) => String(t.props.children))
    ).toContain("PS");
  });

  it("a changed uri clears the previous failure and blanks a whitespace-only uri", () => {
    const renderer = render(<Avatar name="Priya" uri="https://x/a.jpg" />);
    act(() => {
      renderer.root.findByType(Image).props.onError();
    });
    expect(renderer.root.findAllByType(Image)).toHaveLength(0);

    act(() => {
      renderer.update(<Avatar name="Priya" uri="https://x/b.jpg" />);
    });
    expect(renderer.root.findByType(Image).props.source).toEqual({
      uri: "https://x/b.jpg",
    });

    act(() => {
      renderer.update(<Avatar name="Priya" uri="   " />);
    });
    expect(renderer.root.findAllByType(Image)).toHaveLength(0);
    expect(
      renderer.root.findAllByType(Text).map((t) => String(t.props.children))
    ).toContain("P");
  });
});

describe("GradientSurface layout", () => {
  it("measures the surface via onLayout and draws the SVG to that size", () => {
    const renderer = render(
      <GradientSurface pattern="festive">
        <Text>child</Text>
      </GradientSurface>
    );
    const surface = renderer.root.findAll(
      (n) => typeof n.props.onLayout === "function"
    )[0];
    act(() => {
      surface.props.onLayout({
        nativeEvent: { layout: { width: 320, height: 180 } },
      });
    });
    const svg = renderer.root.findByType(Svg);
    expect(svg.props.width).toBe(320);
    expect(svg.props.height).toBe(180);
  });

  it("renders each named pattern without throwing", () => {
    for (const pattern of ["pulse", "festive", "map"] as const) {
      expect(() =>
        render(
          <GradientSurface pattern={pattern}>
            <Text>{pattern}</Text>
          </GradientSurface>
        )
      ).not.toThrow();
    }
  });
});

describe("TimeWheel gestures", () => {
  const ITEMS = ["01", "02", "03"];

  it("updates the centre fade while scrolling and pressing a row", () => {
    const onChange = jest.fn();
    const renderer = render(
      <TimeWheel
        label="Hour"
        items={ITEMS}
        index={0}
        onChange={onChange}
        width={72}
      />
    );
    const list = renderer.root.findByType(require("react-native").FlatList);
    const rowOpacity = (label: string) => {
      const row = renderer.root
        .findAll(
          (n) =>
            typeof n.props.onPress === "function" &&
            n.props.accessibilityElementsHidden
        )
        .find((n) => n.findByType(Text).props.children === label);
      expect(row).toBeDefined();
      return flatStyle(row!.findByType(Text).props.style).opacity as number;
    };
    expect(rowOpacity("01")).toBe(1);
    expect(rowOpacity("02")).toBeLessThan(1);
    expect(rowOpacity("03")).toBeLessThan(1);

    // Drive scroll: centre moves from 0 to 2 → the fade follows the centre
    // row (fully opaque) with both neighbours dimmed.
    act(() => {
      list.props.onScroll({
        nativeEvent: { contentOffset: { y: 2 * WHEEL_ROW_H } },
      });
    });
    expect(rowOpacity("03")).toBe(1);
    expect(rowOpacity("02")).toBeLessThan(1);
    expect(rowOpacity("01")).toBeLessThan(rowOpacity("02"));
    const rowPressables = renderer.root
      .findAll(
        (n) =>
          typeof n.props.onPress === "function" &&
          n.props.accessibilityElementsHidden
      )
      .slice(0, 1);
    expect(rowPressables.length).toBeGreaterThan(0);
    expect(() => {
      act(() => {
        rowPressables[0].props.onPress();
      });
    }).not.toThrow();
  });

  it("follows a parent index change by re-centring and scrolling", () => {
    const onChange = jest.fn();
    const renderer = render(
      <TimeWheel
        label="Hour"
        items={ITEMS}
        index={0}
        onChange={onChange}
        width={72}
      />
    );
    expect(() => {
      act(() => {
        renderer.update(
          <TimeWheel
            label="Hour"
            items={ITEMS}
            index={2}
            onChange={onChange}
            width={72}
          />
        );
      });
    }).not.toThrow();
    expect(
      renderer.root.findAll((n) => n.props.accessibilityLabel === "Hour")[0]
        .props.accessibilityValue
    ).toEqual({ text: "03" });
  });
});

describe("TimePickerSheet timer and chip layout", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it("records chip positions from onLayout and scrolls the chip row on open", () => {
    const scrollTo = jest.fn();
    const spy = jest
      .spyOn(
        ScrollView.prototype as unknown as { scrollTo: jest.Mock },
        "scrollTo"
      )
      .mockImplementation(scrollTo);
    const onDone = jest.fn();
    const element = (visible: boolean) => (
      <SafeAreaProvider initialMetrics={SAFE_METRICS}>
        <TimePickerSheet
          visible={visible}
          onClose={jest.fn()}
          title="Start time"
          initial="09:00"
          presets={["09:00", "10:30"]}
          onDone={onDone}
        />
      </SafeAreaProvider>
    );
    let renderer!: ReactTestRenderer.ReactTestRenderer;
    act(() => {
      renderer = create(element(true));
    });
    const chip = renderer.root.findAll(
      (n) =>
        n.props.accessibilityLabel === "Set Start time to 09:00 AM" &&
        typeof n.props.onLayout === "function"
    )[0];
    expect(chip).toBeDefined();
    act(() => {
      chip.props.onLayout({ nativeEvent: { layout: { x: 120 } } });
    });
    // Reopen so the open-scroll measures the chip position recorded above.
    act(() => {
      renderer.update(element(false));
    });
    act(() => {
      renderer.update(element(true));
    });
    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(scrollTo).toHaveBeenCalledWith({
      x: 120 - spacing.s5,
      animated: false,
    });
    spy.mockRestore();
  });

  it("draft conversion round-trips midnight, noon and end-of-day", () => {
    expect(toHHMM(toDraft("00:00"))).toBe("00:00");
    expect(toHHMM(toDraft("12:00"))).toBe("12:00");
    expect(toHHMM(toDraft("23:59"))).toBe("23:59");
  });
});

describe("TimeField stacked-label clear action", () => {
  it("renders the Clear action beside a stacked label and clears the value", () => {
    const onChangeValue = jest.fn();
    const renderer = render(
      <TimeField
        label="Check-out time"
        value="18:00"
        onChangeValue={onChangeValue}
        clearable
        floatingLabel={false}
      />
    );
    const clear = renderer.root.findAll(
      (n) =>
        n.props.accessibilityRole === "button" &&
        n.props.accessibilityLabel === "Clear Check-out time" &&
        typeof n.props.onPress === "function"
    )[0];
    expect(clear).toBeDefined();
    act(() => {
      clear.props.onPress();
    });
    expect(onChangeValue).toHaveBeenCalledWith("");
  });

  it("shows the error border and drops the helper copy when invalid", () => {
    const renderer = render(
      <TimeField
        label="Check-in time"
        value="08:00"
        onChangeValue={jest.fn()}
        error="Too early"
        helper="Pick a time"
      />
    );
    const labels = renderer.root
      .findAllByType(Text)
      .map((t) => String(t.props.children));
    expect(labels).toContain("Too early");
    expect(labels).not.toContain("Pick a time");
  });
});
