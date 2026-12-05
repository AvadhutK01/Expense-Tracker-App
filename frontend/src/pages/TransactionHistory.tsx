import React, { useEffect, useState, useCallback, memo } from 'react';
import {
  View,
  Text,
  FlatList,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import Toast from 'react-native-toast-message';
import { colors, softShadow, formatINR } from '../theme/theme';

interface TransactionLog {
  _id: string;
  categoryName: string;
  changeType: 'add' | 'subtract';
  changeAmount: number;
  newAmount: number;
  transaction_note?: string;
  createdAt: string;
}

interface Props {
  onBack: () => void;
}

const TransactionItem = memo(({ item }: { item: TransactionLog }) => {
  const isAdd = item.changeType === 'add';
  const isLoan = item.categoryName.toLowerCase() === 'loan';
  const isPositiveVisual = isLoan ? !isAdd : isAdd;
  const amountColor = isPositiveVisual ? colors.emerald : colors.rose;
  const badgeBg = isPositiveVisual ? colors.emeraldSoft : colors.roseSoft;

  const formatDateTime = (isoString: string) => {
    const date = new Date(isoString);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  };

  return (
    <View style={[styles.itemCard, softShadow]}>
      <View style={styles.itemRow}>
        <View style={[styles.itemIcon, { backgroundColor: badgeBg }]}>
          <Ionicons
            name={isAdd ? 'arrow-down-outline' : 'arrow-up-outline'}
            size={18}
            color={amountColor}
          />
        </View>

        <View style={styles.itemMid}>
          <Text style={styles.itemTitle}>{item.categoryName}</Text>
          {item.transaction_note ? (
            <Text style={styles.itemNote} numberOfLines={2}>
              {item.transaction_note}
            </Text>
          ) : null}
          <Text style={styles.itemTime}>{formatDateTime(item.createdAt)}</Text>
        </View>

        <View style={styles.itemRight}>
          <Text style={[styles.itemAmount, { color: amountColor }]}>
            {isAdd ? '+' : '-'}{formatINR(item.changeAmount)}
          </Text>
          <Text style={styles.itemBal}>Bal: {formatINR(item.newAmount)}</Text>
        </View>
      </View>
    </View>
  );
});

const TransactionHistory: React.FC<Props> = ({ onBack }) => {
  const [logs, setLogs] = useState<TransactionLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchLogs = useCallback(async (pageNum: number, isRefresh = false) => {
    try {
      if (pageNum === 1) setLoading(true);
      else setLoadingMore(true);

      const res = await apiClient.get(`${endpoints.transactionLogs}?page=${pageNum}&limit=20`);
      const newLogs = res.data.logs;

      if (isRefresh) {
        setLogs(newLogs);
      } else {
        setLogs((prev) => [...prev, ...newLogs]);
      }

      setHasMore(newLogs.length === 20);
    } catch (error) {
      console.error('Failed to fetch logs:', error);
      Toast.show({ type: 'error', text1: 'Failed to fetch transaction logs' });
    } finally {
      setLoading(false);
      setLoadingMore(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchLogs(1);
  }, [fetchLogs]);

  const onRefresh = () => {
    setRefreshing(true);
    setPage(1);
    fetchLogs(1, true);
  };

  const loadMore = () => {
    if (!loadingMore && hasMore) {
      const nextPage = page + 1;
      setPage(nextPage);
      fetchLogs(nextPage);
    }
  };

  return (
    <View>
      <TouchableOpacity onPress={onBack} style={styles.backRow}>
        <Ionicons name="arrow-back" size={16} color={colors.primary} />
        <Text style={styles.backText}>Back to Actions</Text>
      </TouchableOpacity>

      {loading && page === 1 ? (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <View style={{ height: 420 }}>
          <FlatList
            data={logs}
            renderItem={({ item }) => <TransactionItem item={item} />}
            keyExtractor={(item) => item._id}
            onEndReached={loadMore}
            onEndReachedThreshold={0.5}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primary]} />
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Ionicons name="receipt-outline" size={52} color={colors.border} />
                <Text style={styles.emptyText}>No transactions found</Text>
              </View>
            }
            ListFooterComponent={
              loadingMore ? (
                <ActivityIndicator size="small" color={colors.primary} style={{ paddingVertical: 14 }} />
              ) : (
                <View style={{ height: 24 }} />
              )
            }
            contentContainerStyle={{ paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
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
  loader: {
    height: 300,
    justifyContent: 'center',
    alignItems: 'center',
  },
  itemCard: {
    backgroundColor: colors.bg,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  itemIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  itemMid: {
    flex: 1,
    paddingRight: 8,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  itemNote: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemTime: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 3,
  },
  itemRight: {
    alignItems: 'flex-end',
  },
  itemAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
  itemBal: {
    fontSize: 11,
    color: colors.textMuted,
    fontWeight: '500',
    marginTop: 3,
  },
  emptyWrap: {
    height: 280,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 15,
    marginTop: 10,
    fontWeight: '600',
  },
});

export default TransactionHistory;
