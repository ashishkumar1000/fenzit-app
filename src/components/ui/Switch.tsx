/**
 * Switch — on/off toggle. Use for settings and quick filters.
 *
 * A DESIGNED pill, not the native platform control (which reads as Material
 * on Android): the Stitch "Job settings" sheet's toggle, 2026-12-01. One
 * shared control, so every surface that flips a switch looks the same:
 *
 *   track   51 × 31, radius.stadium, off = grays (borderDefault),
 *           on = colors.primary, colour eased over motion.durationBase;
 *   thumb   27 × 27 white, inset 2, travelling 20dp left↔right;
 *   off     0.6 opacity, no presses.
 *
 * The geometry (51/31/27/2) has no spacing-token equivalent — it is the
 * control's fixed shape, exactly as the native control it replaces had one.
 * Everything else maps to tokens (radius, colors, shadow, motion).
 *
 * Contract is unchanged from the native wrapper: `value`, `onValueChange`,
 * optional inline `label`, `disabled`, `style`. With a label the whole row is
 * the ONE accessible switch and toggles on any tap; without a label the
 * control itself is the accessible switch (its 44dp hit box included). Host
 * rows that own the press keep it purely visual — pass no label and hide it
 * from the a11y tree, as EnrolmentRow does.
 */
import { useEffect, useRef } from "react";
import {
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  colors,
  motion,
  radius,
  shadow,
  spacing,
  touch,
  typography,
} from "../../theme";

export type SwitchProps = {
  value: boolean;
  onValueChange: (value: boolean) => void;
  label?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

// The control's fixed geometry (see the header). 51 − 2×2 − 27 = 20dp travel.
const TRACK_WIDTH = 51;
const TRACK_HEIGHT = 31;
const THUMB_SIZE = 27;
const THUMB_INSET = 2;
const THUMB_TRAVEL = TRACK_WIDTH - THUMB_SIZE - THUMB_INSET * 2;

export function Switch({
  value,
  onValueChange,
  label,
  disabled = false,
  style,
}: SwitchProps) {
  // 0 = off, 1 = on; drives the thumb position AND the track colour.
  const progress = useRef(new Animated.Value(value ? 1 : 0)).current;
  // A switch mounted already-on must be drawn there, not slide in from off.
  const settled = useRef(false);

  useEffect(() => {
    if (!settled.current) {
      settled.current = true;
      progress.setValue(value ? 1 : 0);
      return;
    }
    Animated.timing(progress, {
      toValue: value ? 1 : 0,
      duration: motion.durationBase,
      easing: Easing.bezier(...motion.easeStandard),
      // The track colour is interpolated too, so the JS driver is required.
      useNativeDriver: false,
    }).start();
  }, [progress, value]);

  // A row unmounting mid-flip (sheet closed right after a tap) must not leave
  // its frame timers running.
  useEffect(() => () => progress.stopAnimation(), [progress]);

  const toggle = () => {
    if (disabled) return;
    onValueChange(!value);
  };

  const trackColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.borderDefault, colors.primary],
  });
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, THUMB_TRAVEL],
  });

  const control = (
    <Animated.View
      testID="switch-track"
      style={[styles.track, { backgroundColor: trackColor }]}
    >
      <Animated.View
        testID="switch-thumb"
        style={[styles.thumb, { transform: [{ translateX }] }]}
      />
    </Animated.View>
  );

  if (!label) {
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: value, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={[styles.hit, disabled && styles.disabled, style]}
      >
        {control}
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={toggle}
      style={[styles.row, disabled && styles.disabled, style]}
    >
      {control}
      <Text style={styles.label} maxFontSizeMultiplier={1.6}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 44dp-minimum box around the 51×31 control — the target is the whole box,
  // and the thumb/track are plain views, so they never swallow the press.
  hit: {
    minWidth: touch.min,
    minHeight: touch.min,
    alignItems: "center",
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
    minHeight: touch.min,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: radius.stadium,
    justifyContent: "center",
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    marginLeft: THUMB_INSET,
    borderRadius: radius.stadium,
    backgroundColor: colors.surfaceCard,
    // The mock's 0 2 4 15% thumb lift has no exact token; shadow.sm is the
    // closest (0 1 3 8% + elevation 2) and stays in the system.
    ...shadow.sm,
  },
  label: {
    ...typography.body,
    color: colors.textStrong,
    flexShrink: 1,
  },
  disabled: { opacity: 0.6 },
});
