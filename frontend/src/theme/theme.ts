import { Platform } from 'react-native';

export const colors = {
  bg: '#F6F8FC',
  surface: '#FFFFFF',
  surfaceAlt: '#F1F5F9',
  border: '#E2E8F0',
  borderLight: '#F1F5F9',

  primary: '#4F46E5',
  primaryDark: '#4338CA',
  primarySoft: '#EEF2FF',

  emerald: '#059669',
  emeraldSoft: '#ECFDF5',

  rose: '#DC2626',
  roseSoft: '#FEF2F2',

  amber: '#D97706',
  amberSoft: '#FFFBEB',

  sky: '#0284C7',
  skySoft: '#F0F9FF',

  text: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  white: '#FFFFFF',
};

export const cardShadow = Platform.select({
  ios: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
  },
  android: {
    elevation: 3,
  },
  default: {},
});

export const softShadow = Platform.select({
  ios: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
  },
  android: {
    elevation: 1.5,
  },
  default: {},
});

export const formatINR = (value: number): string => {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString('en-IN')}`;
};
