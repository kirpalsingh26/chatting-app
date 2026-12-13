/// <reference types="jest" />
/**
 * Stateful end-to-end flow tests verifying Connect's authentication, friend requests,
 * friendship creation, real-time messaging, read receipts, blocking, and security guards.
 */

type ProfileRow = {
  id: string;
  username: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  bio: string | null;
  created_at: string;
  updated_at: string;
};

type FriendReqRow = {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'cancelled';
  created_at: string;
  updated_at: string;
};

type FriendshipRow = { id: string; user_id: string; friend_id: string; created_at: string };
type ConvRow = { id: string; created_at: string; updated_at: string };
type MemberRow = { id: string; conversation_id: string; user_id: string; joined_at: string };
type MsgRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  message_type: 'text' | 'image';
  media_url: string | null;
  created_at: string;
  updated_at: string;
  delivered_at: string | null;
  read_at: string | null;
  deleted_at: string | null;
};
type BlockRow = { id: string; blocker_id: string; blocked_id: string; created_at: string };
type NotifRow = {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: string;
  reference_id: string | null;
  is_read: boolean;
  created_at: string;
};

const db = {
  currentUserId: null as string | null,
  seq: 1,
  users: [] as Array<{ id: string; email: string; password: string }>,
  profiles: [] as ProfileRow[],
  friend_requests: [] as FriendReqRow[],
  friendships: [] as FriendshipRow[],
  conversations: [] as ConvRow[],
  conversation_members: [] as MemberRow[],
  messages: [] as MsgRow[],
  blocked_users: [] as BlockRow[],
  notifications: [] as NotifRow[],
};

function nextId(prefix: string) {
  db.seq += 1;
  return `${prefix}-${db.seq}`;
}

function isBlockedBetween(a: string, b: string) {
  return db.blocked_users.some(
    (x) => (x.blocker_id === a && x.blocked_id === b) || (x.blocker_id === b && x.blocked_id === a)
  );
}

function areFriends(a: string, b: string) {
  return db.friendships.some((f) => f.user_id === a && f.friend_id === b);
}

