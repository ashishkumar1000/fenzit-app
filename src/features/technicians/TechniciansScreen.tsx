/**
 * TechniciansScreen — full-screen route (pushed over the tabs). Shows the
 * zero-data empty state for a new account, or the technician list once the
 * owner has invited their team. The header "Add" button opens the
 * AddTechnicianSheet; Home's "Add employee" quick action lands here with
 * that sheet already open (`autoOpenAdd` param).
 *
 * The roster it renders is the shared profile store's mirror (`GET /users/me`
 * is what fills it) — this screen can be the FIRST consumer after a cold
 * start, so it drives the refresh itself and owns the feedback for the wait
 * (story 20-1 loading-feedback sweep): a spinner while the roster is still
 * in flight, an error + retry when it fails, and pull-to-refresh on every
 * scrollable posture (review 2026-10-01): rows, the empty state AND the
 * first-load error — the pull works wherever content can wait. A failed
 * refresh over populated rows says so (an inline banner above the list —
 * rows stay on screen, the 15-6 precedent), never silently.
 */
import { useCallback, useRef, useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, HardHat, Search, UserPlus } from "lucide-react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Button, EmptyState, InlineError, Skeleton } from "../../components/ui";
import {
  colors,
  layout,
  radius,
  spacing,
  touch,
  typography,
} from "../../theme";
import { matchesTechnicianQuery, groupTechniciansByLetter } from "./format";
import type { RootStackParamList } from "../../navigation/types";
import { useTechnicians } from "./useTechnicians";
import { AddTechnicianSheet } from "./components/AddTechnicianSheet";
import { JobSettingsSheet } from "./components/JobSettingsSheet";
import { TechnicianRow } from "./components/TechnicianRow";
import { useMyProfile } from "../profile";
import { useCanWrite, useSessionRole } from "../auth";
import { isAdminRole } from "../auth/roles";
import type { NewTechnicianInput } from "./types";

type Props = NativeStackScreenProps<RootStackParamList, "Technicians">;

