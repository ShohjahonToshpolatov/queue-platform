export interface RetryOptions {
  maxAttempts: number;
  baseDelayMs: number;
}

function sleep(delayMs: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

export async function executeWithRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= options.maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt < options.maxAttempts) {
        await sleep(options.baseDelayMs * 2 ** (attempt - 1));
      }
    }
  }

  throw lastError;
}
