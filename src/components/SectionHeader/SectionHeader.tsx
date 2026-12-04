import React from 'react';
import { View, Text, Pressable, StyleSheet, ViewStyle } from 'react-native';
import { colors, spacing } from '../../tokens';

interface SectionHeaderProps {
  title: string;
  /** An optional action on the right — "See all", "Edit". */
  actionLabel?: string;
  onActionPress?: () => void;
  style?: ViewStyle;
}

/**
 * The amber overline that separates one part of a screen from the next.
 *
 * Twenty-three screens each declared this same style privately — same size,
 * same tracking, same colour — which is twenty-three chances for them to drift
 * apart, and is most of why the screens below Home never quite matched it.
 * Shared, they cannot drift.
 *
 * The right-hand action belongs to the header rather than to each screen,
 * because every screen that had one had built that row slightly differently.
 */
export function SectionHeader({ title, actionLabel, onActionPress, style }: SectionHeaderProps) {
  if (!actionLabel) {
    return <Text style={[styles.title, style]}>{title}</Text>;
  }
  return (
    <View style={[styles.row, style]}>
      <Text style={styles.title}>{title}</Text>
      <Pressable
        onPress={onActionPress}
        hitSlop={{ top: 14, bottom: 14, left: 14, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
      >
        <Text style={styles.action}>{actionLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 11,
    letterSpacing: 2,
    color: colors.semantic.awaiting,
    marginTop: spacing[2],
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  action: {
    fontFamily: 'Barlow-SemiBold',
    fontSize: 12,
    color: colors.text.secondary,
    marginTop: spacing[2],
  },
});
