import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  SafeAreaView,
  Platform,
  StatusBar,
  Linking,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import Toast from 'react-native-toast-message';
import SendIntentAndroid from 'react-native-send-intent';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/theme';

const PAYTM_PACKAGE = 'net.one97.paytm';

interface Props {
  amount: string;
  onFallback?: () => void;
  onBack?: () => void;
}

const UPIScanner: React.FC<Props> = ({ amount, onFallback, onBack }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const isPermissionGranted = Boolean(permission?.granted);

  const appendAmountToUPI = (upiUrl: string, amt: string) => {
    try {
      const url = new URL(upiUrl);
      url.searchParams.set('am', amt);
      url.searchParams.set('cu', 'INR');
      return url.toString();
    } catch {
      return `${upiUrl}&am=${amt}&cu=INR`;
    }
  };

  const handleBarcodeScanned = useCallback(
    async ({ data }: { data: string }) => {
      if (scanned) return;
      setScanned(true);

      if (data.startsWith('upi://pay')) {
        try {
          const upiUrl = appendAmountToUPI(data, amount);
          await Linking.openURL(upiUrl);
        } catch (error) {
          console.log('UPI redirect error:', error);
          Toast.show({ type: 'error', text1: 'Failed to open UPI app' });
          setScanned(false);
        }
      } else {
        Toast.show({ type: 'error', text1: 'Invalid QR Code' });
        setScanned(false);
      }
    },
    [amount, scanned]
  );

  const handleFallback = async () => {
    try {
      await SendIntentAndroid.openApp(PAYTM_PACKAGE, {});
    } catch {
      Toast.show({ type: 'error', text1: 'Could not launch Paytm' });
      onFallback?.();
    }
  };

  if (!permission) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.mutedText}>Checking camera permissions...</Text>
      </View>
    );
  }

  if (!isPermissionGranted) {
    return (
      <SafeAreaView style={styles.centered}>
        <View style={styles.permissionCard}>
          <View style={styles.iconCircle}>
            <Ionicons name="camera-outline" size={32} color={colors.primary} />
          </View>
          <Text style={styles.permTitle}>Camera Access Needed</Text>
          <Text style={styles.permSub}>
            Allow camera access to scan UPI QR codes for instant payments of ₹{amount}.
          </Text>

          <TouchableOpacity onPress={requestPermission} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Grant Camera Permission</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={handleFallback} style={styles.secondaryBtn}>
            <Text style={styles.secondaryBtnText}>Open Paytm Manually</Text>
          </TouchableOpacity>

          {onBack && (
            <TouchableOpacity onPress={onBack} style={styles.cancelLink}>
              <Text style={styles.cancelLinkText}>Cancel</Text>
            </TouchableOpacity>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.cameraContainer}>
      {Platform.OS === 'android' ? <StatusBar hidden /> : null}

      <CameraView
        style={StyleSheet.absoluteFillObject}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
      />

      <View style={styles.topOverlay}>
        {onBack ? (
          <TouchableOpacity onPress={onBack} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color={colors.white} />
          </TouchableOpacity>
        ) : (
          <View />
        )}
        <TouchableOpacity onPress={handleFallback} style={styles.fallbackPill}>
          <Ionicons name="open-outline" size={16} color={colors.white} />
          <Text style={styles.fallbackText}>Paytm Fallback</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.scanFrameWrap} pointerEvents="none">
        <View style={styles.scanFrame} />
        <Text style={styles.scanHint}>Align UPI QR code inside the frame • ₹{amount}</Text>
      </View>

      {scanned && (
        <View style={styles.bottomOverlay}>
          <TouchableOpacity onPress={() => setScanned(false)} style={styles.scanAgainBtn}>
            <Ionicons name="refresh" size={18} color={colors.white} />
            <Text style={styles.scanAgainText}>Scan Again</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  mutedText: {
    marginTop: 12,
    color: colors.textSecondary,
    fontSize: 14,
  },
  permissionCard: {
    width: '100%',
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  permTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
    marginBottom: 8,
  },
  permSub: {
    fontSize: 14,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  primaryBtnText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 15,
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: colors.surfaceAlt,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: colors.text,
    fontWeight: '600',
    fontSize: 14,
  },
  cancelLink: {
    marginTop: 14,
    padding: 6,
  },
  cancelLinkText: {
    color: colors.textMuted,
    fontWeight: '600',
  },
  cameraContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  topOverlay: {
    position: 'absolute',
    top: 44,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fallbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 20,
  },
  fallbackText: {
    color: colors.white,
    fontWeight: '600',
    fontSize: 13,
    marginLeft: 6,
  },
  scanFrameWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scanFrame: {
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'transparent',
  },
  scanHint: {
    marginTop: 16,
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
  },
  bottomOverlay: {
    position: 'absolute',
    bottom: 40,
    width: '100%',
    alignItems: 'center',
  },
  scanAgainBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 24,
  },
  scanAgainText: {
    color: colors.white,
    fontWeight: '700',
    marginLeft: 8,
  },
});

export default UPIScanner;
