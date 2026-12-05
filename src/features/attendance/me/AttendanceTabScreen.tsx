/**
 * AttendanceTabScreen — the technician Attendance tab's single route
 * (Story 15-10): it routes on the access store's state (AD-17/FR-3) and
 * hosts the FR-4 intro gate.
 *
 *   unknown      → a tab-shaped shimmer (the tab itself is hidden in this
 *                  state; this body is the defensive in-between frame).
 *   none         → nothing (the tab cannot normally be focused in this
 *                  state — FR-3: no attendance UI anywhere).
 *   active       → apply banner + summary card + My month banner + Leave
 *                  history (the punch section moved to the Today tab,
 *                  20-3; redesigned 2026-10: My month is a NAV banner that
 *                  pushes the full-screen AttendanceMyMonth — the month
 *                  grid no longer renders inline; the header always reads
 *                  "Attendance", never bare "Today", per the UX
 *                  naming-collision rule).
 *   upcoming     → "Attendance starts on {date}" + summary + Leave (the
 *                  apply row stays the entry here); no check-in control
 *                  (absent, not disabled) and NO My month (an all-zero
 *                  render would read "counted, worked nothing" — absent,
 *                  not disabled).
 *   history_only → the dated ended note (19-6) + the My month banner
 *                  (2026-10: pushes the full screen; the section no
 *                  longer renders inline) + the Leave history (Apply row
 *                  absent — the Apply banner is absent here too).
 *
 * Section mounting stays INSIDE each posture branch — an active↔
 * history_only flip REMOUNTS them (fresh bootstrap), deliberately.
 *
 * Focus refetches access (min-gap shared with the store) so a state flip
 * (upcoming → active, tracked → disabled) lands without a restart. If a
 * refresh returns `none` while THIS tab is focused, the app navigates back
 * to `Today` in the same update — unmounting the focused tab screen must
 * never strand the user on a blank content area (spec finding #9).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  useFocusEffect,
  type CompositeScreenProps,
} from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { CalendarDays, CalendarPlus } from "lucide-react-native";
import { Button, Skeleton } from "../../../components/ui";
import { colors, fontSize, spacing, typography } from "../../../theme";
import { formatLongDate } from "../../../utils";
import { BannerCard } from "./BannerCard";
import {
  formatTodaySubtitle,
  formatStartsOnCopy,
  monthChipName,
  shouldShowIntro,
} from "./attendanceMeModel";
import {
  refreshAttendanceAccessNow,
  refreshAttendanceAccessOnFocus,
  useAttendanceAccess,
} from "./attendanceAccessStore";
import { useAttendanceSummary } from "./useAttendanceSummary";
import { AttendanceSummaryView } from "./AttendanceSummaryView";
import { AttendanceLeaveSection } from "./AttendanceLeaveSection";
import {
  AttendanceAccessUnavailable,
  AttendanceNotSetUp,
  useAccessStuck,
} from "./AttendanceAccessStates";
import { PunchSection } from "../today/PunchSection";
import ScreenHeader from "../offices/ScreenHeader";
import { useModuleVisible } from "../../appModules";
import type { TechnicianTabParamList } from "../../../navigation/types";
import type { TechnicianRootStackParamList } from "../../../navigation/types";

type TabsProps = BottomTabScreenProps<TechnicianTabParamList, "Attendance">;
type Props = CompositeScreenProps<
  TabsProps,
  NativeStackScreenProps<TechnicianRootStackParamList>
> & {
  /**
   * Plan 28-20: an admin/viewer reaches their own attendance from the Account
   * tab as a pushed screen (`MyAttendance`), not as a tab. Hosted that way it
   * gets a Back header and the check-in/out block (an employee's lives on the
   * Today tab), and it leaves via goBack instead of the technician Today tab.
   */
  stackHosted?: boolean;
};

