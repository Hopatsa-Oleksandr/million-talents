import Peer, { DataConnection, MediaConnection } from 'peerjs';
import { PeerPacket, PlayerInfo, RoomSettings } from './types';

const PEER_PREFIX = 'mt-talents-room-';
const PING_INTERVAL_MS = 4_000;
const HEARTBEAT_TIMEOUT_MS = 12_000;
const RECONNECT_INTERVAL_MS = 7_000;

export type NetworkRole = 'none' | 'host' | 'client';
export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface NetworkCallbacks {
  onPacket: (packet: PeerPacket, fromPeerId: string) => void;
  onConnectionStatus?: (status: ConnectionStatus, message?: string) => void;
  onPeerDisconnect?: (peerId: string) => void;
  onMicStateChange?: (available: boolean) => void;
  onAudioLevel?: (level: number) => void;
}

class NetworkManager {
  private peer: Peer | null = null;
  private role: NetworkRole = 'none';
  private roomCode = '';
  private localPlayerId = '';
  private localPlayerName = '';

  private hostConn: DataConnection | null = null;
  private clientConns: Map<string, DataConnection> = new Map();

  private localStream: MediaStream | null = null;
  private mediaCalls: Map<string, MediaConnection> = new Map();
  private remoteAudios: Map<string, HTMLAudioElement> = new Map();
  private micAvailable = false;

  private analyserCtx: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserRaf: number | null = null;
  private analyserData = new Uint8Array(32);

  private callbacks: NetworkCallbacks | null = null;

