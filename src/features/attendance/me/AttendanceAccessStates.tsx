/**
 * AttendanceAccessStates — the two explicit states of the pushed "My
 * attendance" host (plan 28-20) that the tab never shows: not set up
 * (access `none`) and access unavailable (the first read never landed).
 * The store keeps `unknown` silent on a failed fetch, so "too long" is a
 * timeout here, not a store signal; Retry is the store's forced refresh.
 */
import { useCallback, useEffect, useState } from "react";
import { CalendarOff } from "lucide-react-native";
import { EmptyState } from "../../../components/ui";
import { colors } from "../../../theme";

/** How long the access read may stay unknown before Retry is offered. */
export const ACCESS_STUCK_MS = 10_000;

export function AttendanceNotSetUp() {
  return (
    <EmptyState
      icon={<CalendarOff size={28} color={colors.primary} strokeWidth={1.75} />}
      title="Attendance isn't set up for you yet."
      description="Once your company turns it on for you, it shows up here."
    />
  );
}

export function AttendanceAccessUnavailable({
  onRetry,
}: {
  onRetry: () => void;
}) {
  return (
    <EmptyState
      icon={<CalendarOff size={28} color={colors.primary} strokeWidth={1.75} />}
      title="Couldn't load your attendance"
      description="Check your connection and try again."
      ctaLabel="Retry"
      onPressCta={onRetry}
    />
  );
}

/** True once `waiting` has lasted ACCESS_STUCK_MS; `restart` re-arms it. */
export function useAccessStuck(waiting: boolean): [boolean, () => void] {
  const [stuck, setStuck] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setStuck(false);
    if (!waiting) return undefined;
    const id = setTimeout(() => setStuck(true), ACCESS_STUCK_MS);
    return () => clearTimeout(id);
  }, [waiting, attempt]);
  const restart = useCallback(() => setAttempt((n) => n + 1), []);
  return [stuck, restart];
}