function makeQueryBuilder(table: keyof typeof db) {
  const filters: Array<(row: Record<string, unknown>) => boolean> = [];
  let orderField: string | null = null;
  let ascending = true;
  let limitCount: number | null = null;
  let headCount = false;

  const execSelect = () => {
    let rows = [...((db[table] as unknown) as Array<Record<string, unknown>>)];
    rows = rows.filter((r) => filters.every((fn) => fn(r)));

    if (table === 'friendships') {
      rows = rows.map((r) => ({
        ...r,
        friend: db.profiles.find((p) => p.id === r.friend_id) ?? null,
      }));
    } else if (table === 'friend_requests') {
      rows = rows.map((r) => ({
        ...r,
        sender: db.profiles.find((p) => p.id === r.sender_id) ?? null,
        receiver: db.profiles.find((p) => p.id === r.receiver_id) ?? null,
      }));
    } else if (table === 'conversation_members') {
      rows = rows.map((r) => ({
        ...r,
        conversations: db.conversations.find((c) => c.id === r.conversation_id) ?? null,
        profile: db.profiles.find((p) => p.id === r.user_id) ?? null,
      }));
    } else if (table === 'blocked_users') {
      rows = rows.map((r) => ({
        ...r,
        blocked_profile: db.profiles.find((p) => p.id === r.blocked_id) ?? null,
      }));
    } else if (table === 'notifications') {
      rows = rows.map((r) => ({
        ...r,
        actor: db.profiles.find((p) => p.id === r.actor_id) ?? null,
      }));
    }

    if (orderField) {
      const f = orderField;
      rows.sort((a, b) => {
        const av = String(a[f] ?? '');
        const bv = String(b[f] ?? '');
        return ascending ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    if (limitCount !== null) {
      rows = rows.slice(0, limitCount);
    }
    return rows;
  };

  const builder = {
    select: (_cols?: string, opts?: { count?: string; head?: boolean }) => {
      if (opts?.head) headCount = true;
      return builder;
    },
    eq: (col: string, val: unknown) => {
      filters.push((r) => r[col] === val);
      return builder;
    },
    neq: (col: string, val: unknown) => {
      filters.push((r) => r[col] !== val);
      return builder;
    },
    in: (col: string, vals: unknown[]) => {
      filters.push((r) => vals.includes(r[col]));
      return builder;
    },
    lt: (col: string, val: string) => {
      filters.push((r) => String(r[col] ?? '') < val);
      return builder;
    },
    or: (expr: string) => {
      // Supports `and(a.eq.X,b.eq.Y),and(a.eq.Y,b.eq.X)`
      const parts = expr.split('),and(').map((s) => s.replace(/^and\(/, '').replace(/\)$/, ''));
      filters.push((r) =>
        parts.some((clause) =>
          clause.split(',').every((cond) => {
            const [col, op, val] = cond.split('.');
            return op === 'eq' ? String(r[col]) === val : true;
          })
        )
      );
      return builder;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderField = col;
      ascending = opts?.ascending ?? true;
      return builder;
    },
    limit: (n: number) => {
      limitCount = n;
      return builder;
    },
    maybeSingle: async () => {
      const rows = execSelect();
      return { data: rows[0] ?? null, error: null };
    },
    single: async () => {
      const rows = execSelect();
      if (!rows[0]) return { data: null, error: { message: 'Not found' } };
      return { data: rows[0], error: null };
    },
    insert: (payload: Record<string, unknown>) => ({
      select: () => ({
        single: async () => {
          if (table === 'messages') {
            const convId = String(payload.conversation_id);
            const senderId = String(payload.sender_id);
            const peer = db.conversation_members.find(
              (m) => m.conversation_id === convId && m.user_id !== senderId
            );
            if (!peer || !areFriends(senderId, peer.user_id) || isBlockedBetween(senderId, peer.user_id)) {
              return { data: null, error: { message: 'new row violates row-level security policy' } };
            }
            const now = new Date(Date.now() + db.seq * 1000).toISOString();
            const row: MsgRow = {
              id: nextId('msg'),
              conversation_id: convId,
              sender_id: senderId,
              content: (payload.content as string | null) ?? null,
              message_type: (payload.message_type as 'text' | 'image') ?? 'text',
              media_url: (payload.media_url as string | null) ?? null,
              created_at: now,
              updated_at: now,
              delivered_at: null,
              read_at: null,
              deleted_at: null,
            };
            db.messages.push(row);
            const conv = db.conversations.find((c) => c.id === convId);
            if (conv) conv.updated_at = now;
            db.notifications.push({
              id: nextId('notif'),
              user_id: peer.user_id,
              actor_id: senderId,
              type: 'new_message',
              reference_id: convId,
              is_read: false,
              created_at: now,
            });
            return { data: row, error: null };
          }
          return { data: null, error: { message: 'Unsupported insert' } };
        },
      }),
    }),
    then: (resolve: (res: { data: unknown; count?: number; error: null }) => void) => {
      const rows = execSelect();
      resolve(headCount ? { data: null, count: rows.length, error: null } : { data: rows, error: null });
    },
  };
  return builder;
}

const mockSupabase = {
  auth: {
    signUp: async ({ email, password, options }: { email: string; password: string; options: { data: { username: string; full_name: string } } }) => {
      if (db.users.some((u) => u.email === email)) {
        return { data: { user: null, session: null }, error: { message: 'User already registered' } };
      }
      const id = nextId('user');
      const now = new Date().toISOString();
      db.users.push({ id, email, password });
      db.profiles.push({
        id,
        username: options.data.username,
        full_name: options.data.full_name,
        email,
        avatar_url: null,
        bio: '',
        created_at: now,
        updated_at: now,
      });
      db.currentUserId = id;
      return { data: { user: { id, email }, session: { access_token: `tok-${id}`, user: { id, email } } }, error: null };
    },
    signInWithPassword: async ({ email, password }: { email: string; password: string }) => {
      const user = db.users.find((u) => u.email === email && u.password === password);
      if (!user) {
        return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };
      }
      db.currentUserId = user.id;
      return { data: { user: { id: user.id, email: user.email }, session: { access_token: `tok-${user.id}`, user } }, error: null };
    },
    signOut: async () => {
      db.currentUserId = null;
      return { error: null };
    },
  },
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    const uid = db.currentUserId;
    switch (fn) {
      case 'is_username_available': {
        const target = String(args.p_username).toLowerCase();
        return { data: !db.profiles.some((p) => p.username === target), error: null };
      }
      case 'resolve_login_email': {
        const clean = String(args.p_identifier).toLowerCase().replace(/^@/, '');
        const p = db.profiles.find((x) => x.username === clean);
        return { data: p?.email ?? null, error: null };
      }
      case 'search_discover_users': {
        const q = String(args.p_query ?? '').toLowerCase().replace(/^@/, '');
        const list = db.profiles.filter(
          (p) =>
            p.id !== uid &&
            (!uid || !isBlockedBetween(uid, p.id)) &&
            (q === '' || p.username.includes(q) || p.full_name.toLowerCase().includes(q))
        );
        return { data: list, error: null };
      }
      case 'send_friend_request': {
        const receiverId = String(args.p_receiver_id);
        if (!uid) return { data: null, error: { message: 'Authentication required' } };
        if (receiverId === uid) return { data: null, error: { message: 'You cannot send a friend request to yourself' } };
        if (isBlockedBetween(uid, receiverId)) return { data: null, error: { message: 'Unable to send friend request to this user' } };
        if (areFriends(uid, receiverId)) return { data: null, error: { message: 'You are already friends with this user' } };
        const dup = db.friend_requests.find(
          (r) => r.status === 'pending' && r.sender_id === uid && r.receiver_id === receiverId
        );
        if (dup) return { data: null, error: { message: 'Friend request already sent' } };
        const now = new Date().toISOString();
        const req: FriendReqRow = { id: nextId('req'), sender_id: uid, receiver_id: receiverId, status: 'pending', created_at: now, updated_at: now };
        db.friend_requests.push(req);
        db.notifications.push({ id: nextId('notif'), user_id: receiverId, actor_id: uid, type: 'friend_request', reference_id: req.id, is_read: false, created_at: now });
        return { data: req, error: null };
      }
      case 'respond_friend_request': {
        const reqId = String(args.p_request_id);
        const action = String(args.p_action);
        const req = db.friend_requests.find((r) => r.id === reqId);
        if (!req || req.receiver_id !== uid || req.status !== 'pending') {
          return { data: null, error: { message: 'Invalid friend request operation' } };
        }
        if (action === 'reject') {
          req.status = 'rejected';
          return { data: { status: 'rejected', conversation_id: null }, error: null };
        }
        req.status = 'accepted';
        const now = new Date().toISOString();
        db.friendships.push(
          { id: nextId('fr'), user_id: req.sender_id, friend_id: req.receiver_id, created_at: now },
          { id: nextId('fr'), user_id: req.receiver_id, friend_id: req.sender_id, created_at: now }
        );
        const convId = nextId('conv');
        db.conversations.push({ id: convId, created_at: now, updated_at: now });
        db.conversation_members.push(
          { id: nextId('cm'), conversation_id: convId, user_id: req.sender_id, joined_at: now },
          { id: nextId('cm'), conversation_id: convId, user_id: req.receiver_id, joined_at: now }
        );
        db.notifications.push({ id: nextId('notif'), user_id: req.sender_id, actor_id: uid, type: 'friend_accepted', reference_id: convId, is_read: false, created_at: now });
        return { data: { status: 'accepted', conversation_id: convId }, error: null };
      }
      case 'get_or_create_conversation': {
        const friendId = String(args.p_friend_id);
        if (!uid || !areFriends(uid, friendId) || isBlockedBetween(uid, friendId)) {
          return { data: null, error: { message: 'You can only message accepted friends' } };
        }
        const existing = db.conversation_members.find(
          (m1) =>
            m1.user_id === uid &&
            db.conversation_members.some((m2) => m2.conversation_id === m1.conversation_id && m2.user_id === friendId)
        );
        return { data: existing?.conversation_id ?? null, error: null };
      }
      case 'mark_conversation_read': {
        const convId = String(args.p_conversation_id);
        const now = new Date().toISOString();
        db.messages.forEach((m) => {
          if (m.conversation_id === convId && m.sender_id !== uid && !m.read_at) {
            m.delivered_at = m.delivered_at ?? now;
            m.read_at = now;
          }
        });
        return { data: null, error: null };
      }
      case 'remove_friend': {
        const friendId = String(args.p_friend_id);
        db.friendships = db.friendships.filter(
          (f) => !((f.user_id === uid && f.friend_id === friendId) || (f.user_id === friendId && f.friend_id === uid))
        );
        return { data: null, error: null };
      }
      case 'block_user': {
        const targetId = String(args.p_target_id);
        if (uid) {
          db.blocked_users.push({ id: nextId('blk'), blocker_id: uid, blocked_id: targetId, created_at: new Date().toISOString() });
          db.friendships = db.friendships.filter(
            (f) => !((f.user_id === uid && f.friend_id === targetId) || (f.user_id === targetId && f.friend_id === uid))
          );
        }
        return { data: null, error: null };
      }
      case 'delete_message': {
        const msgId = String(args.p_message_id);
        const msg = db.messages.find((m) => m.id === msgId && m.sender_id === uid);
        if (!msg) return { data: null, error: { message: 'Message not found or unauthorized' } };
        msg.deleted_at = new Date().toISOString();
        msg.content = null;
        return { data: null, error: null };
      }
      default:
        return { data: null, error: { message: `Unknown RPC ${fn}` } };
    }
  },
  from: (table: keyof typeof db) => makeQueryBuilder(table),
};

jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
}));

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: true,
  assertSupabaseConfigured: () => {},
  supabase: mockSupabase,
}));

