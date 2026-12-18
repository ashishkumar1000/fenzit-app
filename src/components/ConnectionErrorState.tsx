/**
 * ConnectionErrorState — the deliberate "we could not load this" screen
 * (2026-12-01, owner review: the old bare red banner read as an alert, not a
 * state). A white card on the page background: a soft medallion, a title, one
 * sentence of what to do, and a single primary "Try again".
 *
 * The copy follows real connectivity (NetInfo, the punch's own source): when
 * the device is offline the title is "No internet connection" and the advice
 * is about data or Wi-Fi; otherwise it is a failed load and the advice is to
 * retry.
 * Callers pass only the title for the failed-load case, so a server fault is
 * never mislabelled as the person's connection.
 *
 * Purely presentational otherwise — the retry belongs to the screen.
 */
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { CloudOff } from "lucide-react-native";
import { Button } from "./ui";
import { colors, radius, shadow, spacing, typography } from "../theme";

export function ConnectionErrorState({
  /** The failed-load title ("We could not load today's details."). The
   *  offline title is owned here, because only this component watches
   *  connectivity. */
  title,
  onRetry,
}: {
  title: string;
  onRetry: () => void;
}) {
  // null until the first read: unknown is treated as a failed load, never as
  // offline (a wrong "No internet connection" on a working phone is worse).
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    // The listener does not always deliver the current state on mount, so read
    // it once. A listener update wins over the (possibly older) fetch, and
    // `isConnected === null` stays unknown rather than being called offline.
    let settled = false;
    void NetInfo.fetch().then((state) => {
      if (!settled)
        setOnline(
          state.isConnected === null ? null : state.isConnected === true
        );
    });
    const unsubscribe = NetInfo.addEventListener((state) => {
      settled = true;
      setOnline(state.isConnected === null ? null : state.isConnected === true);
    });
    return unsubscribe;
  }, []);

  const offline = online === false;

  return (
    <View style={styles.root}>
      <View style={styles.card} accessibilityRole="alert">
        <View style={styles.medallion}>
          <CloudOff size={28} color={colors.primary} strokeWidth={2} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {offline ? "No internet connection" : title}
        </Text>
        <Text style={styles.message}>
          {offline
            ? "Check your mobile data or Wi-Fi, then try again."
            : "Something went wrong. Please try again in a moment."}
        </Text>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          onPress={onRetry}
          style={styles.cta}
        >
          Try again
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.s4,
    backgroundColor: colors.surfacePage,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    alignItems: "center",
    padding: spacing.s6,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surfaceCard,
    ...shadow.sm,
  },
  medallion: {
    width: 64,
    height: 64,
    borderRadius: radius.stadium,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primarySoft,
    marginBottom: spacing.s4,
  },
  title: {
    ...typography.title,
    fontSize: 20,
    color: colors.textStrong,
    textAlign: "center",
  },
  message: {
    ...typography.body,
    color: colors.textMuted,
    textAlign: "center",
    marginTop: spacing.s2,
    maxWidth: 300,
  },
  cta: {
    marginTop: spacing.s6,
  },
});
