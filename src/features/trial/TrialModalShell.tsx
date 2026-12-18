import type { ReactNode } from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { colors, radius, shadow, spacing } from "../../theme";

interface TrialModalShellProps {
  children: ReactNode;
  testID: string;
  /** Android back. Both trial cards are dismissible. */
  onRequestClose: () => void;
}

/**
 * The shared card-over-scrim shell for the trial surfaces. A ScrollView keeps
 * every row reachable on a short phone while the card stays centred on a tall
 * one. The native modal also stops touches reaching the app behind it.
 */
export function TrialModalShell({
  children,
  testID,
  onRequestClose,
}: TrialModalShellProps) {
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      accessibilityViewIsModal
      onRequestClose={onRequestClose}
    >
      <View style={styles.scrim} testID={testID}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          <View style={styles.card}>{children}</View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: colors.scrim,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: spacing.s4,
    paddingVertical: spacing.s6,
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: radius["2xl"],
    backgroundColor: colors.surfaceCard,
    padding: spacing.s6,
    ...shadow.lg,
  },
});
