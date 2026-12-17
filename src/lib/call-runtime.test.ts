import { describe, expect, it } from 'vitest';
import { remainingCallSeconds, microphoneErrorKey, microphoneErrorReason } from './call-runtime';
describe('call recovery and elapsed time', () => {
  it('accounts for time spent in a background tab without negative time', () => {
    expect(remainingCallSeconds(61000, 1000)).toBe(60);
    expect(remainingCallSeconds(61000, 41500)).toBe(20);
    expect(remainingCallSeconds(61000, 90000)).toBe(0);
  });
  it('recognizes both browser and SDK permission errors', () => {
    expect(microphoneErrorKey(new DOMException('Denied', 'NotAllowedError'))).toBe('voice.microphoneDenied');
    expect(microphoneErrorKey({ code: 'PERMISSION_DENIED' })).toBe('voice.microphoneDenied');
    expect(microphoneErrorKey({ name: 'NotFoundError' })).toBe('voice.microphoneMissing');
    expect(microphoneErrorKey({ name: 'NotReadableError' })).toBe('voice.microphoneBusy');
    expect(microphoneErrorKey(null)).toBe('voice.weCouldntConnectThisCallCheckYour');
  });
});

it('classifies SDK permission and unavailable devices using the same evidence as the error message', () => {
  expect(microphoneErrorReason({ code: 'PERMISSION_DENIED' })).toBe('permission');
  expect(microphoneErrorReason({ code: 'DEVICE_NOT_FOUND' })).toBe('device');
  expect(microphoneErrorReason(new DOMException('busy', 'NotReadableError'))).toBe('device');
  expect(microphoneErrorReason(new Error('Unknown'))).toBeUndefined();
});
