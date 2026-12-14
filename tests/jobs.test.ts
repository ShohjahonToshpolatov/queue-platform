import { describe, expect, it } from 'vitest';
import { executeWithRetry } from '../src/jobs/retry';

describe('Background job retry behavior', () => {
  it('retries transient failures and succeeds after a later attempt', async () => {
    let attempts = 0;
    const result = await executeWithRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new Error('transient');
        }
        return 'delivered';
      },
      { maxAttempts: 3, baseDelayMs: 1 }
    );

    expect(result).toBe('delivered');
    expect(attempts).toBe(3);
  });

  it('throws the last error after retries are exhausted', async () => {
    let attempts = 0;

    await expect(
      executeWithRetry(
        async () => {
          attempts += 1;
          throw new Error(`failure-${attempts}`);
        },
        { maxAttempts: 2, baseDelayMs: 1 }
      )
    ).rejects.toThrow('failure-2');
    expect(attempts).toBe(2);
  });
});
