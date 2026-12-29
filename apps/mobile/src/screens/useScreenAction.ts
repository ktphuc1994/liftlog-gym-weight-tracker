import { useState } from 'react';

/** State of the actions of one screen. */
export interface ScreenAction<Name extends string> {
  /** The action that is running, or `null`. */
  running: Name | null;
  /** Message of the last failed action, or `null`. */
  error: string | null;
  /**
   * Runs an action and keeps the message of its failure. Never rejects.
   *
   * @param name - Which action this is.
   * @param action - The action.
   * @param toMessage - Turns what it threw into the message to show.
   */
  run: (
    name: Name,
    action: () => Promise<void>,
    toMessage: (error: unknown) => string,
  ) => Promise<void>;
}

/**
 * Tracks the running action and the last error of a screen.
 *
 * @returns The state and the runner.
 */
export function useScreenAction<Name extends string>(): ScreenAction<Name> {
  const [running, setRunning] = useState<Name | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run: ScreenAction<Name>['run'] = async (name, action, toMessage) => {
    setRunning(name);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(toMessage(failure));
    } finally {
      setRunning(null);
    }
  };

  return { running, error, run };
}
