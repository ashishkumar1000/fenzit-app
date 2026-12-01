import { useCallback, useEffect, useRef, useState } from 'react';
import { usersApi } from '../../services/resources/users';
import { TrialWelcomeModal } from './TrialWelcomeModal';

/**
 * Records the one-time welcome as shown the moment the card opens — not on
 * dismiss — so a force-quit, a reinstall or a second device cannot repeat it.
 * The server endpoint is idempotent; a failure is retried on dismiss and never
 * blocks the card.
 */
export function TrialWelcomeGate({
  endsAt,
  onDismiss,
}: {
  endsAt: string;
  onDismiss: () => void;
}) {
  const [saveFailed, setSaveFailed] = useState(false);
  const marked = useRef(false);

  const markSeen = useCallback(() => {
    if (marked.current) return;
    marked.current = true;
    usersApi.markTrialWelcomeSeen().catch(() => {
      marked.current = false;
      setSaveFailed(true);
    });
  }, []);

  useEffect(() => {
    markSeen();
  }, [markSeen]);

  return (
    <TrialWelcomeModal
      endsAt={endsAt}
      saveFailed={saveFailed}
      onDismiss={() => {
        // A failed record is retried on the way out; closing never waits.
        markSeen();
        onDismiss();
      }}
    />
  );
}
