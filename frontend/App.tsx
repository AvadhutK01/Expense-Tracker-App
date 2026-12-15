import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import MainRoutes from './src/router/MainRoutes';
import Toast from 'react-native-toast-message';
import { DashboardProvider } from './src/context/DashboardContext';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';

export default function App() {
  return (
    <KeyboardProvider statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider>
        <NavigationContainer>
          <DashboardProvider>
            <MainRoutes />
          </DashboardProvider>
        </NavigationContainer>
        <Toast visibilityTime={1500} topOffset={50} />
      </SafeAreaProvider>
    </KeyboardProvider>
  );
}
