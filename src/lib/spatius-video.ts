import type { IAgoraRTCClient } from 'agora-rtc-sdk-ng';
import type { CallSession } from './model';

export async function prepareSpatius(config: NonNullable<CallSession['spatius']>) {
  const [{ AvatarManager, AvatarSDK, AvatarView, DrivingServiceMode }, { AgoraProvider, AvatarPlayer }] =
    await Promise.all([import('@spatius/avatarkit'), import('@spatius/avatarkit-rtc')]);
  await AvatarSDK.initialize(config.appId, { drivingServiceMode: DrivingServiceMode.rtc });
  const avatar = await AvatarManager.shared.load(config.avatarId);
  return async function attach(client: IAgoraRTCClient, container: HTMLElement, onFirstFrame: () => void) {
    // AvatarKit sets its host to position: relative. Keep the call overlay separate.
    const host = document.createElement('div');
    host.className = 'spatius-avatar';
    container.appendChild(host);
    let view: InstanceType<typeof AvatarView> | undefined;
    let player: InstanceType<typeof AvatarPlayer> | undefined;
    const close = async () => {
      if (view) view.onFirstRendering = undefined;
      try { await player?.detach(); } finally { view?.dispose(); host.remove(); }
    };
    try {
      view = new AvatarView(avatar, host);
      view.onFirstRendering = onFirstFrame;
      player = new AvatarPlayer(new AgoraProvider(), view);
      await player.attach(client);
      return close;
    } catch (error) {
      await close().catch(() => {});
      throw error;
    }
  };
}
