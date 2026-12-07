import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Keyboard,
  Alert,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, KeyboardProvider } from 'react-native-keyboard-controller';
import Modal from 'react-native-modal';
import { Ionicons } from '@expo/vector-icons';
import OptionSection, { NestedItem } from './OptionSection';
import CategorySetup from '../pages/CategorySetup';
import ExpensePayment from '../pages/ExpensePayment';
import FrequentApps from '../pages/FrequentApps';
import NotesPage from '../pages/NotesPage';
import TransactionHistory from '../pages/TransactionHistory';
import Toast from 'react-native-toast-message';
import { useDashboard } from '../context/DashboardContext';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import { AxiosError } from 'axios';
import BorrowMoney from '../pages/BorrowMoney';
import { colors } from '../theme/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  initialMode?: 'expense' | null;
}

type Mode =
  | 'init'
  | 'add'
  | 'update'
  | 'delete'
  | 'expense'
  | 'loan'
  | 'frequent'
  | 'notes'
  | 'borrow'
  | 'history'
  | null;
type UpdateMode = 'permanent' | 'temporary';

const OptionsModal: React.FC<Props> = ({ visible, onClose, initialMode = null }) => {
  const [mode, setMode] = useState<Mode>(null);
  const [updateMode, setUpdateMode] = useState<UpdateMode | undefined>();
  const [expenseType, setExpenseType] = useState<'online' | 'offline' | null>(null);
  const [openedFromQuickAction, setOpenedFromQuickAction] = useState(false);
  const [expandedSection, setExpandedSection] = useState<string | null>(null);

  const { refreshDashboard } = useDashboard();
  const insets = useSafeAreaInsets();
  const windowHeight = Dimensions.get('window').height;

  useEffect(() => {
    if (!visible) {
      Keyboard.dismiss();
      setMode(null);
      setUpdateMode(undefined);
      setExpenseType(null);
      setOpenedFromQuickAction(false);
      setExpandedSection(null);
    } else if (initialMode === 'expense') {
      setMode('expense');
      setExpenseType('online');
      setOpenedFromQuickAction(true);
      setExpandedSection(null);
    } else {
      setMode(null);
      setUpdateMode(undefined);
      setExpenseType(null);
      setOpenedFromQuickAction(false);
      setExpandedSection(null);
    }
  }, [visible, initialMode]);

  const handleSuccess = () => {
    Keyboard.dismiss();
    refreshDashboard();
    onClose();
  };

  const handleExpand = (label: string) => {
    setExpandedSection((prev) => (prev === label ? null : label));
  };

  useEffect(() => {
    if (mode) {
      setExpandedSection(null);
    }
  }, [mode]);

  const handleRevertTransaction = async () => {
    Alert.alert(
      'Confirm Revert',
      'Are you sure you want to revert the latest transaction?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, Revert',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await apiClient.post(endpoints.revertLatestTransaction);
              if (response.status === 200) {
                Toast.show({ type: 'success', text1: 'Transaction Reverted Successfully' });
                setTimeout(handleSuccess, 1800);
              } else {
                Toast.show({ type: 'error', text1: 'Failed to revert transaction' });
              }
            } catch (error) {
              console.error('Error reverting transaction:', error);
              if (error instanceof AxiosError && error.response?.status === 404) {
                Toast.show({ type: 'error', text1: 'No transactions to revert' });
                setTimeout(handleSuccess, 1800);
                return;
              }
              Toast.show({ type: 'error', text1: 'An error occurred while reverting transaction' });
              setTimeout(handleSuccess, 1800);
            }
          },
        },
      ]
    );
  };

  const handleRunMonthlyRollover = async () => {
    Alert.alert(
      'Confirm Monthly Rollover',
      'Are you sure you want to run the monthly rollover? This will reset non-protected categories to 0 and apply recurring category amounts.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Yes, Run',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await apiClient.get(endpoints.runMonthlyRollover);
              if (response.status === 200) {
                Toast.show({ type: 'success', text1: 'Monthly Rollover Successful' });
                setTimeout(handleSuccess, 1800);
              } else {
                Toast.show({ type: 'error', text1: 'Failed to run monthly rollover' });
              }
            } catch (error) {
              console.error('Error running monthly rollover:', error);
              Toast.show({ type: 'error', text1: 'An error occurred while running monthly rollover' });
              setTimeout(handleSuccess, 1800);
            }
          },
        },
      ]
    );
  };

  const categoryItems: NestedItem[] = [
    'Add New Categories',
    { label: 'Update Categories', children: ['Recurring', 'Temporary'] },
    'Delete Categories',
  ];

  const renderContent = () => {
    if (mode === 'borrow') {
      return (
        <BorrowMoney
          onBack={() => {
            Keyboard.dismiss();
            setMode(null);
          }}
          onSuccess={handleSuccess}
        />
      );
    }
    if (mode && ['expense', 'loan'].includes(mode) && expenseType) {
      return (
        <ExpensePayment
          type={expenseType}
          hideBackButton={mode === 'expense' && openedFromQuickAction}
          onBack={() => {
            Keyboard.dismiss();
            setOpenedFromQuickAction(false);
            setMode(null);
          }}
          onSuccess={() => {
            Keyboard.dismiss();
            setMode(null);
            setExpenseType(null);
            setOpenedFromQuickAction(false);
            handleSuccess();
          }}
          isLoanPayment={mode === 'loan'}
        />
      );
    }

    if (mode === 'notes') return <NotesPage onBack={() => { Keyboard.dismiss(); setMode(null); }} />;
    if (mode === 'frequent') return <FrequentApps setActiveSection={() => { Keyboard.dismiss(); setMode(null); }} />;
    if (mode === 'history') return <TransactionHistory onBack={() => { Keyboard.dismiss(); setMode(null); }} />;
    if (mode && !['expense', 'loan', 'frequent', 'notes', 'history', 'borrow'].includes(mode)) {
      return (
        <CategorySetup
          setActiveSection={() => {
            Keyboard.dismiss();
            setMode(null);
            setUpdateMode(undefined);
          }}
          mode={mode as 'add' | 'init' | 'update' | 'delete'}
          updateMode={mode === 'update' ? updateMode : undefined}
          onSuccess={() => {
            Keyboard.dismiss();
            setMode(null);
            setUpdateMode(undefined);
            handleSuccess();
          }}
        />
      );
    }

    return (
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 480 }}
      >
        <OptionSection
          label="Pay Expenses"
          icon="card-outline"
          iconColor={colors.primary}
          iconBg={colors.primarySoft}
          onSelect={() => {
            setMode('expense');
            setExpenseType('online');
          }}
          expanded={expandedSection === 'Pay Expenses'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Pay Loan"
          icon="cash-outline"
          iconColor={colors.emerald}
          iconBg={colors.emeraldSoft}
          onSelect={() => {
            setMode('loan');
            setExpenseType('online');
          }}
          expanded={expandedSection === 'Pay Loan'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Borrow Money"
          icon="swap-horizontal-outline"
          iconColor={colors.amber}
          iconBg={colors.amberSoft}
          onSelect={() => setMode('borrow')}
          expanded={expandedSection === 'Borrow Money'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Manage Categories"
          icon="layers-outline"
          iconColor={colors.sky}
          iconBg={colors.skySoft}
          childrenItems={categoryItems}
          onChildSelect={(label, parentLabel) => {
            if (label === 'Add New Categories') setMode('add');
            else if (parentLabel === 'Update Categories') {
              setMode('update');
              setUpdateMode(label.toLowerCase() === 'recurring' ? 'permanent' : 'temporary');
            } else if (label === 'Delete Categories') setMode('delete');
          }}
          expanded={expandedSection === 'Manage Categories'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Transaction History"
          icon="receipt-outline"
          iconColor={colors.primary}
          iconBg={colors.primarySoft}
          onSelect={() => setMode('history')}
          expanded={expandedSection === 'Transaction History'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Notes"
          icon="document-text-outline"
          iconColor={colors.emerald}
          iconBg={colors.emeraldSoft}
          onSelect={() => setMode('notes')}
          expanded={expandedSection === 'Notes'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Redirection Apps"
          icon="apps-outline"
          iconColor={colors.sky}
          iconBg={colors.skySoft}
          onSelect={() => setMode('frequent')}
          expanded={expandedSection === 'Frequent Apps'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Revert Latest Transaction"
          icon="arrow-undo-outline"
          iconColor={colors.amber}
          iconBg={colors.amberSoft}
          onSelect={handleRevertTransaction}
          expanded={expandedSection === 'Revert Latest Transaction'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Run Monthly Rollover"
          icon="refresh-circle-outline"
          iconColor={colors.primary}
          iconBg={colors.primarySoft}
          onSelect={handleRunMonthlyRollover}
          expanded={expandedSection === 'Run Monthly Rollover'}
          onExpand={handleExpand}
        />

        <OptionSection
          label="Reset Data"
          icon="trash-outline"
          iconColor={colors.rose}
          iconBg={colors.roseSoft}
          onSelect={() => setMode('init')}
          expanded={expandedSection === 'Reset Data'}
          onExpand={handleExpand}
        />
      </ScrollView>
    );
  };

  const getTitle = () => {
    if (!mode) return 'Quick Actions';
    if (mode === 'borrow') return 'Borrow Money';
    if (mode === 'update') {
      return updateMode === 'permanent'
        ? 'Update Recurring Categories'
        : 'Update Temporary Categories';
    }
    if (mode === 'frequent') return 'Redirection Apps';
    if (mode === 'expense') return 'Pay Expense';
    if (mode === 'loan') return 'Pay Loan';
    if (mode === 'init') return 'Reset Data';
    if (mode === 'delete') return 'Delete Categories';
    if (mode === 'notes') return 'Notes';
    if (mode === 'history') return 'Transaction History';
    return 'Add New Categories';
  };

  const maxSheetHeight = Math.max(240, Math.min(windowHeight * 0.72, windowHeight - insets.top - 48));
  const usesInnerFlatList = mode === 'history' || mode === 'frequent';

  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      backdropOpacity={0.35}
      style={{ margin: 0, justifyContent: 'flex-end' }}
      useNativeDriver
    >
      <KeyboardProvider>
        <KeyboardAvoidingView
          behavior="padding"
          style={{ flex: 1, justifyContent: 'flex-end', paddingTop: insets.top + 16 }}
        >
          <View
            style={[
              styles.sheet,
              {
                maxHeight: maxSheetHeight,
                paddingBottom: Math.max(insets.bottom, 24),
              },
            ]}
          >
            <View style={styles.dragHandle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>{getTitle()}</Text>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
            {usesInnerFlatList ? (
              renderContent()
            ) : (
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
              >
                {renderContent()}
              </ScrollView>
            )}
          </View>
        </KeyboardAvoidingView>
      </KeyboardProvider>
      <Toast visibilityTime={1500} topOffset={50} />
    </Modal>
  );
};

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.3,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceAlt,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default OptionsModal;
