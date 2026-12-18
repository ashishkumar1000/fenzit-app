/**
 * MyWorkSection — the Account tab's "My work" rows for a tracked admin or
 * viewer (plan 28-20): their own attendance and payslips. Renders nothing for
 * the owner and for a session whose owner flag is not known yet, so the rows
 * appear only once `/users/me/access` has confirmed they are tracked.
 */
import { StyleSheet, View } from "react-native";
import { CalendarCheck, FileText } from "lucide-react-native";
import { SettingsGroup } from "../../../components/SettingsGroup";
import { SettingsRow } from "../../../components/SettingsRow";
import { colors, spacing } from "../../../theme";
import { useAuth } from "../../auth";
import { isTrackedMember } from "../../auth/roles";
import { useModuleVisible } from "../../appModules";

interface Props {
  onOpen: (route: "MyAttendance" | "MyPayslips") => void;
}

export function MyWorkSection({ onOpen }: Props) {
  const { session } = useAuth();
  const tracked = isTrackedMember(session);
  const payslipsVisible = useModuleVisible("payslips");
  if (!tracked) return null;
  return (
    <View style={styles.section}>
      <SettingsGroup>
        <SettingsRow
          icon={
            <CalendarCheck
              size={18}
              color={colors.status.done.solid}
              strokeWidth={1.5}
            />
          }
          iconBg={colors.status.done.bg}
          title="My attendance"
          onPress={() => onOpen("MyAttendance")}
        />
        {payslipsVisible ? (
          <SettingsRow
            icon={
              <FileText
                size={18}
                color={colors.status.progress.solid}
                strokeWidth={1.5}
              />
            }
            iconBg={colors.status.progress.bg}
            title="My payslips"
            onPress={() => onOpen("MyPayslips")}
          />
        ) : null}
      </SettingsGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.s5 },
});
