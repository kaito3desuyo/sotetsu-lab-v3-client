import type { RevisionComparisonDto } from '../../usecase/dtos/revision-comparison.dto';

/** API の revision-comparison の応答。列車は trip-summaries と同じ要約で、項目名は DTO と同じなので素通しする */
export type RevisionComparisonModel = RevisionComparisonDto;
