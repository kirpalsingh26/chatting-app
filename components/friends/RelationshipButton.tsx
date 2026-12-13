import {
  Ban,
  Check,
  Clock,
  MessageCircle,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react-native';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { Colors, Radius, Spacing, Typography } from '@/constants/theme';
import { UserRelationshipInfo } from '@/types/domain';

interface RelationshipButtonProps {
  relationship: UserRelationshipInfo;
  loading?: boolean;
  compact?: boolean;
  onAddFriend: () => void;
  onCancelRequest: () => void;
  onAcceptRequest: () => void;
  onRejectRequest: () => void;
  onMessage: () => void;
  onUnblock?: () => void;
}

export function RelationshipButton({
  relationship,
  loading = false,
  compact = false,
  onAddFriend,
  onCancelRequest,
  onAcceptRequest,
  onRejectRequest,
  onMessage,
  onUnblock,
}: RelationshipButtonProps) {
  const size = compact ? 'sm' : 'md';

  switch (relationship.state) {
    case 'add_friend':
      return (
        <Button
          title="Add Friend"
          onPress={onAddFriend}
          loading={loading}
          size={size}
          fullWidth={!compact}
          leftIcon={<UserPlus size={16} color={Colors.white} />}
        />
      );

    case 'request_sent':
      return (
        <Button
          title="Request Sent"
          onPress={onCancelRequest}
          loading={loading}
          variant="secondary"
          size={size}
          fullWidth={!compact}
          leftIcon={<Clock size={16} color={Colors.primary} />}
        />
      );

    case 'accept_request':
      return (
        <View style={styles.dualRow}>
          <Button
            title="Accept"
            onPress={onAcceptRequest}
            loading={loading}
            size={size}
            fullWidth={false}
            style={styles.flexBtn}
            leftIcon={<Check size={16} color={Colors.white} />}
          />
          <Button
            title={compact ? '' : 'Decline'}
            onPress={onRejectRequest}
            disabled={loading}
            variant="outline"
            size={size}
            fullWidth={false}
            accessibilityLabel="Decline friend request"
            leftIcon={<X size={16} color={Colors.secondaryText} />}
          />
        </View>
      );

    case 'friends':
      return (
        <Button
          title={compact ? 'Friends' : 'Message'}
          onPress={onMessage}
          loading={loading}
          variant={compact ? 'secondary' : 'primary'}
          size={size}
          fullWidth={!compact}
          leftIcon={
            compact ? (
              <UserCheck size={16} color={Colors.primary} />
            ) : (
              <MessageCircle size={16} color={Colors.white} />
            )
          }
        />
      );

    case 'request_rejected':
      return (
        <View style={styles.statusPill}>
          <Text style={styles.rejectedText}>Request Rejected</Text>
        </View>
      );

    case 'blocked':
      return relationship.blocked_by_me && onUnblock ? (
        <Button
          title="Unblock"
          onPress={onUnblock}
          loading={loading}
          variant="outline"
          size={size}
          fullWidth={!compact}
          leftIcon={<Ban size={16} color={Colors.error} />}
        />
      ) : (
        <View style={[styles.statusPill, styles.blockedPill]}>
          <Ban size={14} color={Colors.error} />
          <Text style={styles.blockedText}>Blocked</Text>
        </View>
      );
  }
}

const styles = StyleSheet.create({
  dualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  flexBtn: {
    flex: 1,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.secondaryBackground,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 10,
  },
  rejectedText: {
    ...Typography.captionMedium,
    color: Colors.secondaryText,
  },
  blockedPill: {
    backgroundColor: Colors.errorLight,
    borderColor: '#FECACA',
  },
  blockedText: {
    ...Typography.captionMedium,
    color: Colors.error,
  },
});
