import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  LayoutAnimation,
  GestureResponderEvent,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/theme';

export type NestedItem =
  | string
  | {
      label: string;
      children?: NestedItem[];
    };

interface OptionSectionProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  iconBg?: string;
  childrenItems?: NestedItem[];
  onSelect?: () => void;
  onChildSelect?: (label: string, parentLabel?: string) => void;
  expanded: boolean;
  onExpand: (label: string) => void;
  level?: number;
}

const OptionSection: React.FC<OptionSectionProps> = ({
  label,
  icon = 'ellipse-outline',
  iconColor = colors.primary,
  iconBg = colors.primarySoft,
  childrenItems,
  onSelect,
  onChildSelect,
  expanded,
  onExpand,
}) => {
  const [childExpanded, setChildExpanded] = useState<Record<string, boolean>>({});

  const handlePress = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    if (childrenItems) {
      onExpand(label);
    } else {
      onSelect?.();
    }
  };

  const handleChildExpand = (childLabel: string, e: GestureResponderEvent) => {
    e.stopPropagation();
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setChildExpanded((prev) => ({
      ...prev,
      [childLabel]: !prev[childLabel],
    }));
  };

  const renderChildren = (items: NestedItem[], parentLabel?: string, depth = 1) => {
    return items.map((item, index) => {
      if (typeof item === 'string') {
        return (
          <TouchableOpacity
            key={index}
            style={[styles.childRow, { paddingLeft: 18 + 16 * depth }]}
            onPress={() => onChildSelect?.(item, parentLabel)}
            activeOpacity={0.7}
          >
            <View style={styles.childDot} />
            <Text style={styles.childText}>{item}</Text>
            <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
          </TouchableOpacity>
        );
      }

      const isOpen = !!childExpanded[item.label];

      return (
        <View key={index}>
          <TouchableOpacity
            style={[styles.childRow, { paddingLeft: 18 + 16 * depth }]}
            activeOpacity={0.75}
            onPress={(e) => handleChildExpand(item.label, e)}
          >
            <View style={styles.childDot} />
            <Text style={[styles.childText, { fontWeight: '600' }]}>{item.label}</Text>
            {item.children && (
              <Ionicons
                name={isOpen ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.textMuted}
              />
            )}
          </TouchableOpacity>

          {isOpen && item.children && renderChildren(item.children, item.label, depth + 1)}
        </View>
      );
    });
  };

  return (
    <View style={styles.wrapper}>
      <TouchableOpacity
        style={[styles.row, expanded && styles.rowExpanded]}
        onPress={handlePress}
        activeOpacity={0.75}
      >
        <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
          <Ionicons name={icon} size={18} color={iconColor} />
        </View>

        <Text style={styles.label}>{label}</Text>

        <Ionicons
          name={childrenItems ? (expanded ? 'chevron-up' : 'chevron-down') : 'chevron-forward'}
          size={18}
          color={colors.textMuted}
        />
      </TouchableOpacity>

      {expanded && childrenItems && (
        <View style={styles.childrenBox}>
          {renderChildren(childrenItems, label)}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  rowExpanded: {
    borderColor: colors.border,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  label: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colors.text,
  },
  childrenBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: colors.border,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
    paddingVertical: 6,
  },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingRight: 14,
  },
  childDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
    marginRight: 10,
  },
  childText: {
    flex: 1,
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
  },
});

export default OptionSection;
