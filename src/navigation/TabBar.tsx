/**
 * TabBar — custom bottom-tab bar rendered via `tabBar` on the Bottom Tab
 * Navigator, styled with Fenzit tokens (active = primary blue, inactive =
 * muted gray). Built from core RN + Lucide; no extra dependency.
 *
 * Shared by both the owner's `MainTabs` and the technician's `TechnicianTabs`
 * — it's purely a route-name → icon/label renderer, so one component serves
 * both tab groups; `ICONS` just needs an entry per route name used by either.
 *
 * Using a custom `tabBar` (rather than the default + tabBarIcon/tabBarLabel
 * options) keeps every visual value sourced from `@theme`, per the design
 * system's "never hard-code" rule, and matches the existing Button/IconButton
 * press-feedback conventions used elsewhere in the app.
 */
import type { BottomTabBarProps } from "@react-navigation/bottom-tabs";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  CalendarCheck,
  ClipboardList,
  History,
  Home as HomeIcon,
  Sun,
  User,
  UserCog,
  type LucideIcon,
} from "lucide-react-native";
import { colors, fontSize, spacing, weight } from "../theme";

const ICONS: Record<string, LucideIcon> = {
  // Owner tabs (MainTabParamList)
  Home: HomeIcon,
  Jobs: ClipboardList,
  // Labelled "Account" in MainTabs — the route key stays `More`.
  More: UserCog,
  // Technician tabs (TechnicianTabParamList)
  Today: Sun,
  History: History,
  // 15-10 — mounted conditionally by TechnicianTabs (FR-3 access gate).
  // 2026-10 — the owner footer's Attendance tab shares this entry (one
  // per route name serves both tab groups).
  Attendance: CalendarCheck,
  Profile: User,
};

// Small labels sit in a four-up row: cap system font scaling, then shrink a
// little if a long label still does not fit, rather than truncating it.
const LABEL_FONT_CAP = 1.3;

export function TabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  return (
    <SafeAreaView edges={["bottom"]} style={styles.safeArea}>
      <View style={styles.row}>
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const focused = state.index === index;
          const Icon = ICONS[route.name] ?? HomeIcon;
          const label =
            typeof options.tabBarLabel === "string"
              ? options.tabBarLabel
              : route.name;

          const onPress = () => {
            const event = navigation.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          // Standard tab-bar contract: let navigator listeners react to a
          // long press (e.g. tabLongPress options); it never switches tab.
          const onLongPress = () => {
            navigation.emit({ type: "tabLongPress", target: route.key });
          };

          const color = focused ? colors.primary : colors.textMuted;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={focused ? { selected: true } : {}}
              accessibilityLabel={label}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tab}
            >
              <Icon
                size={24}
                color={color}
                strokeWidth={focused ? 2.25 : 1.75}
              />
              <Text
                style={[styles.label, { color }]}
                numberOfLines={1}
                maxFontSizeMultiplier={LABEL_FONT_CAP}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: colors.surfaceCard,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  row: {
    flexDirection: "row",
    paddingTop: spacing.s2,
    paddingBottom: spacing.s1,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingVertical: spacing.s1,
    paddingHorizontal: spacing.s1,
  },
  label: {
    fontSize: fontSize["2xs"],
    fontWeight: weight.medium,
  },
});