export default function AttendanceTabScreen({
  navigation,
  stackHosted = false,
}: Props) {
  const { status, access } = useAttendanceAccess();
  const accessState = access?.attendanceAccess ?? null;
  const [accessStuck, restartStuckTimer] = useAccessStuck(
    stackHosted && (status === "unknown" || accessState === null)
  );
  const retryAccess = () => {
    restartStuckTimer();
    refreshAttendanceAccessNow();
  };
  const summaryEnabled = accessState === "active" || accessState === "upcoming";
  const {
    state: summaryState,
    refresh: refreshSummary,
    refreshNow: refreshSummaryNow,
  } = useAttendanceSummary(summaryEnabled);

  // Focus: the store's min-gap decides whether a refetch actually fires.
  useFocusEffect(
    useCallback(() => {
      refreshAttendanceAccessOnFocus();
      return undefined;
    }, [])
  );

  // FR-4 intro gate: active/upcoming and never onboarded → the intro pushes
  // once per TAB ENTRY. "Not now" records nothing, so `shouldShowIntro`
  // stays true — the latch below is what lets the user browse after
  // dismissing: it latches on push and resets only when the TABS navigator
  // state moves off Attendance. That event arrives on the screen's OWN
  // navigation object (a tab screen sees its navigator's state changes);
  // `getParent()` is the ROOT stack here — listening there would see the
  // intro's own push/pop and reset the latch mid-flow, looping "Not now"
  // (BMAD-review HIGH, probe-verified against v7; device-found class).
  const introLatch = useRef(false);
  useEffect(() => {
    // A pushed host's own stack changes when the intro opens — resetting the
    // latch there would re-open the intro on return. The latch dies with the
    // screen instead.
    if (stackHosted) return undefined;
    return navigation.addListener("state", (e) => {
      const current = e.data.state.routes[e.data.state.index].name;
      if (current !== "Attendance") {
        introLatch.current = false;
      }
    });
  }, [navigation, stackHosted]);

  const accessRef = useRef(access);
  accessRef.current = access;
  useFocusEffect(
    useCallback(() => {
      if (shouldShowIntro(accessRef.current) && !introLatch.current) {
        introLatch.current = true;
        navigation.navigate("AttendanceIntro");
      }
    }, [navigation])
  );

  /** The upcoming screen's early-onboarding CTA — same push, same latch. */
  const openIntro = useCallback(() => {
    introLatch.current = true;
    navigation.navigate("AttendanceIntro");
  }, [navigation]);

  // 17-5 — the Leave section's entry row. `today` is the server's date
  // from the loaded summary (active only — the wire carries no today in
  // the upcoming state), null upstream; the form never derives it.
  const summaryToday = summaryState.summary?.today?.date ?? null;
  const openLeave = useCallback(() => {
    navigation.navigate("LeaveApply", { today: summaryToday });
  }, [navigation, summaryToday]);

  // 19-6 — the check-in BRIDGE's fingerprint: today's date plus the
  // record's instants. A check-in/out mutates the record (the summary
  // refetch lands), and this string changing is the month view's cue to
  // refresh the pane's day map — without it, today's cell reads "Not
  // tracked" seconds after the card above says "Checked in". It now
  // travels INTO the pushed My month screen as a route param (2026-10).
  const todaySignal = summaryState.summary?.today
    ? `${summaryState.summary.today.date}|${summaryState.summary.todayRecord?.checkinAt ?? ""}|${summaryState.summary.todayRecord?.checkoutAt ?? ""}`
    : null;

  /** The My month banner's push — the posture pieces snapshot per push. */
  const openMyMonth = useCallback(() => {
    navigation.navigate("AttendanceMyMonth", {
      attendanceEndedOn: access?.attendanceEndedOn ?? null,
      historyOnly: accessState === "history_only",
      todaySignal: accessState === "active" ? todaySignal : null,
    });
  }, [navigation, access, accessState, todaySignal]);

  // A refresh that returns `none` while this tab is focused strands the
  // content area when the tab bar removes the screen — leave for Today
  // in the same update (spec finding #9).
  const wasNonNone = useRef(false);
  useEffect(() => {
    if (accessState !== null && accessState !== "none") {
      wasNonNone.current = true;
    }
    if (
      accessState === "none" &&
      wasNonNone.current &&
      navigation.isFocused()
    ) {
      wasNonNone.current = false;
      if (stackHosted) navigation.goBack();
      else navigation.navigate("Today");
    }
  }, [accessState, navigation, stackHosted]);

  // 20-1 pull-to-refresh (AC 15): the tab's two truths — the access gate
  // and the summary card — revalidate together on a pull (the same pair
  // the focus refetch drives), spinner held until the summary settles.
  // A pull while one is in flight is ignored: the latch is a REF, not the
  // spinner state — a same-tick double pull would pass a state guard twice
  // before React re-renders (the same race the write latches guard).
  const [tabRefreshing, setTabRefreshing] = useState(false);
  // Bumped by a pull: the check-in block's own location re-probe.
  const [punchRefreshTick, setPunchRefreshTick] = useState(0);
  const tabRefreshingRef = useRef(false);
  const onTabRefresh = useCallback(() => {
    if (tabRefreshingRef.current) return;
    tabRefreshingRef.current = true;
    setTabRefreshing(true);
    AccessibilityInfo.announceForAccessibility("Refreshing attendance");
    refreshAttendanceAccessNow();
    setPunchRefreshTick((tick) => tick + 1);
    refreshSummaryNow()
      .catch(() => undefined)
      .finally(() => {
        tabRefreshingRef.current = false;
        setTabRefreshing(false);
      });
  }, [refreshSummaryNow]);

  const onRetrySummary = refreshSummary;
  // The header's today line ("Today, Thursday · 12 Oct") and the My month
  // banner's month chip ("October") derive from the WIRE's today, never
  // the device clock.
  // SPEC-employee-app-visibility — the four components this tab can show.
  // Absence, not disablement: a hidden piece renders nothing at all.
  const applyVisible = useModuleVisible("apply_leave");
  const policyVisible = useModuleVisible("shift_location_policy");
  const monthVisible = useModuleVisible("my_month");
  const historyVisible = useModuleVisible("leave_history");
  const headerTodayLine = formatTodaySubtitle(summaryToday);
  const monthChip = monthChipName(summaryToday);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      {stackHosted ? (
        <ScreenHeader title="My attendance" onBack={navigation.goBack} />
      ) : null}
      <View style={styles.header}>
        {stackHosted ? null : (
          <Text style={styles.headerTitle} accessibilityRole="header">
            Attendance
          </Text>
        )}
        {headerTodayLine !== null ? (
          <Text style={styles.headerSubtitle} maxFontSizeMultiplier={1.4}>
            {headerTodayLine}
          </Text>
        ) : null}
      </View>
      {status === "unknown" || accessState === null ? (
        accessStuck ? (
          <AttendanceAccessUnavailable onRetry={retryAccess} />
        ) : (
          // The access-unknown shimmer, labelled (the 19-5 idiom).
          <View style={styles.skeleton} accessibilityLabel="Loading attendance">
            <Skeleton rows={5} height={56} />
          </View>
        )
      ) : accessState === "none" ? (
        stackHosted ? (
          <AttendanceNotSetUp />
        ) : (
          <View style={styles.center} />
        )
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={tabRefreshing}
              onRefresh={onTabRefresh}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          {accessState === "history_only" ? (
            <>
              {/* 19-6 D6 — the dated ended note (the {date} is the wire's
                  attendanceEndedOn; a null date — an older BE — degrades
                  to the dateless 15-10 headline). */}
              <View style={styles.endedWrap}>
                <Text style={styles.endedHeadline} accessibilityRole="header">
                  {access?.attendanceEndedOn
                    ? `Attendance tracking ended on ${formatLongDate(access.attendanceEndedOn)}`
                    : "Attendance tracking has ended"}
                </Text>
                <Text style={styles.endedBody}>
                  You can no longer check in or out, and nothing new is being
                  recorded.
                </Text>
              </View>
              {/* 2026-10 — history_only keeps a live My month (past truth:
                  the bootstrap opens on the ended month) via the banner →
                  the full screen; the Leave history stays BELOW and the
                  Apply entries are absent (subtraction in service of
                  "your record is closed"). */}
              {monthVisible ? (
                <BannerCard
                  tone="primary"
                  icon={CalendarDays}
                  title="My month"
                  chipLabel={null}
                  subtitle="View your attendance history, calendar and summary"
                  onOpen={openMyMonth}
                />
              ) : null}
              <AttendanceLeaveSection
                applyable={false}
                onApply={openLeave}
                historyVisible={historyVisible}
              />
            </>
          ) : (
            <>
              {accessState === "upcoming" && (
                <View style={styles.upcomingWrap}>
                  <Text
                    style={styles.upcomingHeadline}
                    accessibilityRole="header"
                  >
                    {formatStartsOnCopy(access?.attendanceStartDate ?? null) ??
                      "Attendance start scheduled"}
                  </Text>
                  <Text style={styles.upcomingBody}>
                    Here's what's already set up for you.
                  </Text>
                </View>
              )}
              {/* An admin/viewer has no Today tab for it, so the pushed host
                  carries the check-in/out block (plan 28-20). */}
              {stackHosted && accessState === "active" ? (
                <PunchSection
                  summary={{ state: summaryState, refresh: refreshSummary }}
                  refreshSummaryNow={refreshSummaryNow}
                  refreshAccessNow={refreshAttendanceAccessNow}
                  refreshTick={punchRefreshTick}
                />
              ) : null}
              {/* The punch section moved to the Today tab (20-3) — this
                  tab keeps the record's read surfaces: summary card, My
                  month, Leave. No check-in control renders here any more. */}
              {accessState === "active" && applyVisible && (
                <BannerCard
                  tone="success"
                  icon={CalendarPlus}
                  title="Apply for leave"
                  chipLabel="Time off"
                  subtitle="Request planned leave or sick leave"
                  onOpen={openLeave}
                />
              )}
              {policyVisible ? (
                <AttendanceSummaryView
                  state={summaryState}
                  onRetry={onRetrySummary}
                />
              ) : null}
              {/* 2026-10 — My month is the banner → the FULL SCREEN
                  (calendar + summary + upcoming holidays + legend live
                  there now); active only, upcoming hides it entirely
                  (an all-zero render would lie). */}
              {accessState === "active" && monthVisible && (
                <BannerCard
                  tone="primary"
                  icon={CalendarDays}
                  title="My month"
                  chipLabel={monthChip}
                  subtitle="View your attendance history, calendar and summary"
                  onOpen={openMyMonth}
                />
              )}
              {/* 17-5 — the Leave section: rendered in active AND upcoming
                  (upcoming can apply; the date floor is server-side). The
                  active Apply row is suppressed — the banner above is the
                  entry now — while upcoming keeps it (no banner there).
                  history_only/none never reach this branch (D1). */}
              <AttendanceLeaveSection
                applyable={applyVisible}
                onApply={openLeave}
                showApplyRow={accessState !== "active"}
                historyVisible={historyVisible}
              />
              {accessState === "upcoming" && shouldShowIntro(access) && (
                <Button variant="secondary" size="md" onPress={openIntro}>
                  Finish the intro now
                </Button>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.surfacePage,
  },
  header: {
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s3,
    paddingBottom: spacing.s3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerTitle: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: colors.textStrong,
  },
  headerSubtitle: {
    ...typography.bodySm,
    color: colors.textMuted,
    marginTop: spacing.s1,
  },
  content: {
    padding: spacing.s4,
    gap: spacing.s4,
  },
  center: {
    flex: 1,
  },
  skeleton: {
    flex: 1,
    padding: spacing.s4,
  },
  upcomingWrap: {
    gap: spacing.s1,
  },
  upcomingHeadline: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: colors.textStrong,
  },
  upcomingBody: {
    fontSize: fontSize.sm,
    color: colors.textMuted,
  },
  endedWrap: {
    gap: spacing.s2,
    paddingVertical: spacing.s6,
  },
  endedHeadline: {
    fontSize: fontSize.xl,
    fontWeight: "700",
    color: colors.textStrong,
  },
  endedBody: {
    fontSize: fontSize.sm,
    lineHeight: Math.round(fontSize.sm * 1.45),
    color: colors.textMuted,
  },
});
