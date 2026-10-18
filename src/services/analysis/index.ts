import type { AnalysisService } from './AnalysisService';
import { PaywalledAnalysisService } from './PaywalledAnalysisService';
import { RemoteAnalysisService } from './RemoteAnalysisService';

export type { AnalysisService } from './AnalysisService';
export { LimitReachedError } from './PaywalledAnalysisService';
export { RemoteAnalysisService };

export const analysisService: AnalysisService = new PaywalledAnalysisService(new RemoteAnalysisService());
