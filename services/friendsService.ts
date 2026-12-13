import { assertSupabaseConfigured, supabase } from '@/lib/supabase';
import {
  BlockedUser,
  FriendRequest,
  Profile,
  UserRelationshipInfo,
} from '@/types/domain';

export async function getFriends(userId: string): Promise<Profile[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('friendships')
    .select('friend:profiles!friendships_friend_id_fkey(*)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data ?? [])
    .map((row) => (row as unknown as { friend: Profile | null }).friend)
    .filter((p): p is Profile => Boolean(p));
}

export async function getFriendRequests(userId: string): Promise<{
  incoming: FriendRequest[];
  outgoing: FriendRequest[];
}> {
  assertSupabaseConfigured();
  const [incomingRes, outgoingRes] = await Promise.all([
    supabase
      .from('friend_requests')
      .select('*, sender:profiles!friend_requests_sender_id_fkey(*)')
      .eq('receiver_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
    supabase
      .from('friend_requests')
      .select('*, receiver:profiles!friend_requests_receiver_id_fkey(*)')
      .eq('sender_id', userId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  ]);

  if (incomingRes.error) throw new Error(incomingRes.error.message);
  if (outgoingRes.error) throw new Error(outgoingRes.error.message);

  return {
    incoming: (incomingRes.data ?? []) as FriendRequest[],
    outgoing: (outgoingRes.data ?? []) as FriendRequest[],
  };
}

export async function searchDiscoverUsers(query: string, limit = 25): Promise<Profile[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('search_discover_users', {
    p_query: query,
    p_limit: limit,
  });

  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

export async function getRelationshipInfo(
  currentUserId: string,
  targetUserId: string
): Promise<UserRelationshipInfo> {
  assertSupabaseConfigured();
  if (currentUserId === targetUserId) {
    return { state: 'friends' };
  }

  const [blockRes, friendRes, requestRes] = await Promise.all([
    supabase
      .from('blocked_users')
      .select('id, blocker_id')
      .or(
        `and(blocker_id.eq.${currentUserId},blocked_id.eq.${targetUserId}),and(blocker_id.eq.${targetUserId},blocked_id.eq.${currentUserId})`
      )
      .limit(1),
    supabase
      .from('friendships')
      .select('id')
      .eq('user_id', currentUserId)
      .eq('friend_id', targetUserId)
      .maybeSingle(),
    supabase
      .from('friend_requests')
      .select('id, sender_id, receiver_id, status')
      .or(
        `and(sender_id.eq.${currentUserId},receiver_id.eq.${targetUserId}),and(sender_id.eq.${targetUserId},receiver_id.eq.${currentUserId})`
      )
      .order('created_at', { ascending: false })
      .limit(1),
  ]);

  if (blockRes.error) throw new Error(blockRes.error.message);
  if (friendRes.error) throw new Error(friendRes.error.message);
  if (requestRes.error) throw new Error(requestRes.error.message);

  const blockRow = blockRes.data?.[0];
  if (blockRow) {
    return {
      state: 'blocked',
      blocked_by_me: blockRow.blocker_id === currentUserId,
    };
  }

  if (friendRes.data) {
    return { state: 'friends' };
  }

  const latestReq = requestRes.data?.[0];
  if (latestReq) {
    if (latestReq.status === 'pending') {
      return {
        state: latestReq.sender_id === currentUserId ? 'request_sent' : 'accept_request',
        request_id: latestReq.id,
      };
    }
    if (latestReq.status === 'rejected' && latestReq.sender_id === currentUserId) {
      return { state: 'request_rejected', request_id: latestReq.id };
    }
  }

  return { state: 'add_friend' };
}

export async function sendFriendRequest(receiverId: string): Promise<FriendRequest> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('send_friend_request', {
    p_receiver_id: receiverId,
  });

  if (error) throw new Error(error.message);
  return data as FriendRequest;
}

export async function respondFriendRequest(
  requestId: string,
  action: 'accept' | 'reject'
): Promise<{ status: string; conversation_id: string | null }> {
  assertSupabaseConfigured();
  const { data, error } = await supabase.rpc('respond_friend_request', {
    p_request_id: requestId,
    p_action: action,
  });

  if (error) throw new Error(error.message);
  return data as { status: string; conversation_id: string | null };
}

export async function cancelFriendRequest(requestId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('cancel_friend_request', {
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
}

export async function removeFriend(friendId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('remove_friend', {
    p_friend_id: friendId,
  });
  if (error) throw new Error(error.message);
}

export async function blockUser(targetId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('block_user', {
    p_target_id: targetId,
  });
  if (error) throw new Error(error.message);
}

export async function unblockUser(targetId: string): Promise<void> {
  assertSupabaseConfigured();
  const { error } = await supabase.rpc('unblock_user', {
    p_target_id: targetId,
  });
  if (error) throw new Error(error.message);
}

export async function getBlockedUsers(userId: string): Promise<BlockedUser[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('blocked_users')
    .select('*, blocked_profile:profiles!blocked_users_blocked_id_fkey(*)')
    .eq('blocker_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []) as BlockedUser[];
}
