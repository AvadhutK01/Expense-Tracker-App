import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
  FlatList,
  Image,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import Toast from 'react-native-toast-message';
import { Ionicons } from '@expo/vector-icons';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import SendIntentAndroid from 'react-native-send-intent';
import * as Clipboard from 'expo-clipboard';
import { useDashboard } from '../context/DashboardContext';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, formatINR } from '../theme/theme';

const PAYTM_PACKAGE = 'net.one97.paytm';

type ExpensePaymentProps = {
  type: 'online' | 'offline';
  onBack: () => void;
  onSuccess?: () => void;
  isLoanPayment?: boolean;
  hideBackButton?: boolean;
  initialAmount?: string;
  initialNote?: string;
};

interface InstalledApp {
  appName: string;
  packageName: string;
  icon?: string;
}

const ExpensePayment: React.FC<ExpensePaymentProps> = ({
  type,
  onBack,
  onSuccess,
  isLoanPayment = false,
  hideBackButton = false,
  initialAmount = '',
  initialNote = '',
}) => {
  const [paymentType, setPaymentType] = useState<'online' | 'offline'>(type);
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [amount, setAmount] = useState(initialAmount);
  const [transactionNote, setTransactionNote] = useState(initialNote);

  useEffect(() => {
    setPaymentType(type);
  }, [type]);

  useEffect(() => {
    if (initialAmount) setAmount(initialAmount);
    if (initialNote !== undefined) setTransactionNote(initialNote);
  }, [initialAmount, initialNote]);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);

  const { showUPIScanner, refreshDashboard } = useDashboard();
  const [frequentApps, setFrequentApps] = useState<InstalledApp[]>([]);
  const [showAppModal, setShowAppModal] = useState(false);

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      const res = await apiClient.get(endpoints.categoryEndpoint);
      const filtered = res.data.categories.filter(
        (c: any) => c.amount > 0 && c.name.toLowerCase() !== 'loan' && c.isUsedForExpense !== false
      );
      setCategories(filtered);
    } catch {
      Toast.show({ type: 'error', text1: 'Failed to load categories' });
    } finally {
      setLoading(false);
    }
  };

  const loadFrequentApps = async (): Promise<InstalledApp[]> => {
    try {
      const data = await AsyncStorage.getItem('@frequent_apps');
      if (!data) return [];
      const parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item: any) => typeof item === 'object' && item !== null && item.packageName);
    } catch (err) {
      console.error('Error loading frequent apps:', err);
      return [];
    }
  };

  const launchPaytmFallback = async () => {
    try {
      await SendIntentAndroid.openApp(PAYTM_PACKAGE, {});
    } catch {
      Toast.show({ type: 'error', text1: 'Could not launch Paytm' });
    }
  };

  const openSelectedApp = async (pkg: string) => {
    setShowAppModal(false);
    try {
      await Clipboard.setStringAsync(amount);
      Toast.show({
        type: 'info',
        text1: `₹${amount} copied — paste in app`,
      });
      await SendIntentAndroid.openApp(pkg, {});
      if (onSuccess) onSuccess();
    } catch {
      Toast.show({ type: 'error', text1: 'Unable to open app' });
    }
  };

  const handlePayment = async () => {
    const selected = categories.find((c) => c.name === selectedCategory);
    const amountNum = Number(amount);

    if (!selectedCategory || isNaN(amountNum) || amountNum <= 0) {
      Toast.show({ type: 'error', text1: 'Please enter valid category and amount' });
      return;
    }

    if (selected?.name.toLowerCase() !== 'loan' && amountNum > selected!.amount) {
      Toast.show({ type: 'error', text1: `Amount exceeds balance for ${selected?.name}` });
      return;
    }

    setSubmitting(true);
    try {
      if (paymentType === 'online') {
        const apps = await loadFrequentApps();
        if (apps.length === 0) {
          Toast.show({ type: 'info', text1: 'Please add an app in Redirection Apps first' });
          setSubmitting(false);
          return;
        }
        setFrequentApps(apps);
      }

      if (isLoanPayment) {
        await apiClient.post(endpoints.payLoanEndpoint, {
          name: selectedCategory,
          amount: amountNum,
          transaction_note: transactionNote,
        });
      } else {
        await apiClient.patch(endpoints.categoryEndpoint, {
          name: selectedCategory,
          amount: amountNum,
          type: selectedCategory.toLowerCase() === 'loan' ? 'add' : 'subtract',
          transaction_note: transactionNote,
        });
      }

      Toast.show({ type: 'success', text1: 'Payment processed successfully' });
      refreshDashboard();

      if (paymentType === 'online') {
        await Clipboard.setStringAsync(amount);
        if (process.env.EXPO_PUBLIC_IS_UPI_ENABLED === 'true') {
          Toast.show({
            type: 'info',
            text1: `₹${amount} copied — paste in UPI app`,
          });
          showUPIScanner(amount, launchPaytmFallback);
          return;
        }
        setShowAppModal(true);
        return;
      }

      if (onSuccess) setTimeout(onSuccess, 1800);
    } catch (err: any) {
      Toast.show({ type: 'error', text1: err?.response?.data?.message || 'Payment failed' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View>
      {!hideBackButton && (
        <TouchableOpacity
          onPress={() => {
            Keyboard.dismiss();
            onBack();
          }}
          style={styles.backRow}
        >
          <Ionicons name="arrow-back" size={16} color={colors.primary} />
          <Text style={styles.backText}>Back to Actions</Text>
        </TouchableOpacity>
      )}

      <View style={styles.typeSwitchWrap}>
        <TouchableOpacity
          onPress={() => setPaymentType('online')}
          style={[styles.typeSwitchBtn, paymentType === 'online' && styles.typeSwitchBtnActive]}
        >
          <Text style={[styles.typeSwitchText, paymentType === 'online' && styles.typeSwitchTextActive]}>
            Online
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setPaymentType('offline')}
          style={[styles.typeSwitchBtn, paymentType === 'offline' && styles.typeSwitchBtnActive]}
        >
          <Text style={[styles.typeSwitchText, paymentType === 'offline' && styles.typeSwitchTextActive]}>
            Offline
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.label}>Category</Text>
      <View style={styles.pickerWrap}>
        <Picker
          selectedValue={selectedCategory}
          onValueChange={(val) => setSelectedCategory(val)}
          style={styles.picker}
          dropdownIconColor={colors.textSecondary}
        >
          <Picker.Item label="Select category..." value="" />
          {categories.map((cat: any, idx: number) => (
            <Picker.Item key={idx} label={`${cat.name} (${formatINR(cat.amount)})`} value={cat.name} />
          ))}
        </Picker>
      </View>

      <Text style={styles.label}>Amount (₹)</Text>
      <TextInput
        style={styles.input}
        keyboardType="numeric"
        placeholder="0.00"
        placeholderTextColor={colors.textMuted}
        value={amount}
        onChangeText={setAmount}
      />

      {!isLoanPayment && (
        <>
          <Text style={styles.label}>Note (Optional)</Text>
          <TextInput
            style={[styles.input, { marginBottom: 20 }]}
            placeholder="What was this payment for?"
            placeholderTextColor={colors.textMuted}
            value={transactionNote}
            onChangeText={setTransactionNote}
          />
        </>
      )}

      <TouchableOpacity
        onPress={handlePayment}
        disabled={submitting}
        activeOpacity={0.85}
        style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
      >
        <Text style={styles.submitText}>
          {submitting ? 'Processing...' : isLoanPayment ? 'Confirm Loan Payment' : 'Confirm Payment'}
        </Text>
      </TouchableOpacity>

      <Modal visible={showAppModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.appPickerCard}>
            <Text style={styles.appPickerTitle}>Choose Payment App</Text>
            <FlatList
              data={frequentApps}
              keyExtractor={(item) => item.packageName}
              numColumns={3}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.appItem}
                  onPress={() => openSelectedApp(item.packageName)}
                >
                  {item.icon ? (
                    <Image source={{ uri: item.icon }} style={styles.appIcon} resizeMode="cover" />
                  ) : (
                    <View style={styles.appFallback}>
                      <Text style={styles.appFallbackText}>{item.appName[0]}</Text>
                    </View>
                  )}
                  <Text style={styles.appName} numberOfLines={1}>
                    {item.appName}
                  </Text>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  loader: {
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  backText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  typeSwitchWrap: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: 12,
    padding: 3,
    marginBottom: 14,
  },
  typeSwitchBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  typeSwitchBtnActive: {
    backgroundColor: colors.surface,
  },
  typeSwitchText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  typeSwitchTextActive: {
    color: colors.primary,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
  },
  pickerWrap: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.bg,
    marginBottom: 14,
    justifyContent: 'center',
  },
  picker: {
    height: 54,
    width: '100%',
    color: colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.bg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: colors.text,
    marginBottom: 14,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  submitText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  appPickerCard: {
    backgroundColor: colors.surface,
    width: '88%',
    borderRadius: 24,
    padding: 20,
  },
  appPickerTitle: {
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 14,
  },
  appItem: {
    width: '33.33%',
    padding: 8,
    alignItems: 'center',
  },
  appIcon: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: colors.border,
  },
  appFallback: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appFallbackText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 18,
  },
  appName: {
    fontSize: 12,
    color: colors.text,
    marginTop: 6,
    textAlign: 'center',
    fontWeight: '500',
  },
});

export default ExpensePayment;
