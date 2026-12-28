import {
  createContext,
  use,
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from 'react';

import { authReducer, initialAuthState, type AuthState } from '../utils/authState';
import { createSessionController, type AuthActions } from './sessionController';

/** What {@link useAuth} returns. */
export interface AuthContextValue extends AuthActions {
  state: AuthState;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Restores the session on mount and shares the auth state and actions.
 *
 * @param props - `children` of the provider.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialAuthState);
  const [controller] = useState(() => createSessionController(dispatch));

  useEffect(() => controller.start(), [controller]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      continueAsGuest: controller.continueAsGuest,
      signInWithGoogle: controller.signInWithGoogle,
      signOut: controller.signOut,
      signOutEverywhere: controller.signOutEverywhere,
      deleteAccount: controller.deleteAccount,
    }),
    [state, controller],
  );

  return <AuthContext value={value}>{children}</AuthContext>;
}

/**
 * Gives access to the auth state and actions.
 *
 * @returns The context value.
 * @throws Error when used outside {@link AuthProvider}.
 */
export function useAuth(): AuthContextValue {
  const value = use(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