export default function TechniciansScreen({ navigation, route }: Props) {
  const { technicians, hasTechnicians, add } = useTechnicians();
  const { isLoading, error: loadError, refresh } = useMyProfile();
  // The roster is readable by a viewer; inviting is not. The Add button and
  // the Add sheet are not rendered for them (no auto-open either).
  const canWrite = useCanWrite();
  // Resend (invite SMS) is a company-admin action; the server checks again.
  const canResend = isAdminRole(useSessionRole());
  // Home's "Add employee" quick action pushes us with `autoOpenAdd` — read
  // once as the initial state, so the sheet never re-opens on later visits
  // (stack params are per-push, but a re-render must not reset a user-closed
  // sheet either).
  const [sheetVisible, setSheetVisible] = useState(
    canWrite && (route.params?.autoOpenAdd ?? false)
  );
  // Epic 22 — tapping a team row opens the job-settings sheet (the owner's
  // per-employee create/approval switches). Owner-only: a viewer's rows
  // stay inert (the row is only interactive when a handler is passed).
  const [settingsTarget, setSettingsTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Search narrows the list only; the counts always describe the whole team.
  const [query, setQuery] = useState("");
  type StatusFilter = "all" | "active" | "offline";
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const activeCount = technicians.filter((t) => t.status === "active").length;
  const offlineCount = technicians.length - activeCount;
  const needle = query.trim().toLowerCase();
  // The same match rule as the New Job picker (format.ts), so both lists agree.
  const searchedTechnicians = needle
    ? technicians.filter((t) =>
        matchesTechnicianQuery(
          { name: t.name, phoneNumber: t.phone, employeeCode: t.employeeCode },
          query
        )
      )
    : technicians;
  // The status chips narrow the search result; alphabet sections keep the
  // directory scannable at 200 rows.
  const visibleTechnicians = searchedTechnicians.filter((t) =>
    statusFilter === "all"
      ? true
      : statusFilter === "active"
        ? t.status === "active"
        : t.status !== "active"
  );
  const sections = groupTechniciansByLetter(visibleTechnicians);
  const filters = [
    { key: "all" as const, label: "All", count: technicians.length },
    { key: "active" as const, label: "Active", count: activeCount },
    { key: "offline" as const, label: "Offline", count: offlineCount },
  ];
  const noMatchCopy = needle
    ? `No employees match "${query.trim()}".`
    : statusFilter === "offline"
      ? "No offline employees."
      : statusFilter === "active"
        ? "No active employees."
        : "No employees yet.";
  // The latch is a REF, not the spinner state — a same-tick double pull
  // would pass a state guard twice before React re-renders (the race the
  // 20-1 sweep latches guard everywhere else too).
  const refreshingRef = useRef(false);
  const onRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsRefreshing(true);
    try {
      await refresh();
    } finally {
      refreshingRef.current = false;
      setIsRefreshing(false);
    }
  }, [refresh]);

  const refreshControl = (
    <RefreshControl
      refreshing={isRefreshing}
      onRefresh={onRefresh}
      colors={[colors.primary]}
      tintColor={colors.primary}
    />
  );

  const handleSubmit = async (input: NewTechnicianInput) => {
    // Deliberately not caught here: rejects with `ApiError`, and
    // AddTechnicianSheet needs that rejection to keep itself open and show
    // the error instead of closing on a failed invite.
    await add(input);
  };

  return (
    <SafeAreaView style={styles.root} edges={["top"]}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={8}
            style={styles.backButton}
          >
            <ArrowLeft size={24} color={colors.textStrong} strokeWidth={2} />
          </Pressable>
          <Text style={styles.title}>Employees</Text>
        </View>

        {canWrite ? (
          <Button
            variant="primary"
            size="md"
            onPress={() => setSheetVisible(true)}
            leadingIcon={
              <UserPlus size={18} color={colors.onPrimary} strokeWidth={2.5} />
            }
          >
            Add
          </Button>
        ) : null}
      </View>

      {isLoading && !hasTechnicians ? (
        // First load with nothing persisted yet: a roster-shaped shimmer
        // (skeleton over spinner, per the loading-feedback sweep) instead of
        // the empty state, which would read as a confident "no team".
        <View style={styles.skeleton} accessibilityLabel="Loading employees">
          <Skeleton rows={5} height={76} />
        </View>
      ) : !hasTechnicians && loadError ? (
        // The error posture is scrollable too — the same pull retries.
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.center}
          refreshControl={refreshControl}
        >
          <InlineError message="Couldn't load your team. Check your connection and try again." />
          <Button variant="secondary" onPress={() => void refresh()}>
            Try again
          </Button>
        </ScrollView>
      ) : hasTechnicians ? (
        <>
          <View style={styles.toolbar}>
            <View style={styles.searchField}>
              <Search size={20} color={colors.textMuted} strokeWidth={2} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Search employees..."
                placeholderTextColor={colors.textMuted}
                accessibilityLabel="Search employees"
                autoCorrect={false}
                clearButtonMode="while-editing"
                style={styles.searchInput}
              />
            </View>
            <View style={styles.filterRow}>
              {filters.map((filter) => {
                const selected = statusFilter === filter.key;
                return (
                  <Pressable
                    key={filter.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${filter.label}, ${filter.count} ${
                      filter.count === 1 ? "employee" : "employees"
                    }`}
                    onPress={() => setStatusFilter(filter.key)}
                    style={[
                      styles.filterChip,
                      selected && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterLabel,
                        selected && styles.filterLabelActive,
                      ]}
                    >
                      {filter.label}
                    </Text>
                    <Text
                      style={[
                        styles.filterCount,
                        selected && styles.filterLabelActive,
                      ]}
                    >
                      {filter.count}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <SectionList
            sections={sections}
            ListEmptyComponent={
              <Text style={styles.noMatch}>{noMatchCopy}</Text>
            }
            keyExtractor={(item) => item.id}
            renderSectionHeader={({ section }) => (
              <Text style={styles.sectionLabel}>{section.title}</Text>
            )}
            renderItem={({ item, index, section }) => (
              <TechnicianRow
                technician={item}
                canResend={canResend}
                style={[
                  styles.sectionRow,
                  index === 0 ? styles.sectionRowFirst : null,
                  index === section.data.length - 1
                    ? styles.sectionRowLast
                    : null,
                ]}
                onPress={
                  canWrite
                    ? (t) => setSettingsTarget({ id: t.id, name: t.name })
                    : undefined
                }
              />
            )}
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={RowDivider}
            SectionSeparatorComponent={SectionGap}
            stickySectionHeadersEnabled={false}
            // A failed pull over live rows says so above them; the rows
            // never get cleared out of the way.
            ListHeaderComponent={
              loadError != null && !isRefreshing ? (
                <InlineError message="Couldn't refresh your team. Check your connection and try again." />
              ) : undefined
            }
            refreshControl={refreshControl}
            showsVerticalScrollIndicator={false}
          />
        </>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.center}
          refreshControl={refreshControl}
        >
          <EmptyState
            icon={
              <HardHat size={36} color={colors.primary} strokeWidth={1.5} />
            }
            title="No employees yet"
            description={
              canWrite
                ? "Add your team so you can assign jobs to them. They'll get an SMS invite to download the Fenzit app."
                : "Your company admin has not added anyone yet."
            }
          />
        </ScrollView>
      )}

      {canWrite ? (
        <AddTechnicianSheet
          visible={sheetVisible}
          onClose={() => setSheetVisible(false)}
          onSubmit={handleSubmit}
        />
      ) : null}

      {/* Epic 22 — the per-employee job switches. Kept mounted while a row
          is targeted; `visible` alone drives present/dismiss. */}
      <JobSettingsSheet
        visible={settingsTarget !== null}
        technician={settingsTarget}
        onClose={() => setSettingsTarget(null)}
      />
    </SafeAreaView>
  );
}

function RowDivider() {
  return <View style={styles.rowDivider} />;
}

function SectionGap() {
  return <View style={styles.sectionGap} />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.surfacePage,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s4,
    paddingBottom: spacing.s3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    flex: 1,
  },
  backButton: {
    width: touch.min,
    height: touch.min,
    borderRadius: touch.min / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  title: {
    ...typography.title,
    color: colors.textStrong,
  },
  toolbar: {
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s3,
    paddingBottom: spacing.s2,
    gap: spacing.s3,
  },
  searchField: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.s2,
    minHeight: touch.min,
    paddingHorizontal: spacing.s3,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceCard,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.textStrong,
    paddingVertical: spacing.s2,
  },
  filterRow: {
    flexDirection: "row",
    gap: spacing.s2,
  },
  // The app's filter-chip grammar (StatusFilterBar): 44px touch floor,
  // labelStrong, borderDefault, primaryHover for the selected label.
  filterChip: {
    flex: 1,
    minHeight: touch.min,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.s1,
    paddingHorizontal: spacing.s2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderDefault,
    backgroundColor: colors.surfaceCard,
  },
  filterChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  filterLabel: {
    ...typography.labelStrong,
    color: colors.textMuted,
  },
  filterLabelActive: {
    color: colors.primaryHover,
  },
  filterCount: {
    ...typography.caption,
    color: colors.textMuted,
  },
  noMatch: {
    ...typography.bodySm,
    color: colors.textMuted,
    textAlign: "center",
    paddingTop: spacing.s6,
  },
  listContent: {
    paddingHorizontal: spacing.s4,
    paddingTop: spacing.s2,
    paddingBottom: spacing.s6,
  },
  sectionLabel: {
    ...typography.eyebrow,
    color: colors.textMuted,
    textTransform: "uppercase",
    marginTop: spacing.s4,
    marginBottom: spacing.s2,
    paddingHorizontal: spacing.s1,
  },
  // One card per alphabet section, matching every other list surface
  // (`Card`: 1px borderSubtle + radius.lg). The sides ride on every row so
  // the outline stays continuous; the caps close the top and bottom.
  sectionRow: {
    borderRadius: 0,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.borderSubtle,
  },
  sectionRowFirst: {
    borderTopWidth: 1,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  sectionRowLast: {
    borderBottomWidth: 1,
    borderBottomLeftRadius: radius.lg,
    borderBottomRightRadius: radius.lg,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: layout.employeeDividerInset,
    backgroundColor: colors.borderSubtle,
  },
  sectionGap: {
    height: spacing.s3,
  },
  center: {
    padding: spacing.s6,
    alignItems: "center",
    gap: spacing.s3,
  },
  skeleton: {
    padding: spacing.s4,
  },
  scroll: {
    flex: 1,
  },
});
