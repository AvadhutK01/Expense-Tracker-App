import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import { useDashboard } from '../context/DashboardContext';
import { colors, formatINR } from '../theme/theme';

interface BorrowMoneyProps {
  onBack: () => void;
  onSuccess?: () => void;
}

const BorrowMoney: React.FC<BorrowMoneyProps> = ({ onBack, onSuccess }) => {
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const { refreshDashboard } = useDashboard();

  useEffect(() => {
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      const res = await apiClient.get(endpoints.categoryEndpoint);
      const filtered = res.data.categories.filter(
        (c: any) => c.name.toLowerCase() !== 'loan'
      );
      setCategories(filtered);
    } catch {
      Toast.show({ type: 'error', text1: 'Failed to load categories' });
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    const amountNum = Number(amount);
    if (!selectedCategory || isNaN(amountNum) || amountNum <= 0) {
      Toast.show({ type: 'error', text1: 'Please enter valid category and amount' });
      return;
    }

    setSubmitting(true);
    try {
      await apiClient.post(endpoints.borrowMoney, {
        name: selectedCategory,
        amount: amountNum,
      });

      Toast.show({ type: 'success', text1: 'Loan amount transferred successfully' });
      refreshDashboard();
      if (onSuccess) setTimeout(onSuccess, 1500);
    } catch (err: any) {
      Toast.show({
        type: 'error',
        text1: err?.response?.data?.message || 'Failed to borrow money',
      });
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

      <Text style={styles.label}>Borrow Amount (₹)</Text>
      <TextInput
        style={styles.input}
        keyboardType="numeric"
        placeholder="0.00"
        placeholderTextColor={colors.textMuted}
        value={amount}
        onChangeText={setAmount}
      />

      <Text style={styles.label}>Transfer To Category</Text>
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

      <TouchableOpacity
        onPress={handleSubmit}
        disabled={submitting}
        activeOpacity={0.85}
        style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
      >
        <Text style={styles.submitText}>
          {submitting ? 'Processing...' : 'Borrow Money'}
        </Text>
      </TouchableOpacity>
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
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6,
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
  pickerWrap: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.bg,
    marginBottom: 20,
    justifyContent: 'center',
  },
  picker: {
    height: 54,
    width: '100%',
    color: colors.text,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
  },
  submitText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});

export default BorrowMoney;
