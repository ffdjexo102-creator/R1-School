/**
 * ErrorBoundary — graceful recovery around complex screens and WebViews.
 *
 * Without a React Error Boundary in Hermes release builds, any unhandled
 * synchronous render error crashes the entire Android process back to the home
 * screen. Wrapping routes and the presentation editor lets users recover cleanly.
 */

import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button } from '@/design/components/Button';
import { StateView } from '@/design/components/StateView';
import { spacing } from '@/design/tokens';

export interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  fallbackBody?: string;
  retryLabel?: string;
  backLabel?: string;
  onBack?: () => void;
  onReset?: () => void;
  style?: StyleProp<ViewStyle>;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : 'Unexpected render error';
    return { hasError: true, message };
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { fallbackTitle, fallbackBody, retryLabel, backLabel, onBack, style } = this.props;

    return (
      <View style={[styles.container, style]} testID="error-boundary-fallback">
        <StateView
          kind="error"
          title={fallbackTitle}
          body={fallbackBody}
          retryLabel={retryLabel}
          onRetry={this.handleReset}
          action={
            onBack && backLabel ? (
              <Button
                label={backLabel}
                variant="ghost"
                fullWidth={false}
                onPress={onBack}
                style={styles.backButton}
              />
            ) : undefined
          }
        />
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  backButton: {
    marginTop: spacing.sm,
  },
});
