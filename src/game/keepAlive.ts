/**
 * KeepAliveManager:
 * 1. Requests Screen Wake Lock during active matches with automatic visibilitychange re-acquisition.
 * 2. Sends periodic (25s) and interaction-throttled (5s) postMessage heartbeats to parent iframe.
 */

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

class KeepAliveManager {
  private wakeLock: WakeLockSentinelLike | null = null;
  private heartbeatTimer: number | null = null;
  private active = false;
  private lastPingAt = 0;

  private readonly handleVisibilityChange = () => {
    if (this.active && document.visibilityState === 'visible') {
      void this.acquireWakeLock();
    }
  };

  private readonly handleUserActivity = () => {
    if (!this.active) return;
    const now = Date.now();
    if (now - this.lastPingAt >= 5000) {
      this.sendActivityPing();
    }
  };

  public start(): void {
    if (this.active) return;
    this.active = true;

    void this.acquireWakeLock();
    this.sendActivityPing();

    this.heartbeatTimer = window.setInterval(() => {
      this.sendActivityPing();
    }, 25000);

    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pointerdown', this.handleUserActivity, { passive: true });
    window.addEventListener('keydown', this.handleUserActivity, { passive: true });
  }

  public stop(): void {
    if (!this.active) return;
    this.active = false;

    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pointerdown', this.handleUserActivity);
    window.removeEventListener('keydown', this.handleUserActivity);

    void this.releaseWakeLock();
  }

  private async acquireWakeLock(): Promise<void> {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') return;
      if (this.wakeLock && !this.wakeLock.released) return;

      this.wakeLock = await nav.wakeLock.request('screen');
    } catch {
      // Silently ignore if blocked by iframe policy, battery saver, or unsupported browser
    }
  }

  private async releaseWakeLock(): Promise<void> {
    try {
      if (this.wakeLock && !this.wakeLock.released) {
        await this.wakeLock.release();
      }
    } catch {
      // Ignore release errors
    } finally {
      this.wakeLock = null;
    }
  }

  public sendActivityPing(): void {
    this.lastPingAt = Date.now();
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage(
          {
            type: 'GAME_ACTIVITY_PING',
            source: 'million-talents',
            timestamp: this.lastPingAt,
          },
          '*'
        );
      }
    } catch {
      // Ignore cross-origin frame restrictions
    }
  }
}

export const keepAliveManager = new KeepAliveManager();
