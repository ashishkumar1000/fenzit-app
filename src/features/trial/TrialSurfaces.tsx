import { useState } from "react";
import { TrialRenewalReminder } from "./TrialRenewalReminder";
import { TrialWelcomeGate } from "./TrialWelcomeGate";

/**
 * The owner's trial surfaces at the App root. Eligibility is snapshotted once,
 * when this component first mounts with the loaded profile, so a later profile
 * refresh (including the welcome's own record-as-seen) can never unmount a card
 * the owner is reading, and dismissing the reminder lasts until the next launch.
 *
 * If the welcome is still unseen, the reminder waits for the next launch even
 * after the welcome is recorded — "welcome first, reminder next login".
 */
export function TrialSurfaces({
  trial,
  renewalDue,
  daysLeft,
  validUntil,
  supportPhone,
}: {
  trial: { endsAt: string; welcomeSeen: boolean } | null;
  renewalDue: boolean;
  daysLeft: number | null;
  validUntil: string | null;
  supportPhone: string;
}) {
  const [welcomeDue] = useState(trial != null && trial.welcomeSeen === false);
  const [welcomeOpen, setWelcomeOpen] = useState(welcomeDue);
  const [reminderOpen, setReminderOpen] = useState(renewalDue && !welcomeDue);

  return (
    <>
      {welcomeOpen && trial != null ? (
        <TrialWelcomeGate
          endsAt={trial.endsAt}
          onDismiss={() => setWelcomeOpen(false)}
        />
      ) : null}
      {reminderOpen &&
      renewalDue &&
      daysLeft !== null &&
      validUntil !== null ? (
        <TrialRenewalReminder
          daysLeft={daysLeft}
          endsAt={validUntil}
          supportPhone={supportPhone}
          onDismiss={() => setReminderOpen(false)}
        />
      ) : null}
    </>
  );
}
