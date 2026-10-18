import { ApiError } from '@/services/api/client';
import { presentPaywall } from '@/services/purchases';
import type { RecitationAnalysis, RecitationAnalysisRequest } from '@/types';

import type { AnalysisService } from './AnalysisService';

/** The free daily limit is reached and the user didn't subscribe — `message` explains it, ready to show. */
export class LimitReachedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LimitReachedError';
  }
}

/**
 * The backend enforces the free daily ayah and answers 402 "limit_reached"
 * when it is used up. Then the paywall opens; after a purchase the same
 * recording is analysed straight away, so the user doesn't record again.
 */
export class PaywalledAnalysisService implements AnalysisService {
  constructor(private readonly inner: AnalysisService) {}

  async analyze(request: RecitationAnalysisRequest): Promise<RecitationAnalysis> {
    try {
      return await this.inner.analyze(request);
    } catch (error) {
      if (!(error instanceof ApiError && error.code === 'limit_reached')) throw error;
      const subscribed = await presentPaywall().catch(() => false);
      if (!subscribed) throw new LimitReachedError(error.message);
      return this.inner.analyze(request);
    }
  }
}
