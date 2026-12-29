import { StatusBar } from 'expo-status-bar';
import { Alert, Button, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '../auth/AuthContext';
import {
  ERROR_MESSAGES,
  getDeleteAccountErrorMessage,
  getSignInErrorMessage,
} from '../utils/errorMessages';
import { getIdentityLine } from '../utils/identity';
import { GoogleSignInButton } from './GoogleSignInButton';
import { useScreenAction } from './useScreenAction';

type HomeAction = 'google' | 'signOut' | 'signOutEverywhere' | 'delete';

const genericMessage = () => ERROR_MESSAGES.generic;

/** Shows who is using the app, with the account actions of a signed-in user. */
export function HomeScreen() {
  const { state, signInWithGoogle, signOut, signOutEverywhere, deleteAccount } = useAuth();
  const { running, error, run } = useScreenAction<HomeAction>();
  const busy = running !== null;

  function confirmDelete() {
    Alert.alert('Delete account?', 'Your account is permanently deleted. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void run('delete', deleteAccount, getDeleteAccountErrorMessage),
      },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Home</Text>
      <Text style={styles.identity}>{getIdentityLine(state)}</Text>
      <View style={styles.actions}>
        {state.status === 'signedIn' ? (
          <>
            <Button
              title={running === 'signOut' ? 'Signing out…' : 'Sign out'}
              disabled={busy}
              onPress={() => void run('signOut', signOut, genericMessage)}
            />
            <Button
              title={running === 'signOutEverywhere' ? 'Signing out…' : 'Sign out of all devices'}
              disabled={busy}
              onPress={() => void run('signOutEverywhere', signOutEverywhere, genericMessage)}
            />
            <Button
              title={running === 'delete' ? 'Deleting account…' : 'Delete account'}
              disabled={busy}
              onPress={confirmDelete}
            />
          </>
        ) : (
          <GoogleSignInButton
            busy={running === 'google'}
            disabled={busy}
            onPress={() => void run('google', signInWithGoogle, getSignInErrorMessage)}
          />
        )}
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
    marginBottom: 8,
  },
  identity: {
    fontSize: 16,
    textAlign: 'center',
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