  private intentionalDisconnect = false;
  private hasEverConnected = false;
  private isAttemptingReconnect = false;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private lastActivityTs = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleNetworkBack);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  public setCallbacks(cb: NetworkCallbacks | null): void {
    this.callbacks = cb;
  }

  public getRole(): NetworkRole {
    return this.role;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getLocalPlayerId(): string {
    return this.localPlayerId;
  }

  public isMicAvailable(): boolean {
    return this.micAvailable;
  }

  public isConnected(): boolean {
    if (this.role === 'client') {
      return Boolean(this.hostConn && this.hostConn.open);
    }
    if (this.role === 'host') {
      return Boolean(this.peer && !this.peer.destroyed && !this.peer.disconnected && this.peer.open);
    }
    return false;
  }

  public generateRoomCode(): string {
    return Math.floor(1000 + Math.random() * 9000).toString();
  }

  private createPeerInstance(peerId?: string): Peer {
    const options = {
      debug: 0,
      config: {
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
        ],
      },
    };
    return peerId ? new Peer(peerId, options) : new Peer(options);
  }

  public async requestMicrophoneSilently(): Promise<boolean> {
    if (this.localStream) {
      this.micAvailable = true;
      this.callbacks?.onMicStateChange?.(true);
      return true;
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        this.micAvailable = false;
        this.callbacks?.onMicStateChange?.(false);
        return false;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      stream.getAudioTracks().forEach((track) => {
        track.enabled = false;
      });

      this.localStream = stream;
      this.micAvailable = true;
      this.callbacks?.onMicStateChange?.(true);
      this.attachLocalAnalyser(stream);
      return true;
    } catch {
      this.micAvailable = false;
      this.callbacks?.onMicStateChange?.(false);
      return false;
    }
  }

  private attachLocalAnalyser(stream: MediaStream): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.analyserCtx) {
        this.analyserCtx = new AudioCtx();
      }
      const source = this.analyserCtx.createMediaStreamSource(stream);
      this.analyserNode = this.analyserCtx.createAnalyser();
      this.analyserNode.fftSize = 64;
      this.analyserData = new Uint8Array(this.analyserNode.frequencyBinCount);
      source.connect(this.analyserNode);
      this.startAnalyserLoop();
    } catch {
      // ignore
    }
  }

  private startAnalyserLoop(): void {
    if (this.analyserRaf !== null) return;
    const tick = () => {
      if (this.analyserNode) {
        this.analyserNode.getByteFrequencyData(this.analyserData);
        let sum = 0;
        for (let i = 0; i < this.analyserData.length; i++) {
          sum += this.analyserData[i];
        }
        const avg = sum / (this.analyserData.length * 255);
        this.callbacks?.onAudioLevel?.(Math.min(1, avg * 2.4));
      }
      this.analyserRaf = window.requestAnimationFrame(tick);
    };
    this.analyserRaf = window.requestAnimationFrame(tick);
  }

  public setPttActive(active: boolean): void {
    if (this.localStream) {
      this.localStream.getAudioTracks().forEach((track) => {
        track.enabled = active;
      });
    }
    if (this.analyserCtx && this.analyserCtx.state === 'suspended') {
      void this.analyserCtx.resume();
    }
    this.send({
      type: 'PTT_STATUS',
      playerId: this.localPlayerId,
      isSpeaking: active,
    });
  }

  public async hostRoom(playerName: string): Promise<{ roomCode: string; playerId: string }> {
    this.disconnect();
    this.intentionalDisconnect = false;
    this.hasEverConnected = false;
    this.role = 'host';
    this.localPlayerName = playerName.trim() || 'Ведущий';
    this.roomCode = this.generateRoomCode();
    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    this.localPlayerId = peerId;

    this.callbacks?.onConnectionStatus?.('connecting', 'Создаём студийную комнату…');
    void this.requestMicrophoneSilently();

    return new Promise((resolve, reject) => {
      const peer = this.createPeerInstance(peerId);
      this.peer = peer;

      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Не удалось подключиться к серверу PeerJS. Проверьте интернет.'));
        }
      }, 12_000);

      peer.on('open', (id) => {
        window.clearTimeout(timeout);
        this.localPlayerId = id;
        this.hasEverConnected = true;
        this.callbacks?.onConnectionStatus?.('connected', `Комната ${this.roomCode} открыта`);
        if (!settled) {
          settled = true;
          resolve({ roomCode: this.roomCode, playerId: id });
        }
      });

      peer.on('connection', (conn) => {
        this.setupDataConnection(conn, true);
      });

      peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      peer.on('disconnected', () => {
        if (!this.intentionalDisconnect && this.hasEverConnected) {
          this.scheduleReconnect('Связь с сервером потеряна — восстанавливаем комнату…');
        }
      });

      peer.on('error', (err: Error & { type?: string }) => {
        window.clearTimeout(timeout);
        if (!settled) {
          settled = true;
          this.callbacks?.onConnectionStatus?.(
            'error',
            err?.message || 'Ошибка соединения комнаты'
          );
          reject(err);
        } else if (!this.intentionalDisconnect) {
          this.scheduleReconnect('Переподключаем студийную комнату…');
        }
      });
    });
  }

  public async joinRoom(
    roomCode: string,
    playerName: string
  ): Promise<{ roomCode: string; playerId: string }> {
    this.disconnect();
    const cleanCode = roomCode.replace(/\D/g, '').slice(0, 4);
    if (cleanCode.length !== 4) {
      throw new Error('Введите 4-значный код комнаты.');
    }

    this.intentionalDisconnect = false;
    this.hasEverConnected = false;
    this.role = 'client';
    this.roomCode = cleanCode;
    this.localPlayerName = playerName.trim() || 'Игрок';
    const hostPeerId = `${PEER_PREFIX}${cleanCode}`;

    this.callbacks?.onConnectionStatus?.('connecting', `Подключаемся к комнате ${cleanCode}…`);
    void this.requestMicrophoneSilently();

    return new Promise((resolve, reject) => {
      const peer = this.createPeerInstance();
      this.peer = peer;

      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Комната не найдена или хост не отвечает.'));
        }
      }, 12_000);

      peer.on('open', (myId) => {
        this.localPlayerId = myId;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          window.clearTimeout(timeout);
          this.hasEverConnected = true;
          this.lastActivityTs = Date.now();
          this.stopReconnectLoop();
          this.setupDataConnection(conn, false);
          this.startClientHeartbeat();
          this.callbacks?.onConnectionStatus?.('connected', `Подключено к комнате ${cleanCode}`);

          conn.send({
            type: 'JOIN_REQUEST',
            playerId: myId,
            playerName: this.localPlayerName,
          } satisfies PeerPacket);

          this.callPeerWithStream(hostPeerId);

          if (!settled) {
            settled = true;
            resolve({ roomCode: cleanCode, playerId: myId });
          }
        });

        conn.on('error', (err) => {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            reject(err);
          }
        });
      });

      peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          this.callbacks?.onConnectionStatus?.(
            'error',
            'Не удалось найти комнату с таким кодом.'
          );
          reject(err);
        } else if (!this.intentionalDisconnect) {
          this.scheduleReconnect(`Переподключаемся к комнате ${cleanCode}…`);
        }
      });
    });
  }

  private setupDataConnection(conn: DataConnection, isIncomingOnHost: boolean): void {
    if (isIncomingOnHost) {
      this.clientConns.set(conn.peer, conn);
    }

    conn.on('data', (raw) => {
      this.lastActivityTs = Date.now();
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const packet = raw as PeerPacket;

      if (packet.type === 'PING') {
        if (conn.open) {
          conn.send({ type: 'PONG', t: packet.t } satisfies PeerPacket);
        }
        return;
      }
      if (packet.type === 'PONG') return;

      if (this.role === 'host' && (packet.type === 'REACTION' || packet.type === 'PTT_STATUS')) {
        this.broadcastFromHost(packet, conn.peer);
      }

      if (packet.type === 'LOBBY_SYNC' && this.role === 'client') {
        this.syncVoiceMesh(packet.players);
      }

      this.callbacks?.onPacket(packet, conn.peer);
    });

    conn.on('close', () => {
      if (isIncomingOnHost) {
        if (this.clientConns.get(conn.peer) === conn) {
          this.clientConns.delete(conn.peer);
        }
        this.removeRemoteAudio(conn.peer);
        this.callbacks?.onPeerDisconnect?.(conn.peer);
      } else if (this.hostConn === conn) {
        this.stopClientHeartbeat();
        this.removeRemoteAudio(conn.peer);
        if (!this.intentionalDisconnect && this.hasEverConnected) {
          this.scheduleReconnect('Связь с хостом потеряна — переподключаемся…');
        } else {
          this.callbacks?.onPeerDisconnect?.(conn.peer);
        }
      }
    });

    conn.on('error', () => {
      if (!isIncomingOnHost && this.hostConn === conn && !this.intentionalDisconnect) {
        this.stopClientHeartbeat();
        this.scheduleReconnect('Потеряна связь с хостом — восстанавливаем…');
      }
    });
  }

  private startClientHeartbeat(): void {
    this.stopClientHeartbeat();
    this.lastActivityTs = Date.now();
    this.pingTimer = window.setInterval(() => {
      if (this.role !== 'client' || !this.hostConn || !this.hostConn.open) return;
      if (Date.now() - this.lastActivityTs > HEARTBEAT_TIMEOUT_MS) {
        this.stopClientHeartbeat();
        this.scheduleReconnect('Связь пропала (таймаут сети) — переподключаемся…');
        return;
      }
      this.hostConn.send({ type: 'PING', t: Date.now() } satisfies PeerPacket);
    }, PING_INTERVAL_MS);
  }

  private stopClientHeartbeat(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private scheduleReconnect(message: string): void {
    if (this.intentionalDisconnect || !this.roomCode || this.role === 'none') return;
    this.callbacks?.onConnectionStatus?.('reconnecting', message);

    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setInterval(() => {
      void this.attemptReconnect();
    }, RECONNECT_INTERVAL_MS);

    void this.attemptReconnect();
  }

  private stopReconnectLoop(): void {
    if (this.reconnectTimer !== null) {
      window.clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.isAttemptingReconnect = false;
  }

  public forceReconnect(): void {
    if (this.intentionalDisconnect || !this.roomCode || this.role === 'none') return;
    this.isAttemptingReconnect = false;
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
    this.callbacks?.onConnectionStatus?.('reconnecting', 'Пересоздаём канал связи…');
    void this.attemptReconnect();
  }

  private async attemptReconnect(): Promise<void> {
    if (
      this.intentionalDisconnect ||
      this.isAttemptingReconnect ||
      !this.roomCode ||
      this.role === 'none'
    ) {
      return;
    }

    if (this.role === 'client' && this.hostConn?.open) {
      this.stopReconnectLoop();
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.callbacks?.onConnectionStatus?.('reconnecting', 'Нет интернета — ждём появления сети…');
      return;
    }

    this.isAttemptingReconnect = true;

    try {
      if (this.role === 'host') {
        if (this.peer && !this.peer.destroyed && !this.peer.disconnected && this.peer.open) {
          this.stopReconnectLoop();
          this.callbacks?.onConnectionStatus?.('connected', `Комната ${this.roomCode} активна`);
          return;
        }

        try {
          this.peer?.destroy();
        } catch {
          // ignore
        }
        this.peer = null;

        const peer = this.createPeerInstance(`${PEER_PREFIX}${this.roomCode}`);
        this.peer = peer;

        peer.on('open', (id) => {
          this.localPlayerId = id;
          this.stopReconnectLoop();
          this.callbacks?.onConnectionStatus?.('connected', `Комната ${this.roomCode} восстановлена`);
        });

        peer.on('connection', (conn) => {
          this.setupDataConnection(conn, true);
        });

        peer.on('call', (call) => {
          this.handleIncomingMediaCall(call);
        });

        peer.on('error', () => {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          this.isAttemptingReconnect = false;
        });
      } else {
        try {
          this.hostConn?.close();
        } catch {
          // ignore
        }
        this.hostConn = null;

        try {
          this.peer?.destroy();
        } catch {
          // ignore
        }
        this.peer = null;

        const hostPeerId = `${PEER_PREFIX}${this.roomCode}`;
        const peer = this.createPeerInstance();
        this.peer = peer;

        peer.on('open', (myId) => {
          this.localPlayerId = myId;
          const conn = peer.connect(hostPeerId, { reliable: true });
          this.hostConn = conn;

          conn.on('open', () => {
            this.lastActivityTs = Date.now();
            this.stopReconnectLoop();
            this.setupDataConnection(conn, false);
            this.startClientHeartbeat();
            this.callbacks?.onConnectionStatus?.('connected', `Связь с комнатой ${this.roomCode} восстановлена`);

            conn.send({
              type: 'JOIN_REQUEST',
              playerId: myId,
              playerName: this.localPlayerName,
            } satisfies PeerPacket);

            this.callPeerWithStream(hostPeerId);
          });

          conn.on('error', () => {
            this.isAttemptingReconnect = false;
          });
        });

        peer.on('call', (call) => {
          this.handleIncomingMediaCall(call);
        });

        peer.on('error', () => {
          try {
            peer.destroy();
          } catch {
            // ignore
          }
          if (this.peer === peer) this.peer = null;
          this.isAttemptingReconnect = false;
        });
      }
    } catch {
      this.isAttemptingReconnect = false;
    }
  }

  private handleNetworkBack = (): void => {
    if (!this.intentionalDisconnect && this.hasEverConnected && !this.isConnected()) {
      this.forceReconnect();
    }
  };

  private handleVisibilityChange = (): void => {
    if (
      document.visibilityState === 'visible' &&
      !this.intentionalDisconnect &&
      this.hasEverConnected
    ) {
      if (!this.isConnected()) {
        this.forceReconnect();
      } else if (this.role === 'client' && this.hostConn?.open) {
        if (Date.now() - this.lastActivityTs > HEARTBEAT_TIMEOUT_MS) {
          this.forceReconnect();
        } else {
          this.hostConn.send({ type: 'PING', t: Date.now() } satisfies PeerPacket);
        }
      }
    }
  };

  private syncVoiceMesh(players: PlayerInfo[]): void {
    if (!this.peer || !this.localStream) return;
    for (const p of players) {
      if (p.id !== this.localPlayerId && !this.mediaCalls.has(p.id)) {
        if (this.localPlayerId > p.id) {
          this.callPeerWithStream(p.id);
        }
      }
    }
  }

  public callPeerWithStream(targetPeerId: string): void {
    if (!this.peer || !this.localStream || targetPeerId === this.localPlayerId) return;
    if (this.mediaCalls.has(targetPeerId)) return;

    try {
      const call = this.peer.call(targetPeerId, this.localStream);
      if (call) {
        this.registerMediaCall(call);
      }
    } catch {
      // ignore
    }
  }

  private handleIncomingMediaCall(call: MediaConnection): void {
    try {
      if (this.localStream) {
        call.answer(this.localStream);
      } else {
        const silentStream = this.createSilentMediaStream();
        call.answer(silentStream ?? undefined);
      }
      this.registerMediaCall(call);
    } catch {
      // ignore
    }
  }

  private createSilentMediaStream(): MediaStream | null {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const dest = ctx.createMediaStreamDestination();
      return dest.stream;
    } catch {
      return null;
    }
  }

  private registerMediaCall(call: MediaConnection): void {
    this.mediaCalls.set(call.peer, call);

    call.on('stream', (remoteStream) => {
      let audioEl = this.remoteAudios.get(call.peer);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.autoplay = true;
        audioEl.setAttribute('playsinline', 'true');
        audioEl.style.display = 'none';
        document.body.appendChild(audioEl);
        this.remoteAudios.set(call.peer, audioEl);
      }
      audioEl.srcObject = remoteStream;
      void audioEl.play().catch(() => {});
    });

    call.on('close', () => {
      this.removeRemoteAudio(call.peer);
    });
  }

  private removeRemoteAudio(peerId: string): void {
    const call = this.mediaCalls.get(peerId);
    if (call) {
      try {
        call.close();
      } catch {
        // ignore
      }
      this.mediaCalls.delete(peerId);
    }
    const audioEl = this.remoteAudios.get(peerId);
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.remove();
      this.remoteAudios.delete(peerId);
    }
  }

  public send(packet: PeerPacket): void {
    if (this.role === 'host') {
      this.broadcastFromHost(packet);
    } else if (this.role === 'client' && this.hostConn?.open) {
      this.hostConn.send(packet);
    }
  }

  public sendToPeer(peerId: string, packet: PeerPacket): void {
    const conn = this.clientConns.get(peerId);
    if (conn?.open) {
      conn.send(packet);
    }
  }

  public broadcastFromHost(packet: PeerPacket, excludePeerId?: string): void {
    this.clientConns.forEach((conn, peerId) => {
      if (peerId !== excludePeerId && conn.open) {
        conn.send(packet);
      }
    });
  }

  public syncLobbyFromHost(settings: RoomSettings, players: PlayerInfo[]): void {
    if (this.role !== 'host') return;
    this.broadcastFromHost({
      type: 'LOBBY_SYNC',
      roomCode: this.roomCode,
      settings,
      players,
    });
  }

  public disconnect(): void {
    this.intentionalDisconnect = true;
    this.hasEverConnected = false;
    this.stopClientHeartbeat();
    this.stopReconnectLoop();

    if (this.analyserRaf !== null) {
      window.cancelAnimationFrame(this.analyserRaf);
      this.analyserRaf = null;
    }

    this.clientConns.forEach((c) => {
      try {
        c.close();
      } catch {
        // ignore
      }
    });
    this.clientConns.clear();

    if (this.hostConn) {
      try {
        this.hostConn.close();
      } catch {
        // ignore
      }
      this.hostConn = null;
    }

    Array.from(this.mediaCalls.keys()).forEach((peerId) => this.removeRemoteAudio(peerId));

    if (this.localStream) {
      this.localStream.getTracks().forEach((t) => t.stop());
      this.localStream = null;
    }
    this.micAvailable = false;

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }

    this.role = 'none';
    this.roomCode = '';
    this.localPlayerId = '';
    this.callbacks?.onConnectionStatus?.('idle');
  }
}

export const networkManager = new NetworkManager();