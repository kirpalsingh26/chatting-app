export interface DevicePresenceRecord {
  device_id: string;
  expo_push_token: string | null;
  active_conversation_id: string | null;
  is_foreground: boolean;
  last_seen_at: string;
}

export const DEFAULT_STALE_PRESENCE_MS = 90_000;

/**
 * Evaluates whether a single recipient device should have its message push notification
 * suppressed because it is actively viewing the exact same conversation in the foreground.
 */
export function shouldSuppressMessageNotification(
  device: Pick<
    DevicePresenceRecord,
    'active_conversation_id' | 'is_foreground' | 'last_seen_at'
  >,
  newMessageConversationId: string | null | undefined,
  nowMs: number = Date.now(),
  staleAfterMs: number = DEFAULT_STALE_PRESENCE_MS
): boolean {
  if (!newMessageConversationId) return false;
  if (!device.is_foreground) return false;
  if (device.active_conversation_id !== newMessageConversationId) return false;

  const lastSeenMs = new Date(device.last_seen_at).getTime();
  if (Number.isNaN(lastSeenMs)) return false;

  return nowMs - lastSeenMs <= staleAfterMs;
}

/**
 * Filters a user's registered devices to only those eligible to receive a push
 * notification for a new message in `newMessageConversationId`.
 */
export function selectEligiblePushDevices<T extends DevicePresenceRecord>(
  devices: readonly T[],
  newMessageConversationId: string,
  options: {
    pushEnabled?: boolean;
    messagesEnabled?: boolean;
    nowMs?: number;
    staleAfterMs?: number;
  } = {}
): T[] {
  if (options.pushEnabled === false || options.messagesEnabled === false) {
    return [];
  }

  const nowMs = options.nowMs ?? Date.now();
  const staleAfterMs = options.staleAfterMs ?? DEFAULT_STALE_PRESENCE_MS;

  return devices.filter((device) => {
    if (!device.expo_push_token || !device.expo_push_token.trim()) {
      return false;
    }
    return !shouldSuppressMessageNotification(
      device,
      newMessageConversationId,
      nowMs,
      staleAfterMs
    );
  });
}

export function extractConversationIdFromNotificationData(
  data: Record<string, unknown> | undefined | null
): string | null {
  if (!data) return null;

  if (typeof data.conversationId === 'string' && data.conversationId.trim()) {
    return data.conversationId.trim();
  }

  if (typeof data.route === 'string') {
    const match = data.route.match(/^\/chat\/([^/?#]+)/);
    if (match?.[1]) return match[1];
  }

  return null;
}

export class NotificationDeduplicator {
  private seen = new Map<string, number>();

  constructor(private readonly windowMs: number = 15_000) {}

  /**
   * Returns true if `key` has NOT been seen within `windowMs`, and records it.
   */
  shouldProcess(key: string | null | undefined, nowMs: number = Date.now()): boolean {
    if (!key) return true;
    this.prune(nowMs);
    const prev = this.seen.get(key);
    if (prev !== undefined && nowMs - prev < this.windowMs) {
      return false;
    }
    this.seen.set(key, nowMs);
    return true;
  }

  private prune(nowMs: number) {
    for (const [k, ts] of this.seen.entries()) {
      if (nowMs - ts >= this.windowMs) {
        this.seen.delete(k);
      }
    }
  }
}
