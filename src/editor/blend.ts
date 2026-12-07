import type { BlendMode } from './types';
/** Canvas 2D composite operation for each blend mode. */
export const compositeOp = (b: BlendMode): GlobalCompositeOperation => (b === 'normal' ? 'source-over' : b) as GlobalCompositeOperation;
