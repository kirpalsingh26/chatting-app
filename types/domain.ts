export type FriendRequestStatus = 'pending' | 'accepted' | 'rejected' | 'cancelled';

/**
 * Six canonical social relationship states between the current user and another user.
 */
export type RelationshipState =
  | 'add_friend'
  | 'request_sent'
  | 'accept_request'
  | 'friends'
  | 'request_rejected'
  | 'blocked';

export type MessageType = 'text' | 'image';

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

export type NotificationType =
  | 'friend_request'
  | 'friend_accepted'
  | 'new_message'
  | 'security_alert';

export interface Profile {
  id: string;
  username: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  bio: string | null;
  expo_push_token?: string | null;
  created_at: string;
  updated_at: string;
}

export interface FriendRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: FriendRequestStatus;
  created_at: string;
  updated_at: string;
  sender?: Profile;
  receiver?: Profile;
}

export interface Friendship {
  id: string;
  user_id: string;
  friend_id: string;
  created_at: string;
  friend?: Profile;
}

export interface Conversation {
  id: string;
  created_at: string;
  updated_at: string;
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  message_type: MessageType;
  media_url: string | null;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
  read_at: string | null;
  deleted_at: string | null;
  /** Client-only optimistic status */
  local_status?: MessageDeliveryStatus;
  local_id?: string;
}

export interface ConversationPreview {
  conversation_id: string;
  friend: Profile;
  last_message: Message | null;
  unread_count: number;
  updated_at: string;
}

export interface BlockedUser {
  id: string;
  blocker_id: string;
  blocked_id: string;
  created_at: string;
  blocked_profile?: Profile;
}

export interface AppNotification {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType;
  reference_id: string | null;
  is_read: boolean;
  created_at: string;
  actor?: Profile | null;
}

export interface NotificationPreferences {
  push_enabled: boolean;
  friend_requests: boolean;
  friend_accepted: boolean;
  messages: boolean;
  show_message_preview: boolean;
}

export interface PrivacyPreferences {
  searchable_by_username: boolean;
  searchable_by_name: boolean;
  show_online_status: boolean;
  send_read_receipts: boolean;
}

export interface UserRelationshipInfo {
  state: RelationshipState;
  request_id?: string | null;
  blocked_by_me?: boolean;
}
