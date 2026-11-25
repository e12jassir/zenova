export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface CircuitBreakerConfig {
  readonly failureThreshold: number;
  readonly recoveryCooldownMs: number;
}

/**
 * In-memory circuit breaker for server-side direct stream resolvers.
 */
export class ProviderCircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failureCount = 0;
  private lastFailureTime = 0;

  constructor(
    readonly providerId: string,
    private readonly config: CircuitBreakerConfig = {
      failureThreshold: 2,
      recoveryCooldownMs: 120_000,
    },
  ) {}

  getState(): CircuitState {
    if (this.state === 'OPEN' && Date.now() - this.lastFailureTime >= this.config.recoveryCooldownMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  isAvailable(): boolean {
    const current = this.getState();
    return current === 'CLOSED' || current === 'HALF_OPEN';
  }

  recordSuccess(): void {
    this.failureCount = 0;
    this.lastFailureTime = 0;
    this.state = 'CLOSED';
  }

  recordFailure(): void {
    this.failureCount += 1;
    this.lastFailureTime = Date.now();
    if (this.failureCount >= this.config.failureThreshold) {
      this.state = 'OPEN';
    }
  }
}
