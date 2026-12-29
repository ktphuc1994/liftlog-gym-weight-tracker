import { Button } from 'react-native';

/** Props of {@link GoogleSignInButton}. */
export interface GoogleSignInButtonProps {
  /** The sign-in is running. */
  busy: boolean;
  /** Another action is running. */
  disabled: boolean;
  onPress: () => void;
}

/**
 * The "Sign in with Google" button of the Login and Home screens.
 *
 * @param props - See {@link GoogleSignInButtonProps}.
 */
export function GoogleSignInButton({ busy, disabled, onPress }: GoogleSignInButtonProps) {
  return (
    <Button
      title={busy ? 'Signing in…' : 'Sign in with Google'}
      disabled={busy || disabled}
      onPress={onPress}
    />
  );
}
