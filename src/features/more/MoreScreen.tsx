/**
 * MoreScreen — the account/settings tab. One compact scroll of three
 * unlabelled groups (People, Work, App) plus a quiet account floor: the card
 * break carries the grouping (the owner removed the eyebrows in 2026-11).
 * Every row carries its own state where the store already has it, so opening
 * a destination is optional rather than the only way to learn anything.
 *
 * The profile card is the Edit profile entry (the whole card is the target,
 * not a pencil in the corner). Rows are SettingsRow inside SettingsGroup, so
 * a group of three costs one card, not three.
 *
 * Log out still runs the same forced-logout flow as a 401 expiry (story 5.3):
 * the reset registry wipes every store, the token is cleared, and
 * `useAuth().reset()` sends the user back to login. Delete account stays the
 * Play-mandated in-app path, demoted to a text link but unchanged in
 * behaviour. The floor ends on the installed version and build, so support
 * can identify which release and build a person is running.
 *
 * Tile/row counts read the shared stores — `technicianCount` is server
 * truth on the profile; the customers row mirrors the Customers screen's own
 * store and the notifications row mirrors the bells' unread count. Both
 * loaders are focus-throttled in their stores, so a focus refresh here costs
 * at most one request per window.
 */
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import type { CompositeScreenProps } from "@react-navigation/native";
import type { BottomTabScreenProps } from "@react-navigation/bottom-tabs";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import {
  Bell,
  Building2,
  ChevronLeft,
  CalendarOff,
  ChevronRight,
  FileText,
  HardHat,
  LogOut,
  Phone,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react-native";
import {
  Avatar,
  Badge,
  Card,
  ConfirmDialog,
  IconButton,
} from "../../components/ui";
import { SettingsGroup } from "../../components/SettingsGroup";
import { SettingsRow } from "../../components/SettingsRow";
import { PRIVACY_POLICY_URL, TERMS_URL } from "../../config";
import { colors, radius, spacing, touch, typography } from "../../theme";
import { runAllResets } from "../../services";
import { clearAuthToken } from "../../services/authToken";
import {
  installedAppBuild,
  installedAppVersion,
} from "../../services/clientMetadata";
import { openWebPage } from "../../utils/linking";
import { useAuth, useCanWrite } from "../auth";
import { formatPhone, formatRole, useMyProfile } from "../profile";
import { bellBadgeLabel } from "../notifications/bellBadge";
import { loadUnreadCount, useNotifications } from "../notifications";
import { loadCustomers, useCustomers } from "../customers";
import { DeleteAccountConfirm } from "./components/DeleteAccountConfirm";
import { MyWorkSection } from "./components/MyWorkSection";
import { hasTeam } from "../team/teamModel";
import { useModuleVisible } from "../appModules";
import type {
  MainTabParamList,
  RootStackParamList,
} from "../../navigation/types";

/**
 * A tab screen that also pushes root-stack routes (Employees, Notifications,
 * …) — hence the composite navigation, the same shape NotificationsScreen
 * uses in mirror image.
 */
type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, "More">,
  NativeStackScreenProps<RootStackParamList>
>;

export default function MoreScreen({ navigation }: Props) {
  const { reset } = useAuth();
  const canWrite = useCanWrite();
  const { profile, isLoading } = useMyProfile();
  // SPEC-employee-app-visibility: a viewer is an employee too — the standing
  // team door disappears when the owner turned Your team off.
  const teamVisible = useModuleVisible("your_team");
  const { unreadCount } = useNotifications();
  const { count: customerCount, hasLoaded: customersHasLoaded } =
    useCustomers();
  // The install identity for support: version name first, then the native
  // build number, which separates two store uploads that share a version name
  // (an iOS TestFlight iteration, a Play re-upload). `0` is
  // installedAppBuild()'s "unknown" sentinel, so it is dropped rather than
  // printed as "(0)"; the trim makes a whitespace-only answer unknown too.
  // Read here rather than hoisted to module scope so tests can pin the pair.
  const version = installedAppVersion();
  const build = installedAppBuild().trim();
  const hasBuild = build.length > 0 && build !== "0";
  const versionLabel = hasBuild
    ? `Version ${version} (${build})`
    : `Version ${version}`;
  // Log out asks through the shared ConfirmDialog instead of a system Alert
  // (the 20-1 modal ask) — same wording, in-app styling.
  const [logOutOpen, setLogOutOpen] = useState(false);
  // Delete account raises its own role-specific guard (the Play-mandated
  // in-app deletion path) before it files the reviewed deletion request.
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Same throttled focus refresh the bells (Jobs/Home headers) and the
  // Customers screen run — at most one request per store per window.
  useFocusEffect(
    useCallback(() => {
      void loadUnreadCount();
      void loadCustomers();
      // The page carries a light header, so the system icons must be dark
      // while this tab is focused. Pushed/popped rather than set outright:
      // App's global bar is light-content on a dark-mode phone, and a bare
      // <StatusBar> here would leak dark icons onto the tabs behind this one
      // (Home's blue band). The entry is popped when the tab loses focus.
      const bar = StatusBar.pushStackEntry({ barStyle: "dark-content" });
      return () => StatusBar.popStackEntry(bar);
    }, [])
  );

  // Server truth (`technicianCount`), not the local invite store. The API has
  // no active/offline split, so the row shows the count only.
  const technicianCount = profile?.technicianCount ?? 0;
  // The customers count reads 0 while the first load is still in flight —
  // `hasLoaded` separates "no customers yet" from "not fetched", so the row
  // never states a count it does not have.
  const customerTrailing = customersHasLoaded
    ? String(customerCount)
    : undefined;
  // The unread badge rides the bell count, capped like the bells themselves.
  const unreadBadge =
    unreadCount !== null && unreadCount > 0
      ? { text: bellBadgeLabel(unreadCount), tone: "danger" as const }
      : undefined;
  // The owner's own open leave requests — stamped on the profile mirror, the
  // same fail-hidden count the Attendance tab's Leave badge uses. A viewer
  // never sees it.
  const pendingLeave =
    canWrite && profile?.attendance?.attendanceEnabled === true
      ? (profile.attendance?.pendingLeaveRequests ?? 0)
      : 0;
  const leaveBadge =
    pendingLeave > 0
      ? { text: `${pendingLeave} to review`, tone: "warning" as const }
      : undefined;

  // The tab-root header's back chevron (the Attendance tab's idiom): leave
  // whatever was pushed on top; at the root there is nothing to pop, so it
  // lands on the tab group it is already in.
  const goBackSafely = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate("MainTabs");
    }
  }, [navigation]);

  const handleLogOut = () => setLogOutOpen(true);

  // Shared by manual logout and post-deletion sign-out: the registry owns
  // the store list — a hand-rolled copy here would drift the first time a
  // new store registers. The token must go too: a manual logout used to
  // leave the JWT attached to later requests.
  const signOutNow = useCallback(() => {
    clearAuthToken();
    runAllResets();
    reset();
  }, [reset]);

  const confirmLogOut = () => {
    setLogOutOpen(false);
    signOutNow();
  };

  // Account name and company come from `GET /users/me` (shared with Home) —
  // nothing is hardcoded, so hold the screen until the profile is in.
  if (isLoading || !profile) {
    return (
      <SafeAreaView
        style={[styles.loadingRoot, styles.centered]}
        edges={["top"]}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <View style={styles.header}>
        <IconButton
          variant="ghost"
          size="md"
          label="Go back"
          onPress={goBackSafely}
        >
          <ChevronLeft size={22} color={colors.textStrong} strokeWidth={2} />
        </IconButton>
        <Text style={styles.title}>Account</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <Card
          padding="none"
          interactive
          onPress={() => navigation.navigate("EditProfile")}
          accessibilityRole="button"
          accessibilityLabel={`Edit profile, ${profile.name ?? "your profile"}, ${formatRole(profile.role)}`}
          style={styles.accountCard}
        >
          <View style={styles.accountRow}>
            <Avatar
              name={profile.name ?? undefined}
              uri={profile.avatarUrl ?? null}
              size="lg"
              style={styles.avatar}
            />
            <View style={styles.rowInfo}>
              <View style={styles.nameRow}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {profile.name}
                </Text>
                <Badge
                  status="neutral"
                  size="sm"
                  icon={
                    <ShieldCheck
                      size={12}
                      color={colors.textMuted}
                      strokeWidth={2}
                    />
                  }
                >
                  {formatRole(profile.role)}
                </Badge>
              </View>

              <View style={styles.metaRow}>
                <Phone size={14} color={colors.textMuted} strokeWidth={2} />
                <Text style={styles.rowSubtitle}>{formatPhone(profile)}</Text>
              </View>
            </View>
            <ChevronRight size={18} color={colors.textMuted} strokeWidth={2} />
          </View>
        </Card>

        {/* Plan 28-20: a tracked admin/viewer's own attendance and payslips. */}
        <MyWorkSection onOpen={(route) => navigation.navigate(route)} />

        <View style={styles.section}>
          <SettingsGroup>
            <SettingsRow
              icon={
                <HardHat
                  size={18}
                  color={colors.status.progress.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.progress.bg}
              title="Employees"
              trailingText={String(technicianCount)}
              accessibilityLabel={`Employees, ${technicianCount} ${technicianCount === 1 ? "employee" : "employees"}`}
              onPress={() => navigation.navigate("Technicians")}
            />
            <SettingsRow
              icon={
                <Users
                  size={18}
                  color={colors.status.done.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.done.bg}
              title="Customers"
              trailingText={customerTrailing}
              accessibilityLabel={
                customersHasLoaded
                  ? `Customers, ${customerCount} ${customerCount === 1 ? "customer" : "customers"}`
                  : "Customers"
              }
              onPress={() => navigation.navigate("Customers")}
            />
            {/* A viewer who manages people gets the team surface. The gate is
                `team.headcount > 0` and non-admin, so the owner's console
                never grows a second, narrower team view. */}
            {hasTeam(profile) && teamVisible ? (
              <SettingsRow
                icon={
                  <Users
                    size={18}
                    color={colors.status.progress.solid}
                    strokeWidth={1.5}
                  />
                }
                iconBg={colors.status.progress.bg}
                title="Your team"
                onPress={() => navigation.navigate("YourTeam")}
              />
            ) : null}
          </SettingsGroup>
        </View>

        <View style={styles.section}>
          <SettingsGroup>
            {/* Deliberately UNGATED (2026-09-30 triage): this row is the only
                funnel into attendance SETUP — the hub's focus gate is the sole
                navigation into the 15-8 wizard — so it must render before
                attendance is enabled. */}
            <SettingsRow
              icon={
                <Building2
                  size={18}
                  color={colors.status.scheduled.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.scheduled.bg}
              title="Attendance"
              onPress={() => navigation.navigate("AttendanceHome")}
            />
            {/* The viewer guard lives inside the screen (a viewer taps into
                the plain explanation). */}
            <SettingsRow
              icon={
                <CalendarOff
                  size={18}
                  color={colors.status.leave.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.leave.bg}
              title="Leave"
              trailingBadge={leaveBadge}
              accessibilityLabel={
                pendingLeave > 0
                  ? `Leave, ${pendingLeave} ${pendingLeave === 1 ? "request" : "requests"} to review`
                  : "Leave"
              }
              onPress={() => navigation.navigate("OwnerLeave")}
            />
            <SettingsRow
              icon={
                <FileText
                  size={18}
                  color={colors.status.progress.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.progress.bg}
              title="Reports"
              onPress={() => navigation.navigate("Reports")}
            />
          </SettingsGroup>
        </View>

        <View style={styles.section}>
          <SettingsGroup>
            <SettingsRow
              icon={
                <Bell
                  size={18}
                  color={colors.status.scheduled.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.scheduled.bg}
              title="Notifications"
              trailingBadge={unreadBadge}
              onPress={() => navigation.navigate("Notifications")}
            />
            {/* Play User Data policy — the privacy policy must be reachable
                inside the app. Both rows open fenzit.com in the device
                browser. */}
            <SettingsRow
              icon={
                <ShieldCheck
                  size={18}
                  color={colors.status.done.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.done.bg}
              title="Privacy policy"
              onPress={() => void openWebPage(PRIVACY_POLICY_URL)}
            />
            <SettingsRow
              icon={
                <ScrollText
                  size={18}
                  color={colors.status.progress.solid}
                  strokeWidth={1.5}
                />
              }
              iconBg={colors.status.progress.bg}
              title="Terms of service"
              onPress={() => void openWebPage(TERMS_URL)}
            />
          </SettingsGroup>
        </View>

        <View style={styles.footer}>
          <SettingsGroup>
            <SettingsRow
              icon={
                <LogOut size={18} color={colors.textMuted} strokeWidth={2} />
              }
              iconBg={colors.surfaceSunken}
              title="Log out"
              onPress={handleLogOut}
            />
          </SettingsGroup>

          {/* The Play-mandated in-app deletion path, demoted to a link: the
              dialog names the consequences per role, consent files the
              reviewed request, and success signs the person out. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Delete account"
            accessibilityHint="Opens a confirmation"
            onPress={() => setDeleteOpen(true)}
            style={styles.deleteLink}
          >
            <Text style={styles.deleteText}>Delete account</Text>
          </Pressable>

          {/* The quiet floor: reference metadata, not a destination. No icon
              and no card — a caption line is all an install identity earns.
              Read aloud with a comma, so "10000" is heard as a build. */}
          <Text
            style={styles.versionText}
            accessibilityLabel={
              hasBuild
                ? `App version ${version}, build ${build}`
                : `App version ${version}`
            }
          >
            {versionLabel}
          </Text>
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={logOutOpen}
        title="Log out"
        message="You will need to verify your number again to sign back in."
        confirmLabel="Log out"
        confirmVariant="danger"
        icon={<LogOut size={20} color={colors.danger} strokeWidth={2} />}
        cancelLabel="Cancel"
        onConfirm={confirmLogOut}
        onCancel={() => setLogOutOpen(false)}
      />

      <DeleteAccountConfirm
        visible={deleteOpen}
        role={profile.role}
        onRequestFiled={signOutNow}
        onClose={() => setDeleteOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingRoot: {
    flex: 1,
    backgroundColor: colors.surfacePage,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
  root: {
    flex: 1,
    backgroundColor: colors.surfacePage,
  },
  // The tab-screen header the other tabs wear (Jobs, Customers,
  // Notifications): a dark title on the page, not a coloured band — the
  // primary band read as a second, heavier screen title next to them.
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s3,
    paddingBottom: spacing.s3,
  },
  title: {
    ...typography.title,
    color: colors.textStrong,
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: spacing.s4,
    // The header's bottom pad is the gap to the first card.
    paddingTop: 0,
    paddingBottom: spacing.s8,
  },
  section: {
    marginTop: spacing.s5,
  },
  footer: {
    marginTop: spacing.s5,
    gap: spacing.s2,
  },
  accountCard: {
    gap: 0,
  },
  accountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s3,
    padding: spacing.s4,
  },
  // Squircle avatar per the More layout (mock): the token-rounded square,
  // not the default pill.
  avatar: {
    borderRadius: radius.lg,
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    flexWrap: "wrap",
  },
  rowInfo: {
    flex: 1,
    gap: 2,
  },
  // The card's primary name: `heading`, the role every card title uses
  // (job card, customer row). It was `heading` patched to 18, which left
  // 30px of leading on an 18px name and read one size off the app.
  rowTitle: {
    ...typography.heading,
    color: colors.textStrong,
    flexShrink: 1,
  },
  rowSubtitle: {
    ...typography.bodySm,
    color: colors.textMuted,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
  },
  deleteLink: {
    minHeight: touch.min,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.s1,
  },
  deleteText: {
    ...typography.bodySm,
    color: colors.danger,
  },
  // Installed build reference. `caption` is the smallest role, but the mute
  // stays `textMuted` (not `textDisabled`): support reads this off a
  // screenshot, so quiet must come from size and position, not contrast.
  // The extra step over the footer's 8px gap is deliberate: the version is a
  // separate reference block below the delete link, not another footer action.
  versionText: {
    ...typography.caption,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.s2,
  },
});
