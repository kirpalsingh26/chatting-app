// Supabase Edge Function: send-message-push
// Evaluates per-device active conversation eligibility server-side and dispatches
// Expo Push Notifications only to recipient devices NOT actively viewing the conversation.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

interface RequestPayload {
  message_id?: string;
  record?: { id?: string };
}

interface PushTarget {
  device_id: string;
  platform: string;
  expo_push_token: string;
  show_message_preview: boolean;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200 });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const webhookSecret = Deno.env.get('PUSH_WEBHOOK_SECRET') ?? '';

    if (!supabaseUrl || !serviceRoleKey) {
      return Response.json({ error: 'Missing Supabase env vars' }, { status: 500 });
    }

    const body = (await req.json()) as RequestPayload;
    const messageId = body.message_id ?? body.record?.id;
    if (!messageId) {
      return Response.json({ error: 'message_id is required' }, { status: 400 });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // Verify caller authorization: either valid DB webhook secret or authenticated message sender JWT
    const headerSecret = req.headers.get('x-webhook-secret');
    const authHeader = req.headers.get('Authorization');

    let callerUserId: string | null = null;
    const isValidWebhook = Boolean(webhookSecret && headerSecret === webhookSecret);

    if (!isValidWebhook) {
      if (!authHeader) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const userClient = createClient(supabaseUrl, anonKey || serviceRoleKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (userErr || !userData?.user) {
        return Response.json({ error: 'Unauthorized' }, { status: 401 });
      }
      callerUserId = userData.user.id;
    }

    const { data: message, error: msgErr } = await admin
      .from('messages')
      .select('id, conversation_id, sender_id, content, message_type, deleted_at')
      .eq('id', messageId)
      .single();

    if (msgErr || !message || message.deleted_at) {
      return Response.json({ skipped: true, reason: 'Message not found or deleted' });
    }

    if (callerUserId && message.sender_id !== callerUserId) {
      return Response.json({ error: 'Forbidden' }, { status: 403 });
    }

    const [{ data: members }, { data: senderProfile }] = await Promise.all([
      admin
        .from('conversation_members')
        .select('user_id')
        .eq('conversation_id', message.conversation_id)
        .neq('user_id', message.sender_id),
      admin
        .from('profiles')
        .select('full_name, username')
        .eq('id', message.sender_id)
        .single(),
    ]);

    const recipientId = members?.[0]?.user_id as string | undefined;
    if (!recipientId) {
      return Response.json({ skipped: true, reason: 'No recipient found' });
    }

    const { data: targets, error: targetErr } = await admin.rpc(
      'get_eligible_message_push_targets',
      {
        p_recipient_id: recipientId,
        p_conversation_id: message.conversation_id,
        p_stale_after_seconds: 90,
      }
    );

    if (targetErr) {
      return Response.json({ error: targetErr.message }, { status: 500 });
    }

    const eligibleTargets = (targets ?? []) as PushTarget[];
    if (eligibleTargets.length === 0) {
      return Response.json({
        sent: 0,
        suppressed: true,
        reason: 'Recipient actively viewing conversation or push disabled',
      });
    }

    const senderName = senderProfile?.full_name ?? 'New Message';
    const messagesToSend: Array<{
      target: PushTarget;
      payload: Record<string, unknown>;
    }> = [];

    for (const target of eligibleTargets) {
      // Idempotent deduplication check per (message_id, user_id, device_id)
      const { error: logErr } = await admin.from('push_delivery_logs').insert({
        message_id: message.id,
        user_id: recipientId,
        device_id: target.device_id,
        status: 'queued',
      });

      if (logErr) {
        // Unique violation => already dispatched for this message & device
        continue;
      }

      const previewBody = target.show_message_preview
        ? message.message_type === 'image'
          ? 'Sent you a photo'
          : message.content || 'Sent you a message'
        : 'Sent you a new message';

      messagesToSend.push({
        target,
        payload: {
          to: target.expo_push_token,
          sound: 'default',
          channelId: 'messages',
          priority: 'high',
          title: senderName,
          body: previewBody,
          data: {
            type: 'new_message',
            messageId: message.id,
            conversationId: message.conversation_id,
            route: `/chat/${message.conversation_id}`,
          },
        },
      });
    }

    if (messagesToSend.length === 0) {
      return Response.json({ sent: 0, deduplicated: true });
    }

    const expoRes = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(messagesToSend.map((m) => m.payload)),
    });

    const expoJson = await expoRes.json();

    return Response.json({
      sent: messagesToSend.length,
      expo: expoJson,
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : 'Unexpected error' },
      { status: 500 }
    );
  }
});
