import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Animated,
  Easing,
  Keyboard,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Toast from 'react-native-toast-message';
import apiClient from '../axios/axiosInterceptor';
import { endpoints } from '../axios/endpoint';
import { AxiosError } from 'axios';
import { colors } from '../theme/theme';

interface NotesPageProps {
  onBack: () => void;
}

const NotesPage: React.FC<NotesPageProps> = ({ onBack }) => {
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(true);
  const [lastSavedNote, setLastSavedNote] = useState('');
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinValue = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    fetchNote();
  }, []);

  const fetchNote = async () => {
    try {
      const res = await apiClient.get(endpoints.note);
      if (res.data?.note?.content) {
        setNote(res.data.note.content);
        setLastSavedNote(res.data.note.content);
      } else {
        setNote('');
        setLastSavedNote('');
      }
    } catch (err) {
      console.error('Failed to fetch note:', err);
      if (err instanceof AxiosError && err.response?.status === 404) {
        setNote('');
        setLastSavedNote('');
        return;
      }
      Toast.show({ type: 'error', text1: 'Failed to load notes' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (note !== lastSavedNote) {
      setSaved(false);
      debounceTimer.current = setTimeout(() => {
        saveNote();
      }, 2000);
    }
  }, [note]);

  const saveNote = async () => {
    try {
      setSaving(true);
      startSpinning();
      await apiClient.post(endpoints.note, { content: note });
      setLastSavedNote(note);
      setSaved(true);
    } catch (err: any) {
      console.error('Failed to save note:', err);
      Toast.show({
        type: 'error',
        text1: err?.response?.data?.message || 'Failed to save note',
      });
    } finally {
      setSaving(false);
      stopSpinning();
    }
  };

  const startSpinning = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(spinValue, {
          toValue: 1.2,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(spinValue, {
          toValue: 1,
          duration: 500,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  const stopSpinning = () => {
    spinValue.stopAnimation(() => spinValue.setValue(1));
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
      <View style={styles.topRow}>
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

        <View style={styles.statusPill}>
          {saving ? (
            <>
              <Animated.View style={{ transform: [{ scale: spinValue }] }}>
                <Ionicons name="cloud-upload-outline" size={16} color={colors.primary} />
              </Animated.View>
              <Text style={[styles.statusText, { color: colors.primary }]}>Saving...</Text>
            </>
          ) : saved ? (
            <>
              <Ionicons name="cloud-done-outline" size={16} color={colors.emerald} />
              <Text style={[styles.statusText, { color: colors.emerald }]}>Saved</Text>
            </>
          ) : (
            <>
              <Ionicons name="cloud-outline" size={16} color={colors.textMuted} />
              <Text style={[styles.statusText, { color: colors.textMuted }]}>Edited</Text>
            </>
          )}
        </View>
      </View>

      <TextInput
        style={styles.noteInput}
        placeholder="Write reminders, budgets, or quick notes..."
        placeholderTextColor={colors.textMuted}
        value={note}
        onChangeText={setNote}
        multiline
      />
    </View>
  );
};

const styles = StyleSheet.create({
  loader: {
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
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
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 5,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 16,
    backgroundColor: colors.bg,
    padding: 14,
    fontSize: 15,
    color: colors.text,
    minHeight: 190,
    textAlignVertical: 'top',
    lineHeight: 22,
  },
});

export default NotesPage;
