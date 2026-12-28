import { StyleSheet, Text, View } from 'react-native';

import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { HomeScreen } from './src/screens/HomeScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { WelcomeScreen } from './src/screens/WelcomeScreen';
import { getConfig } from './src/config';

/** Picks the screen from the auth state; the Welcome screen is the splash. */
function RootScreen() {
  const { state } = useAuth();
  if (state.status === 'loading') return <WelcomeScreen />;
  if (state.status === 'signedOut') return <LoginScreen />;
  return <HomeScreen />;
}

/** Returns the message of a configuration error, or `null` when the configuration is complete. */
function getConfigError(): string | null {
  try {
    getConfig();
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

export default function App() {
  const configError = getConfigError();
  if (configError) {
    return (
      <View style={styles.error}>
        <Text>{configError}</Text>
      </View>
    );
  }
  return (
    <AuthProvider>
      <RootScreen />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  error: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
});
