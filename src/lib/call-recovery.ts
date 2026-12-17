import { RequestError } from './api-client';
export function callCanRetry(error: unknown) {
  return !(error instanceof RequestError && [402, 429].includes(error.status));
}

export function isVideoCapacityError(error: unknown, mode: 'voice' | 'video') {
  return mode === 'video' && error instanceof RequestError
    && error.errorKey === 'errors.videoCapacityUnavailable';
}
