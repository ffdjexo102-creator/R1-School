import type { ApiErrorKind, CallAccountingRecord, CallCategory } from '@r1/contracts';

export interface CallAccountingEvent {
  timestampMs: number;
  category: 'primary' | 'conditional_repair' | 'pexels';
  modelOrService: string;
  isRetry: boolean;
  outcome: 'ok' | 'failed';
  errorKind?: ApiErrorKind;
}

/**
 * Accurate Call Accounting Ledger separating:
 *   - Gemini Primary Calls
 *   - Gemini Conditional Repair Calls
 *   - Pexels API Calls
 *   - Retry Requests
 * Tracks every attempt accurately even when requests fail or fall back.
 */
export class CallAccountingLedger {
  private geminiPrimaryCalls = 0;
  private geminiConditionalRepairCalls = 0;
  private pexelsApiCalls = 0;
  private retryRequests = 0;
  private readonly events: CallAccountingEvent[] = [];

  recordGeminiCall(params: {
    callCategory: CallCategory;
    modelId: string;
    isRetry: boolean;
    outcome: 'ok' | 'failed';
    errorKind?: ApiErrorKind;
    timestampMs?: number;
  }): void {
    if (params.isRetry) {
      this.retryRequests += 1;
    } else if (params.callCategory === 'primary') {
      this.geminiPrimaryCalls += 1;
    } else {
      this.geminiConditionalRepairCalls += 1;
    }

    this.events.push({
      timestampMs: params.timestampMs ?? Date.now(),
      category: params.callCategory,
      modelOrService: params.modelId,
      isRetry: params.isRetry,
      outcome: params.outcome,
      errorKind: params.errorKind,
    });
  }

  recordPexelsCall(params: {
    outcome: 'ok' | 'failed';
    isRetry?: boolean;
    errorKind?: ApiErrorKind;
    timestampMs?: number;
  }): void {
    const isRetry = params.isRetry ?? false;
    if (isRetry) {
      this.retryRequests += 1;
    } else {
      this.pexelsApiCalls += 1;
    }

    this.events.push({
      timestampMs: params.timestampMs ?? Date.now(),
      category: 'pexels',
      modelOrService: 'pexels',
      isRetry,
      outcome: params.outcome,
      errorKind: params.errorKind,
    });
  }

  getRecord(): CallAccountingRecord {
    return {
      geminiPrimaryCalls: this.geminiPrimaryCalls,
      geminiConditionalRepairCalls: this.geminiConditionalRepairCalls,
      pexelsApiCalls: this.pexelsApiCalls,
      retryRequests: this.retryRequests,
    };
  }

  getEvents(): readonly CallAccountingEvent[] {
    return [...this.events];
  }

  reset(): void {
    this.geminiPrimaryCalls = 0;
    this.geminiConditionalRepairCalls = 0;
    this.pexelsApiCalls = 0;
    this.retryRequests = 0;
    this.events.length = 0;
  }
}
