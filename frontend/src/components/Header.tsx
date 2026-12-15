import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import OptionsModal from './OptionsModal';
import { colors, softShadow } from '../theme/theme';

export default function Header() {
  const [modalVisible, setModalVisible] = useState(false);
  const [initialMode, setInitialMode] = useState<'expense' | null>(null);
  const insets = useSafeAreaInsets();

  const openQuickPay = useCallback(() => {
    setInitialMode('expense');
    setModalVisible(true);
  }, []);

  const handleShortcutUrl = useCallback(
    (url: string | null) => {
      if (url && url.startsWith('expensetracker://quick-pay')) {
        openQuickPay();
      }
    },
    [openQuickPay]
  );

  useEffect(() => {
    Linking.getInitialURL().then(handleShortcutUrl).catch(() => {});
    const sub = Linking.addEventListener('url', (event) => handleShortcutUrl(event.url));
    return () => sub.remove();
  }, [handleShortcutUrl]);

  const openMenu = () => {
    setInitialMode(null);
    setModalVisible(true);
  };

  return (
    <View style={[styles.wrapper, { paddingTop: insets.top + 8 }]}>
      <View style={styles.row}>
        <View style={styles.brandRow}>
          <View style={styles.logoBadge}>
            <Ionicons name="wallet" size={20} color={colors.white} />
          </View>
          <View>
            <Text style={styles.title}>Expense Tracker</Text>
            <Text style={styles.subtitle}>Smart Money Manager</Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={openQuickPay}
            activeOpacity={0.75}
            style={[styles.payQuickBtn, softShadow]}
          >
            <Ionicons name="card-outline" size={17} color={colors.primary} />
            <Text style={styles.payQuickText}>Pay</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={openMenu}
            activeOpacity={0.75}
            style={[styles.menuBtn, softShadow]}
          >
            <Ionicons name="grid-outline" size={20} color={colors.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <OptionsModal
        visible={modalVisible}
        initialMode={initialMode}
        onClose={() => {
          setModalVisible(false);
          setInitialMode(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    backgroundColor: colors.bg,
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logoBadge: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    fontWeight: '500',
    marginTop: 1,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  payQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 42,
    paddingHorizontal: 13,
    borderRadius: 14,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: '#C7D2FE',
    marginRight: 8,
  },
  payQuickText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
    marginLeft: 5,
  },
  menuBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
