import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  LayoutAnimation,
  ScrollView,
  ActivityIndicator,
  Keyboard,
  Alert,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import Toast from 'react-native-toast-message';
import CheckBox from '@react-native-community/checkbox';
import { useDashboard } from '../context/DashboardContext';
import { colors } from '../theme/theme';

interface CategoryInput {
  name: string;
  amount: string;
  isNew?: boolean;
  isRepeat?: boolean;
  isAddToSavings?: boolean;
  isUsedForExpense?: boolean;
}

interface Props {
  setActiveSection: (section: string | null) => void;
  mode: 'init' | 'add' | 'update' | 'delete';
  updateMode?: 'temporary' | 'permanent';
  onSuccess?: () => void;
}

const CategorySetup: React.FC<Props> = ({ setActiveSection, mode, updateMode, onSuccess }) => {
  const [categories, setCategories] = useState<CategoryInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const { refreshDashboard } = useDashboard();

  useEffect(() => {
    if (mode === 'init') {
      setCategories([
        { name: 'savings', amount: '', isNew: true, isUsedForExpense: true, isAddToSavings: true },
        { name: 'loan', amount: '', isNew: true, isUsedForExpense: false, isAddToSavings: false },
      ]);
      setLoading(false);
    } else {
      fetchExistingCategories();
    }
  }, []);

  const showToast = (type: 'success' | 'error', text: string) => {
    Toast.show({ type, text1: text, position: 'top' });
  };

  const handleToggleSelect = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const handleToggleSavings = (index: number) => {
    const name = categories[index].name.toLowerCase();
    if (name === 'loan' || name === 'savings') return;
    const updated = [...categories];
    updated[index].isAddToSavings = !updated[index].isAddToSavings;
    setCategories(updated);
  };

  const handleToggleExpense = (index: number) => {
    const name = categories[index].name.toLowerCase();
    if (name === 'loan' || name === 'savings') return;
    const updated = [...categories];
    updated[index].isUsedForExpense = !updated[index].isUsedForExpense;
    setCategories(updated);
  };

  const fetchExistingCategories = async () => {
    try {
      const res =
        updateMode === 'permanent'
          ? await apiClient.get(`${endpoints.categoryEndpoint}?type=recurring`)
          : await apiClient.get(endpoints.categoryEndpoint);

      const fetched = res.data.categories.map((c: any) => {
        let isUsedForExpense = c.isUsedForExpense ?? true;
        let isAddToSavings = c.isAddToSavings ?? true;

        if (c.name.toLowerCase() === 'loan') {
          isUsedForExpense = false;
          isAddToSavings = false;
        }
        if (c.name.toLowerCase() === 'savings') isUsedForExpense = true;

        return {
          name: c.name,
          amount: String(c.amount),
          isUsedForExpense,
          isRepeat: updateMode === 'permanent' ? true : c.isRepeat,
          isAddToSavings,
          isNew: false,
        };
      });

      if (mode === 'add') {
        setCategories(fetched);
      } else if (mode === 'update') {
        const filtered =
          updateMode === 'permanent'
            ? fetched.filter((c: CategoryInput) => c.name.toLowerCase() !== 'loan')
            : fetched;
        setCategories(filtered);
      } else if (mode === 'delete') {
        const filtered = fetched.filter(
          (c: CategoryInput) => c.name.toLowerCase() !== 'loan' && c.name.toLowerCase() !== 'savings'
        );
        setCategories(filtered);
      }
    } catch {
      showToast('error', 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  };

  const handleAddRow = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setCategories([
      ...categories,
      { name: '', amount: '', isNew: true, isRepeat: true, isAddToSavings: true, isUsedForExpense: true },
    ]);
  };

  const handleToggleRepeat = (index: number) => {
    const name = categories[index].name.toLowerCase();
    if (name === 'loan' || name === 'savings') return;
    const updated = [...categories];
    updated[index].isRepeat = !updated[index].isRepeat;
    setCategories(updated);
  };

  const handleRemoveRow = (index: number) => {
    const name = categories[index].name.toLowerCase();
    if (['loan', 'savings'].includes(name)) {
      showToast('error', `"${name}" category cannot be removed.`);
      return;
    }
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    const updated = [...categories];
    updated.splice(index, 1);
    setCategories(updated);
  };

  const handleChange = (index: number, field: keyof CategoryInput, value: string) => {
    const updated = [...categories];
    if (field === 'name' || field === 'amount') {
      updated[index][field] = value;
    }
    setCategories(updated);
  };

  const proceedSubmit = async () => {
    let payload = categories.filter(
      (c) =>
        c.isNew &&
        c.name.trim() &&
        c.amount.trim() &&
        !isNaN(Number(c.amount)) &&
        Number(c.amount) > 0
    );

    if (payload.length === 0 && mode !== 'update') {
      showToast('error', 'Please provide valid name and amount for at least one category.');
      return;
    }

    payload =
      mode === 'add'
        ? categories.filter((c) => c.isNew && c.name.trim())
        : categories.filter((c) => c.name.trim());

    const apiMap = {
      init: endpoints.categoryIntiate,
      add: endpoints.categoryEndpoint,
      update: endpoints.categoryEndpoint,
      delete: endpoints.deleteCategories,
    };

    const requestBody = mode === 'update' ? { mode: updateMode, categories: payload } : payload;

    try {
      setSubmitting(true);
      const response =
        mode === 'update'
          ? await apiClient.put(apiMap[mode], requestBody)
          : await apiClient.post(apiMap[mode], requestBody);

      showToast('success', response.data.message || 'Action completed successfully!');
      refreshDashboard();
      if (onSuccess) setTimeout(onSuccess, 1800);
    } catch (err: any) {
      console.error(err);
      showToast('error', err?.response?.data?.message || 'Something went wrong!');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (mode === 'delete') {
      if (selected.length === 0) {
        showToast('error', 'Please select at least one category to delete.');
        return;
      }

      Alert.alert(
        'Confirm Deletion',
        `Are you sure you want to delete ${selected.length} selected categories?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                setSubmitting(true);
                const res = await apiClient.post(endpoints.deleteCategories, { names: selected });
                showToast('success', res.data.message || 'Categories deleted successfully.');
                refreshDashboard();
                setCategories((prev) => prev.filter((c) => !selected.includes(c.name)));
                setSelected([]);
                if (onSuccess) setTimeout(onSuccess, 1800);
              } catch (err: any) {
                console.error(err);
                showToast('error', err?.response?.data?.message || 'Failed to delete categories.');
              } finally {
                setSubmitting(false);
              }
            },
          },
        ]
      );
      return;
    }

    if (mode === 'init') {
      Alert.alert('Confirm Reset', 'Are you sure you want to reset data?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Yes, Reset', onPress: () => proceedSubmit() },
      ]);
      return;
    }

    proceedSubmit();
  };

  const isEditableName = (item: CategoryInput) => {
    if (mode === 'add') return !!item.isNew;
    const name = item.name.toLowerCase();
    if (['init', 'update'].includes(mode)) {
      return !(name === 'loan' || name === 'savings');
    }
    return false;
  };

  const isEditableAmount = (item: CategoryInput) => {
    if (mode === 'add' || mode === 'delete') return !!item.isNew;
    const name = item.name.toLowerCase();
    if (mode === 'update') {
      if (updateMode === 'temporary') return true;
      return name !== 'loan';
    }
    return true;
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
          setActiveSection(null);
        }}
        style={styles.backRow}
      >
        <Ionicons name="arrow-back" size={16} color={colors.primary} />
        <Text style={styles.backText}>Back to Actions</Text>
      </TouchableOpacity>

      <ScrollView style={{ maxHeight: 220 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {categories.map((item, idx) => {
          const isProtected =
            item.name.toLowerCase() === 'loan' || item.name.toLowerCase() === 'savings';

          return (
            <View key={idx} style={styles.rowCard}>
              <View style={styles.inputsRow}>
                <TextInput
                  style={[styles.nameInput, !isEditableName(item) && styles.disabledInput]}
                  placeholder="Category name"
                  placeholderTextColor={colors.textMuted}
                  value={item.name}
                  onChangeText={(text) => handleChange(idx, 'name', text)}
                  editable={isEditableName(item)}
                />
                <TextInput
                  style={[styles.amountInput, !isEditableAmount(item) && styles.disabledInput]}
                  placeholder="₹ Amount"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="numeric"
                  value={item.amount}
                  onChangeText={(text) => handleChange(idx, 'amount', text)}
                  editable={isEditableAmount(item)}
                />
                {mode === 'delete' && !isProtected && (
                  <CheckBox
                    value={selected.includes(item.name)}
                    onValueChange={() => handleToggleSelect(item.name)}
                    tintColors={{ true: colors.rose, false: colors.textMuted }}
                  />
                )}
              </View>

              {!isProtected && (mode === 'add' && item.isNew) && (
                <View style={styles.flagsRow}>
                  <TouchableOpacity
                    onPress={() => handleToggleRepeat(idx)}
                    style={[styles.flagChip, item.isRepeat && styles.flagChipActive]}
                  >
                    <Ionicons
                      name="repeat"
                      size={13}
                      color={item.isRepeat ? colors.primary : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isRepeat && { color: colors.primary }]}>
                      Recurring
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleToggleSavings(idx)}
                    style={[styles.flagChip, item.isAddToSavings && styles.flagChipGreen]}
                  >
                    <Ionicons
                      name="wallet-outline"
                      size={13}
                      color={item.isAddToSavings ? colors.emerald : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isAddToSavings && { color: colors.emerald }]}>
                      Rollover
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleToggleExpense(idx)}
                    style={[styles.flagChip, item.isUsedForExpense && styles.flagChipAmber]}
                  >
                    <Ionicons
                      name="cart-outline"
                      size={13}
                      color={item.isUsedForExpense ? colors.amber : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isUsedForExpense && { color: colors.amber }]}>
                      Expense
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => handleRemoveRow(idx)} style={styles.removeChip}>
                    <Ionicons name="trash-outline" size={14} color={colors.rose} />
                  </TouchableOpacity>
                </View>
              )}

              {!isProtected && mode === 'update' && updateMode === 'permanent' && (
                <View style={styles.flagsRow}>
                  <TouchableOpacity
                    onPress={() => handleToggleRepeat(idx)}
                    style={[styles.flagChip, item.isRepeat && styles.flagChipActive]}
                  >
                    <Ionicons
                      name="repeat"
                      size={13}
                      color={item.isRepeat ? colors.primary : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isRepeat && { color: colors.primary }]}>
                      Recurring
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {!isProtected && mode === 'update' && updateMode === 'temporary' && (
                <View style={styles.flagsRow}>
                  <TouchableOpacity
                    onPress={() => handleToggleSavings(idx)}
                    style={[styles.flagChip, item.isAddToSavings && styles.flagChipGreen]}
                  >
                    <Ionicons
                      name="wallet-outline"
                      size={13}
                      color={item.isAddToSavings ? colors.emerald : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isAddToSavings && { color: colors.emerald }]}>
                      Rollover to Savings
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => handleToggleExpense(idx)}
                    style={[styles.flagChip, item.isUsedForExpense && styles.flagChipAmber]}
                  >
                    <Ionicons
                      name="cart-outline"
                      size={13}
                      color={item.isUsedForExpense ? colors.amber : colors.textMuted}
                    />
                    <Text style={[styles.flagText, item.isUsedForExpense && { color: colors.amber }]}>
                      Used for Expense
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          );
        })}
      </ScrollView>

      {mode !== 'update' && mode !== 'init' && mode !== 'delete' && (
        <TouchableOpacity style={styles.addRowBtn} onPress={handleAddRow}>
          <Ionicons name="add-circle" size={20} color={colors.primary} />
          <Text style={styles.addRowText}>Add Another Category</Text>
        </TouchableOpacity>
      )}

      <TouchableOpacity
        style={[
          styles.submitBtn,
          mode === 'delete' && { backgroundColor: colors.rose },
          submitting && { opacity: 0.6 },
        ]}
        onPress={handleSubmit}
        disabled={submitting}
      >
        {submitting ? (
          <ActivityIndicator size="small" color={colors.white} />
        ) : (
          <Text style={styles.submitText}>
            {mode === 'delete' ? 'Delete Selected' : 'Save Changes'}
          </Text>
        )}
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
    marginBottom: 14,
  },
  backText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  rowCard: {
    backgroundColor: colors.bg,
    borderRadius: 16,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  inputsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  nameInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.text,
    marginRight: 8,
  },
  amountInput: {
    width: 100,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 14,
    color: colors.text,
  },
  disabledInput: {
    backgroundColor: colors.surfaceAlt,
    color: colors.textSecondary,
  },
  flagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginTop: 8,
  },
  flagChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    marginRight: 6,
    marginBottom: 4,
  },
  flagChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  flagChipGreen: {
    backgroundColor: colors.emeraldSoft,
    borderColor: colors.emerald,
  },
  flagChipAmber: {
    backgroundColor: colors.amberSoft,
    borderColor: colors.amber,
  },
  flagText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    marginLeft: 4,
  },
  removeChip: {
    marginLeft: 'auto',
    padding: 5,
    backgroundColor: colors.roseSoft,
    borderRadius: 10,
  },
  addRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 8,
  },
  addRowText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
  },
  submitText: {
    color: colors.white,
    fontSize: 15,
    fontWeight: '700',
  },
});

export default CategorySetup;
