import { StatusBar } from 'expo-status-bar';
import { Button, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../auth/AuthContext';
import { ERROR_MESSAGES, getSignInErrorMessage } from '../utils/errorMessages';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useScreenAction } from './useScreenAction';

/** Lets the user sign in with Google or continue as a guest. */
export function LoginScreen() {
  const { signInWithGoogle, continueAsGuest } = useAuth();
  const { running, error, run } = useScreenAction<'google' | 'guest'>();

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sign in</Text>
      <View style={styles.actions}>
        <GoogleSignInButton
          busy={running === 'google'}
          disabled={running !== null}
          onPress={() => void run('google', signInWithGoogle, getSignInErrorMessage)}
        />
        <Button
          title="Continue as guest"
          disabled={running !== null}
          onPress={() => void run('guest', continueAsGuest, () => ERROR_MESSAGES.generic)}
        />
      </View>
      {error ? (
        <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    marginBottom: 24,
  },
  actions: {
    alignSelf: 'stretch',
    gap: 12,
  },
  error: {
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
});
