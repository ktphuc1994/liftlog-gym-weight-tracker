import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, View } from 'react-native';

import { getWelcomeMessage } from '../utils/welcome';

/** Static Welcome screen: app title and a one-line subtitle. No API calls. */
export function WelcomeScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{getWelcomeMessage('Lift Log')}</Text>
      <Text style={styles.subtitle}>Track the weight you lift on every gym machine.</Text>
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
  subtitle: {
    fontSize: 16,
    color: '#555',
    textAlign: 'center',
  },
});
