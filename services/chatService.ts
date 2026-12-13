import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import { PickedImageAsset, uploadChatImage } from '@/services/storageService';
import { ConversationPreview, Message, Profile } from '@/types/domain';

export async function getOrCreateConversation(friendId: string): Promise<string> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('get_or_create_conversation', {
    p_friend_id: friendId,
  });
  if (error) throw new Error(error.message);
  return String(data);
}

export async function getConversationPeer(
  conversationId: string,
  currentUserId: string
): Promise<Profile | null> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('conversation_members')
    .select('profile:profiles!conversation_members_user_id_fkey(*)')
    .eq('conversation_id', conversationId)
    .neq('user_id', currentUserId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as unknown as { profile: Profile | null } | null)?.profile ?? null;
}

export async function getConversations(currentUserId: string): Promise<ConversationPreview[]> {
  assertSupabaseConfigured();

  const { data: myMemberships, error: memErr } = await supabase
    .from('conversation_members')
    .select('conversation_id, conversations!inner(id, updated_at)')
    .eq('user_id', currentUserId);

  if (memErr) throw new Error(memErr.message);
  if (!myMemberships || myMemberships.length === 0) return [];

  const convIds = myMemberships.map((m) => m.conversation_id);

  // Only show conversations with accepted friends
  const { data: friendships, error: friendErr } = await supabase
    .from('friendships')
    .select('friend_id')
    .eq('user_id', currentUserId);

  if (friendErr) throw new Error(friendErr.message);
  const friendIds = new Set((friendships ?? []).map((f) => f.friend_id));

  const [peerRes, messagesRes] = await Promise.all([
    supabase
      .from('conversation_members')
      .select('conversation_id, user_id, profile:profiles!conversation_members_user_id_fkey(*)')
      .in('conversation_id', convIds)
      .neq('user_id', currentUserId),
    supabase
      .from('messages')
      .select('*')
      .in('conversation_id', convIds)
      .order('created_at', { ascending: false })
      .limit(400),
  ]);

  if (peerRes.error) throw new Error(peerRes.error.message);
  if (messagesRes.error) throw new Error(messagesRes.error.message);

  const peerByConv = new Map<string, Profile>();
  for (const row of peerRes.data ?? []) {
    const profile = (row as unknown as { profile: Profile | null }).profile;
    if (profile && friendIds.has(profile.id)) {
      peerByConv.set(row.conversation_id, profile);
    }
  }

  const lastMessageByConv = new Map<string, Message>();
  const unreadByConv = new Map<string, number>();

  for (const msg of (messagesRes.data ?? []) as Message[]) {
    if (!lastMessageByConv.has(msg.conversation_id)) {
      lastMessageByConv.set(msg.conversation_id, msg);
    }
    if (msg.sender_id !== currentUserId && !msg.read_at && !msg.deleted_at) {
      unreadByConv.set(msg.conversation_id, (unreadByConv.get(msg.conversation_id) ?? 0) + 1);
    }
  }

  const previews: ConversationPreview[] = [];
  for (const mem of myMemberships) {
    const friend = peerByConv.get(mem.conversation_id);
    if (!friend) continue;
    const conv = (mem as unknown as { conversations: { updated_at: string } }).conversations;
    const lastMessage = lastMessageByConv.get(mem.conversation_id) ?? null;

    previews.push({
      conversation_id: mem.conversation_id,
      friend,
      last_message: lastMessage,
      unread_count: unreadByConv.get(mem.conversation_id) ?? 0,
      updated_at: lastMessage?.created_at ?? conv.updated_at,
    });
  }

  previews.sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );

  return previews;
}

export async function getMessagesPage(
  conversationId: string,
  options: { limit?: number; beforeIso?: string } = {}
): Promise<{ messages: Message[]; hasMore: boolean }> {
  assertSupabaseConfigured();
  const limit = options.limit ?? 30;

  let query = supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit + 1);

  if (options.beforeIso) {
    query = query.lt('created_at', options.beforeIso);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Message[];
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  // Chronological ascending order for rendering
  page.reverse();

  return { messages: page, hasMore };
}

export async function sendTextMessage(
  conversationId: string,
  senderId: string,
  content: string
): Promise<Message> {
  assertSupabaseConfigured();
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('Message cannot be empty.');
  }

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      content: trimmed,
      message_type: 'text',
    })
    .select('*')
    .single();

  if (error) {
    if (error.message.toLowerCase().includes('row-level security')) {
      throw new Error('You can only send messages to accepted friends.');
    }
    throw new Error(error.message);
  }

  const saved = data as Message;
  supabase.functions
    ?.invoke?.('send-message-push', { body: { message_id: saved.id } })
    .catch(() => {});

  return saved;
}

export async function sendImageMessage(
  conversationId: string,
  senderId: string,
  asset: PickedImageAsset,
  caption?: string
): Promise<Message> {
  assertSupabaseConfigured();
  const mediaPath = await uploadChatImage(conversationId, senderId, asset);

  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      content: caption?.trim() || null,
      message_type: 'image',
      media_url: mediaPath,
    })
    .select('*')
    .single();

  if (error) {
    if (error.message.toLowerCase().includes('row-level security')) {
      throw new Error('You can only send messages to accepted friends.');
    }
    throw new Error(error.message);
  }

  const saved = data as Message;
  supabase.functions
    ?.invoke?.('send-message-push', { body: { message_id: saved.id } })
    .catch(() => {});

  return saved;
}

export async function deleteMessage(messageId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('delete_message', {
    p_message_id: messageId,
  });
  if (error) throw new Error(error.message);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('mark_conversation_read', {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message);
}

export async function markMessagesDelivered(conversationId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('mark_messages_delivered', {
    p_conversation_id: conversationId,
  });
  if (error) throw new Error(error.message);
}