jest.mock('expo-linking', () => ({
  createURL: (path: string) => `connect://${path.replace(/^\//, '')}`,
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn(),
}));

import {
  checkUsernameAvailable,
  loginWithEmailOrUsername,
  registerUser,
} from '@/services/authService';
import {
  deleteMessage,
  getConversations,
  getMessagesPage,
  markConversationRead,
  sendTextMessage,
} from '@/services/chatService';
import {
  blockUser,
  getFriendRequests,
  getFriends,
  getRelationshipInfo,
  removeFriend,
  respondFriendRequest,
  searchDiscoverUsers,
  sendFriendRequest,
} from '@/services/friendsService';

describe('Complete Connect social and real-time messaging journey', () => {
  test('executes registration, friend requests, chat, receipts, removal, and blocking guards', async () => {
    // 1. User A creates an account
    const resA = await registerUser({
      fullName: 'Kirpal Singh',
      username: 'kirpal123',
      email: 'kirpal@connect.app',
      password: 'Password1',
    });
    const userA = resA.user!.id;

    // Duplicate username rejected
    expect(await checkUsernameAvailable('kirpal123')).toBe(false);
    await expect(
      registerUser({
        fullName: 'Another User',
        username: 'kirpal123',
        email: 'other@connect.app',
        password: 'Password1',
      })
    ).rejects.toThrow(/already taken/);

    // 2. User B creates an account
    const resB = await registerUser({
      fullName: 'Maya Patel',
      username: 'maya_p',
      email: 'maya@connect.app',
      password: 'Password1',
    });
    const userB = resB.user!.id;

    // Invalid login rejected
    await expect(loginWithEmailOrUsername('@kirpal123', 'WrongPass9')).rejects.toThrow(
      /Invalid login credentials/
    );

    // 3. User A logs in by username
    await loginWithEmailOrUsername('@kirpal123', 'Password1');
    expect(db.currentUserId).toBe(userA);

    // Prevent sending friend request to self
    await expect(sendFriendRequest(userA)).rejects.toThrow(/yourself/);

    // 4. User A searches for User B by username and inspects relationship
    const searchResults = await searchDiscoverUsers('maya_p');
    expect(searchResults.map((p) => p.username)).toEqual(['maya_p']);
    expect((await getRelationshipInfo(userA, userB)).state).toBe('add_friend');

    // 5. User A sends a friend request -> duplicate prevented
    const req1 = await sendFriendRequest(userB);
    expect((await getRelationshipInfo(userA, userB)).state).toBe('request_sent');
    await expect(sendFriendRequest(userB)).rejects.toThrow(/already sent/);

    // 6. User B logs in, sees incoming request, rejects it first, then accepts a fresh one
    await loginWithEmailOrUsername('maya@connect.app', 'Password1');
    const bRequests = await getFriendRequests(userB);
    expect(bRequests.incoming).toHaveLength(1);
    await respondFriendRequest(req1.id, 'reject');

    await loginWithEmailOrUsername('@kirpal123', 'Password1');
    expect((await getRelationshipInfo(userA, userB)).state).toBe('request_rejected');

    const req2 = await sendFriendRequest(userB);
    await loginWithEmailOrUsername('@maya_p', 'Password1');
    const acceptRes = await respondFriendRequest(req2.id, 'accept');
    expect(acceptRes.status).toBe('accepted');
    expect(acceptRes.conversation_id).toBeTruthy();

    const convId = acceptRes.conversation_id!;

    // 7. Both users appear in each other's friend lists and have the conversation
    expect((await getFriends(userB)).map((f) => f.id)).toContain(userA);
    expect((await getFriends(userA)).map((f) => f.id)).toContain(userB);

    // 8. User A sends a message -> User B sees unread count = 1, reads it, and replies
    await loginWithEmailOrUsername('@kirpal123', 'Password1');
    const m1 = await sendTextMessage(convId, userA, 'Hey Maya! Welcome to Connect.');

    await loginWithEmailOrUsername('@maya_p', 'Password1');
    const bConvsBefore = await getConversations(userB);
    expect(bConvsBefore).toHaveLength(1);
    expect(bConvsBefore[0].unread_count).toBe(1);

    await markConversationRead(convId);
    const bConvsAfter = await getConversations(userB);
    expect(bConvsAfter[0].unread_count).toBe(0);

    const page = await getMessagesPage(convId);
    expect(page.messages).toHaveLength(1);
    expect(page.messages[0].read_at).toBeTruthy();

    const m2 = await sendTextMessage(convId, userB, 'Hey Kirpal! Great to be here.');
    expect(m2.content).toBe('Hey Kirpal! Great to be here.');

    // Soft-delete own message works, deleting someone else's fails
    await expect(deleteMessage(m1.id)).rejects.toThrow(/unauthorized/);
    await deleteMessage(m2.id);

    // 9. Removing friendship immediately blocks messaging
    await removeFriend(userA);
    await expect(sendTextMessage(convId, userB, 'Should fail')).rejects.toThrow(
      /accepted friends/
    );

    // 10. Blocking user prevents friend requests & hides from discovery
    await blockUser(userA);
    expect((await getRelationshipInfo(userB, userA)).state).toBe('blocked');
    await loginWithEmailOrUsername('@kirpal123', 'Password1');
    await expect(sendFriendRequest(userB)).rejects.toThrow(/Unable to send friend request/);
    expect(await searchDiscoverUsers('maya_p')).toHaveLength(0);
  });
});
