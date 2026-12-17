export const MIN_CALL_SECONDS = 15;
export function remainingCallSeconds(deadline: number, now: number) {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
export function microphoneErrorKey(error: unknown) {
  const e = error as { name?: string; code?: string; message?: string } | null;
  const detail = `${e?.name ?? ''} ${e?.code ?? ''} ${e?.message ?? ''}`;
  if (/NotAllowed|PERMISSION|PermissionDenied/i.test(detail)) return 'voice.microphoneDenied';
  if (/NotFound|DEVICE_NOT_FOUND|DevicesNotFound/i.test(detail)) return 'voice.microphoneMissing';
  if (/NotReadable|TRACK_START|DEVICE_IN_USE/i.test(detail)) return 'voice.microphoneBusy';
  return 'voice.weCouldntConnectThisCallCheckYour';
}

export function microphoneErrorReason(error: unknown) {
  switch (microphoneErrorKey(error)) {
    case 'voice.microphoneDenied': return 'permission';
    case 'voice.microphoneMissing':
    case 'voice.microphoneBusy': return 'device';
    default: return undefined;
  }
}
