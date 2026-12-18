/**
 * ModuleGate — the route guard for the employee-app components
 * (SPEC-employee-app-visibility). Registered around the guarded screens in
 * `TechnicianRootNavigator`, so every path in — a notification tap, a stale
 * deep link, a card someone left open — meets the same rule: an unavailable
 * component's screen never opens.
 *
 * The blocked screen is the app's GENERIC unavailable state: it never names the
 * setting, because the person cannot act on their owner's choice.
 *
 * While the map is still unknown (a cold start before the profile lands) the
 * gate shows the app's loader rather than "unavailable", so a direct link never
 * flashes a refusal before the truth arrives.
 */
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Lock } from "lucide-react-native";
import { EmptyState } from "../../components/ui";
import { colors } from "../../theme";
import ScreenHeader from "../attendance/offices/ScreenHeader";
import type { AppModuleKey } from "../../services/resources/appModules";
import { useAppModules } from "./visibilityStore";

/** What a blocked route shows. No setting names, no "ask your owner". */
export function ModuleUnavailableScreen() {
  const navigation = useNavigation<{ goBack: () => void }>();
  const goBack = () => navigation.goBack();
  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScreenHeader title="Not available" onBack={goBack} />
      <EmptyState
        icon={<Lock size={26} color={colors.textMuted} strokeWidth={1.75} />}
        title="This screen is not available right now."
        description="Go back and try another option."
        ctaLabel="Go back"
        ctaVariant="secondary"
        onPressCta={goBack}
      />
    </SafeAreaView>
  );
}

/**
 * The wait state. It carries a Back action on purpose: a cold offline start
 * never seeds the map, and a notification tap into a guarded route must not
 * leave the person on a spinner with no way out.
 */
function ModuleLoadingScreen() {
  const navigation = useNavigation<{ goBack: () => void }>();
  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScreenHeader title="Loading" onBack={() => navigation.goBack()} />
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    </SafeAreaView>
  );
}

export function ModuleGate({
  module,
  children,
}: {
  module: AppModuleKey;
  children: ReactNode;
}) {
  const snapshot = useAppModules();
  if (snapshot.status === "unknown") return <ModuleLoadingScreen />;
  if (!snapshot.modules[module]) return <ModuleUnavailableScreen />;
  return <>{children}</>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.surfacePage,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfacePage,
  },
});
