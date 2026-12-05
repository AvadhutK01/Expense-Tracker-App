import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Platform,
  Image,
  RefreshControl,
  StyleSheet,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getInstalledApps } from 'react-native-get-app-list';
import Toast from 'react-native-toast-message';
import { Ionicons } from '@expo/vector-icons';
import SendIntentAndroid from 'react-native-send-intent';
import { colors } from '../theme/theme';

interface InstalledApp {
  appName: string;
  packageName: string;
  versionName?: string;
  versionCode?: number;
  firstInstallTime?: number;
  lastUpdateTime?: number;
  systemApp?: boolean;
  icon?: string;
}

interface Props {
  setActiveSection: (section: string | null) => void;
}

export default function FrequentApps({ setActiveSection }: Props) {
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [frequentApps, setFrequentApps] = useState<InstalledApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [editMode, setEditMode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [frequentLoaded, setFrequentLoaded] = useState(false);

  useEffect(() => {
    loadInstalledApps();
    loadFrequentApps();
  }, []);

  useEffect(() => {
    if (frequentLoaded && frequentApps.length === 0) {
      setEditMode(true);
    }
  }, [frequentApps, frequentLoaded]);

  const loadInstalledApps = async () => {
    try {
      if (Platform.OS !== 'android') {
        setInstalledApps([]);
        setLoading(false);
        return;
      }
      const data = await getInstalledApps();
      const filtered = data.filter(
        (a: any) => a.packageName !== 'com.anonymous.expense_tracker' && a.appName
      );

      const formatted = filtered.map((a: any) => ({
        appName: a.appName || a.label,
        packageName: a.packageName,
        icon: a.icon?.startsWith('data:')
          ? a.icon
          : a.icon
            ? `data:image/png;base64,${a.icon}`
            : null,
      }));

      formatted.sort((a: InstalledApp, b: InstalledApp) => a.appName.localeCompare(b.appName));
      setInstalledApps(formatted);
    } catch (err) {
      console.error('Error fetching apps:', err);
      Toast.show({ type: 'error', text1: 'Unable to fetch installed apps' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadFrequentApps = async () => {
    try {
      const data = await AsyncStorage.getItem('@frequent_apps');
      if (data) {
        setFrequentApps(JSON.parse(data));
      }
    } catch (e) {
      console.error('Error loading frequent apps', e);
    } finally {
      setFrequentLoaded(true);
    }
  };

  const saveFrequentApps = async (apps: InstalledApp[]) => {
    try {
      await AsyncStorage.setItem('@frequent_apps', JSON.stringify(apps));
    } catch (e) {
      console.error('Error saving frequent apps', e);
    }
  };

  const addFrequentApp = async (app: InstalledApp) => {
    try {
      const alreadyExists = frequentApps.some((a) => a.packageName === app.packageName);
      if (alreadyExists) return;
      const updated = [...frequentApps, app];
      setFrequentApps(updated);
      await saveFrequentApps(updated);
      setEditMode(false);
      Toast.show({ type: 'success', text1: 'Added to Redirection Apps' });
    } catch {
      Toast.show({ type: 'error', text1: 'Error adding app' });
    }
  };

  const removeFrequentApp = async (packageName: string) => {
    try {
      const updated = frequentApps.filter((a) => a.packageName !== packageName);
      setFrequentApps(updated);
      await saveFrequentApps(updated);
      setEditMode(false);
      if (updated.length === 0) setEditMode(true);
      Toast.show({ type: 'info', text1: 'Removed from Redirection Apps' });
    } catch {
      Toast.show({ type: 'error', text1: 'Error removing app' });
    }
  };

  const isFrequent = (pkg: string) => frequentApps.some((a) => a.packageName === pkg);
  const toggleEditMode = () => setEditMode((prev) => !prev);

  const onRefresh = () => {
    setRefreshing(true);
    loadInstalledApps();
  };

  if (loading || refreshing || !frequentLoaded) {
    return (
      <View style={styles.loader}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loaderText}>Loading installed apps...</Text>
      </View>
    );
  }

  const displayedApps =
    editMode || frequentApps.length === 0
      ? installedApps
      : installedApps.filter((a) => frequentApps.some((f) => f.packageName === a.packageName));

  return (
    <View>
      <View style={styles.topRow}>
        <TouchableOpacity onPress={() => setActiveSection(null)} style={styles.backRow}>
          <Ionicons name="arrow-back" size={16} color={colors.primary} />
          <Text style={styles.backText}>Back to Actions</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={toggleEditMode} style={styles.editPill}>
          <Ionicons name={editMode ? 'checkmark' : 'create-outline'} size={14} color={colors.primary} />
          <Text style={styles.editPillText}>{editMode ? 'Done' : 'Edit'}</Text>
        </TouchableOpacity>
      </View>

      {displayedApps.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Text style={styles.emptyText}>No redirection apps added yet.</Text>
        </View>
      ) : (
        <FlatList
          data={displayedApps}
          keyExtractor={(item) => item.packageName}
          numColumns={4}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 16 }}
          style={{ maxHeight: 390 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={({ item }) => {
            const iconUri =
              item.icon && !item.icon.startsWith('data:')
                ? `data:image/png;base64,${item.icon}`
                : item.icon;

            return (
              <TouchableOpacity
                style={styles.appCell}
                onLongPress={toggleEditMode}
                activeOpacity={0.75}
                onPress={async () => {
                  if (editMode) {
                    if (isFrequent(item.packageName)) {
                      await removeFrequentApp(item.packageName);
                    } else {
                      await addFrequentApp(item);
                    }
                  } else {
                    try {
                      await SendIntentAndroid.openApp(item.packageName, {});
                    } catch (err) {
                      Toast.show({
                        type: 'error',
                        text1: 'Unable to open app',
                        text2: item.appName,
                      });
                      console.error('Error opening app:', err);
                    }
                  }
                }}
              >
                <View style={{ position: 'relative' }}>
                  {iconUri ? (
                    <Image source={{ uri: iconUri }} style={styles.appIcon} resizeMode="cover" />
                  ) : (
                    <View style={styles.fallbackIcon}>
                      <Text style={styles.fallbackText}>{item.appName[0]}</Text>
                    </View>
                  )}

                  {editMode && (
                    <View style={styles.badge}>
                      <Ionicons
                        name={isFrequent(item.packageName) ? 'remove-circle' : 'add-circle'}
                        size={20}
                        color={isFrequent(item.packageName) ? colors.rose : colors.emerald}
                      />
                    </View>
                  )}
                </View>

                <Text style={styles.appLabel} numberOfLines={1}>
                  {item.appName}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loader: {
    height: 220,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loaderText: {
    marginTop: 8,
    color: colors.textSecondary,
    fontSize: 13,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backText: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  editPillText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  emptyWrap: {
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 14,
  },
  appCell: {
    width: '25%',
    padding: 8,
    alignItems: 'center',
  },
  appIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
  },
  fallbackIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackText: {
    color: colors.primary,
    fontSize: 18,
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  appLabel: {
    fontSize: 11,
    color: colors.text,
    textAlign: 'center',
    marginTop: 6,
    fontWeight: '500',
  },
});
