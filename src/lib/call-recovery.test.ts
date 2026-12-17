import { describe, expect, it } from 'vitest';
import { RequestError } from './api-client';
import { callCanRetry } from './call-recovery';
describe('call recovery actions', () => {
  it('does not invite immediate retry when the daily limit or balance is exhausted', () => {
    expect(callCanRetry(new RequestError('limit', 'Limit', 429))).toBe(false);
    expect(callCanRetry(new RequestError('minutes', 'Minutes', 402))).toBe(false);
  });
  it('allows retry for temporary connection and device failures', () => {
    expect(callCanRetry(new RequestError('network', 'Offline', 0))).toBe(true);
    expect(callCanRetry(new Error('Microphone permission denied'))).toBe(true);
    expect(callCanRetry(new RequestError('service', 'Unavailable', 502))).toBe(true);
  });
});

import { isVideoCapacityError } from './call-recovery';
it('offers capacity recovery only for a confirmed video-credit error', () => {
  const credits = new RequestError('errors.videoCapacityUnavailable', 'Capacity', 503);
  expect(isVideoCapacityError(credits, 'video')).toBe(true);
  expect(isVideoCapacityError(credits, 'voice')).toBe(false);
  expect(isVideoCapacityError(new RequestError('errors.videoUnavailable', 'Unavailable', 503), 'video')).toBe(false);
  expect(isVideoCapacityError(new RequestError('errors.todaysCallLimitHasBeenReachedPlease', 'Limit', 429), 'video')).toBe(false);
  expect(isVideoCapacityError(new Error('credits'), 'video')).toBe(false);
});
