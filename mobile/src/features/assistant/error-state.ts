import {
  isAiConfigError,
  isEmailVerificationError,
  isForbiddenError,
  isRetryableError,
  isSessionExpiredError,
  isWelcomeRequiredError,
} from '@/features/shared/r1fetch';
import { AppError } from '@/lib/api/errors';
import type { MessageKey } from '@/lib/i18n/messages';

export type AssistantErrorState =
  | { kind: 'retryable'; message: string }
  | { kind: 'reauth'; message: string }
  | { kind: 'ai_config'; message: string }
  | { kind: 'forbidden'; message: string };

export interface AssistantErrorClassification {
  welcomeRequired: boolean;
  errorState: AssistantErrorState | null;
}

function safeDetail(thrown: unknown, fallback: string): string {
  const detail = thrown instanceof Error ? thrown.message.trim() : '';
  return detail && detail.length <= 300 ? detail : fallback;
}

/**
 * Map a thrown transport/server error into an explicit UI state so terminal
 * auth/permission/configuration errors never trap the user in a retry loop.
 */
export function classifyAssistantError(
  thrown: unknown,
  t: (key: MessageKey) => string,
): AssistantErrorClassification {
  if (isWelcomeRequiredError(thrown)) {
    return { welcomeRequired: true, errorState: null };
  }

  if (isAiConfigError(thrown)) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'ai_config',
        message: safeDetail(thrown, t('assistant.aiKeyRequired')),
      },
    };
  }

  if (isSessionExpiredError(thrown)) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'reauth',
        message: t('error.unauthorized'),
      },
    };
  }

  if (isEmailVerificationError(thrown)) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'forbidden',
        message: t('assistant.emailVerificationRequired'),
      },
    };
  }

  if (isForbiddenError(thrown)) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'forbidden',
        message: safeDetail(thrown, t('error.forbidden')),
      },
    };
  }

  if (thrown instanceof AppError && (thrown.kind === 'validation' || thrown.kind === 'notFound')) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'forbidden',
        message: safeDetail(thrown, t('assistant.error')),
      },
    };
  }

  if (thrown instanceof AppError && !isRetryableError(thrown)) {
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'forbidden',
        message: safeDetail(thrown, t('assistant.error')),
      },
    };
  }

  if (thrown instanceof AppError) {
    if (thrown.kind === 'offline' || thrown.kind === 'timeout' || thrown.kind === 'rateLimited') {
      return {
        welcomeRequired: false,
        errorState: {
          kind: 'retryable',
          message: t(thrown.messageKey),
        },
      };
    }
    return {
      welcomeRequired: false,
      errorState: {
        kind: 'retryable',
        message: safeDetail(thrown, t(thrown.messageKey)),
      },
    };
  }

  return {
    welcomeRequired: false,
    errorState: {
      kind: 'retryable',
      message: safeDetail(thrown, t('assistant.error')),
    },
  };
}

export interface RegeneratePlan<T extends { role: string; persisted?: boolean }> {
  truncated: T[];
  userToPersist?: T;
}

/**
 * Prepare history and persistence state for retrying the latest user turn.
 * Ensures a previously failed (unpersisted) user turn is saved upon retry
 * without duplicating already-persisted user messages.
 */
export function planRegenerateTurn<T extends { role: string; persisted?: boolean }>(
  messages: T[],
): RegeneratePlan<T> | null {
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx < 0) return null;
  const truncated = messages.slice(0, lastUserIdx + 1);
  const lastUser = messages[lastUserIdx];
  return {
    truncated,
    userToPersist: lastUser.persisted ? undefined : lastUser,
  };
}
