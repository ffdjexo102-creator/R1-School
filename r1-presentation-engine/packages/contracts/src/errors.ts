export type R1EngineErrorCode =
  | 'SCHEMA_VALIDATION_ERROR'
  | 'INTEGRITY_ERROR'
  | 'SIGNATURE_ERROR'
  | 'ZIP_SECURITY_ERROR'
  | 'MIGRATION_ERROR'
  | 'ASSET_RESOLUTION_ERROR';

export class R1EngineError extends Error {
  readonly code: R1EngineErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: R1EngineErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'R1EngineError';
    this.code = code;
    this.details = details;
  }
}

export class SchemaValidationError extends R1EngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('SCHEMA_VALIDATION_ERROR', message, details);
    this.name = 'SchemaValidationError';
  }
}

export class IntegrityError extends R1EngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('INTEGRITY_ERROR', message, details);
    this.name = 'IntegrityError';
  }
}

export class SignatureError extends R1EngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('SIGNATURE_ERROR', message, details);
    this.name = 'SignatureError';
  }
}

export class ZipSecurityError extends R1EngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('ZIP_SECURITY_ERROR', message, details);
    this.name = 'ZipSecurityError';
  }
}

export class MigrationError extends R1EngineError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('MIGRATION_ERROR', message, details);
    this.name = 'MigrationError';
  }
}
