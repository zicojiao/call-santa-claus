import type { IAgoraRTCClient } from 'agora-rtc-sdk-ng';
import type { CallSession } from './model';

type SpatiusConfig = NonNullable<CallSession['spatius']>;
let initialization: Promise<void> | undefined;

export async function loadSpatiusAvatar(config: SpatiusConfig) {
  const { AvatarManager, AvatarSDK, AvatarView, DrivingServiceMode } = await import('@spatius/avatarkit');
  initialization ??= AvatarSDK.initialize(config.appId, { drivingServiceMode: DrivingServiceMode.rtc }).catch(error => {
    initialization = undefined;
    throw error;
  });
  await initialization;
  if (AvatarSDK.appId !== config.appId) throw new Error('The Spatius app ID changed after initialization');

  const manager = AvatarManager.shared;
  // The SDK shares pending downloads, but load() alone can reload a finished model.
  const avatar = manager.retrieve(config.avatarId) ?? await manager.load(config.avatarId);
  return { avatar, AvatarView };
}

export async function prepareSpatius(config: SpatiusConfig) {
  const [{ avatar, AvatarView }, { AgoraProvider, AvatarPlayer }] =
    await Promise.all([loadSpatiusAvatar(config), import('@spatius/avatarkit-rtc')]);
  return async function attach(client: IAgoraRTCClient, container: HTMLElement, onFirstFrame: () => void) {
    // AvatarKit sets its host to position: relative. Keep the call overlay separate.
    const host = document.createElement('div');
    host.className = 'spatius-avatar';
    container.appendChild(host);
    const view = new AvatarView(avatar, host);
    view.onFirstRendering = onFirstFrame;
    const player = new AvatarPlayer(new AgoraProvider(), view);
    const close = async () => {
      view.onFirstRendering = undefined;
      try { await player.detach(); } finally { view.dispose(); host.remove(); }
    };
    try {
      await player.attach(client);
      return close;
    } catch (error) {
      await close().catch(() => {});
      throw error;
    }
  };
}
