/**
 * ManagerPickerFooter — the pinned action bar of the "Reports to" stage
 * (`ManagerPickerStage`), rendered in the hosting `Sheet`'s `footer` slot so
 * it floats above the scrolling people list and stays keyboard-aware.
 *
 * Both hosts share it — Add employee and Job settings — so the two pickers
 * can never drift. Save commits the staged pick and steps back; Cancel
 * discards it and steps back (the same move as hardware back on the stage).
 * A failed save keeps the stage open with the server's line above the
 * buttons.
 */
import { StyleSheet, View } from "react-native";
import { Button, InlineError } from "../../../components/ui";
import { colors, spacing } from "../../../theme";

export type ManagerPickerFooterProps = {
  /** A manager write is in flight — both actions wait for it. */
  saving: boolean;
  /** Save is off for a reason other than this write (e.g. the directory failed). */
  saveDisabled?: boolean;
  /** The server's plain-English refusal, shown above the buttons. */
  saveError?: string | null;
  onSave: () => void;
  onCancel: () => void;
};

export function ManagerPickerFooter({
  saving,
  saveDisabled = false,
  saveError = null,
  onSave,
  onCancel,
}: ManagerPickerFooterProps) {
  return (
    <View style={styles.footer}>
      {saveError != null ? <InlineError message={saveError} /> : null}
      <View style={styles.actions}>
        <Button
          variant="secondary"
          style={styles.cancel}
          disabled={saving}
          onPress={onCancel}
        >
          Cancel
        </Button>
        <Button
          variant="primary"
          style={styles.save}
          disabled={saveDisabled}
          loading={saving}
          onPress={onSave}
        >
          Save
        </Button>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The Sheet footer slot is flush (no side padding, no separator) — each
  // footer owns its chrome, like the weekly-off footer. The hairline gives
  // the floating bar an edge over the list scrolling underneath it.
  footer: {
    gap: spacing.s2,
    paddingHorizontal: spacing.s5,
    paddingTop: spacing.s3,
    backgroundColor: colors.surfaceCard,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  actions: {
    flexDirection: "row",
    gap: spacing.s3,
  },
  // Cancel stays visibly secondary; Save takes the larger share (2:1).
  cancel: {
    flex: 1,
  },
  save: {
    flex: 1.6,
  },
});
