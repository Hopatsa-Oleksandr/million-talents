import Peer, { DataConnection, MediaConnection } from 'peerjs';
import { PeerPacket, PlayerInfo, RoomSettings } from './types';

const PEER_PREFIX = 'mt-talents-room-';

export type NetworkRole = 'none' | 'host' | 'client';

export interface NetworkCallbacks {
  onPacket: (packet: PeerPacket, fromPeerId: string) => void;
  onConnectionStatus?: (status: 'idle' | 'connecting' | 'connected' | 'error', message?: string) => void;
  onPeerDisconnect?: (peerId: string) => void;
  onMicStateChange?: (available: boolean) => void;
  onAudioLevel?: (level: number) => void;
}

/**
 * PeerJS Host-Authoritative Multiplayer + Zero-Latency PTT Mesh Voice Manager.
 * Works purely on static hosting (Vercel) using 4-digit room codes.
 */
class NetworkManager {
  private peer: Peer | null = null;
  private role: NetworkRole = 'none';
  private roomCode = '';
  private localPlayerId = '';
  private localPlayerName = '';

  // Data connections: host keeps map of client peerId -> conn; client keeps hostConn
  private hostConn: DataConnection | null = null;
  private clientConns: Map<string, DataConnection> = new Map();

  // Persistent WebRTC PTT voice stream (initially audioTrack.enabled = false)
  private localStream: MediaStream | null = null;
  private mediaCalls: Map<string, MediaConnection> = new Map();
  private remoteAudios: Map<string, HTMLAudioElement> = new Map();
  private micAvailable = false;

  // Audio waveform analyser (local or active remote stream)
  private analyserCtx: AudioContext | null = null;
  private analyserNode: AnalyserNode | null = null;
  private analyserRaf: number | null = null;
  private analyserData = new Uint8Array(32);

  private callbacks: NetworkCallbacks | null = null;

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

  public generateRoomCode(): string {
    return Math.floor(1000 + Math.random() * 9000).toString();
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

      // Muted by default until PTT button is held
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
      // ignore analyser init issues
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
    this.role = 'host';
    this.localPlayerName = playerName.trim() || 'Ведущий';
    this.roomCode = this.generateRoomCode();
    const peerId = `${PEER_PREFIX}${this.roomCode}`;
    this.localPlayerId = peerId;

    this.callbacks?.onConnectionStatus?.('connecting', 'Создаём студийную комнату…');
    void this.requestMicrophoneSilently();

    return new Promise((resolve, reject) => {
      const peer = new Peer(peerId, {
        debug: 0,
      });
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        reject(new Error('Не удалось подключиться к серверу PeerJS. Проверьте интернет.'));
      }, 12000);

      peer.on('open', (id) => {
        window.clearTimeout(timeout);
        this.localPlayerId = id;
        this.callbacks?.onConnectionStatus?.('connected', `Комната ${this.roomCode} открыта`);
        resolve({ roomCode: this.roomCode, playerId: id });
      });

      peer.on('connection', (conn) => {
        this.setupDataConnection(conn, true);
      });

      peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        this.callbacks?.onConnectionStatus?.(
          'error',
          err?.message || 'Ошибка соединения комнаты'
        );
        reject(err);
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

    this.role = 'client';
    this.roomCode = cleanCode;
    this.localPlayerName = playerName.trim() || 'Игрок';
    const hostPeerId = `${PEER_PREFIX}${cleanCode}`;

    this.callbacks?.onConnectionStatus?.('connecting', `Подключаемся к комнате ${cleanCode}…`);
    void this.requestMicrophoneSilently();

    return new Promise((resolve, reject) => {
      const peer = new Peer({ debug: 0 });
      this.peer = peer;

      const timeout = window.setTimeout(() => {
        reject(new Error('Комната не найдена или хост не отвечает.'));
      }, 12000);

      peer.on('open', (myId) => {
        this.localPlayerId = myId;
        const conn = peer.connect(hostPeerId, { reliable: true });
        this.hostConn = conn;

        conn.on('open', () => {
          window.clearTimeout(timeout);
          this.setupDataConnection(conn, false);
          this.callbacks?.onConnectionStatus?.('connected', `Подключено к комнате ${cleanCode}`);

          // Send join request to host
          conn.send({
            type: 'JOIN_REQUEST',
            playerId: myId,
            playerName: this.localPlayerName,
          } satisfies PeerPacket);

          // Establish persistent audio stream with host if mic ready
          this.callPeerWithStream(hostPeerId);

          resolve({ roomCode: cleanCode, playerId: myId });
        });

        conn.on('error', (err) => {
          window.clearTimeout(timeout);
          reject(err);
        });
      });

      peer.on('call', (call) => {
        this.handleIncomingMediaCall(call);
      });

      peer.on('error', (err) => {
        window.clearTimeout(timeout);
        this.callbacks?.onConnectionStatus?.(
          'error',
          'Не удалось найти комнату с таким кодом.'
        );
        reject(err);
      });
    });
  }

  private setupDataConnection(conn: DataConnection, isIncomingOnHost: boolean): void {
    if (isIncomingOnHost) {
      this.clientConns.set(conn.peer, conn);
    }

    conn.on('data', (raw) => {
      if (!raw || typeof raw !== 'object' || !('type' in raw)) return;
      const packet = raw as PeerPacket;

      // Host rebroadcasts reactions & PTT status so everyone in a 2-4 player room sees them
      if (this.role === 'host' && (packet.type === 'REACTION' || packet.type === 'PTT_STATUS')) {
        this.broadcastFromHost(packet, conn.peer);
      }

      // If we just received LOBBY_SYNC as a client, ensure voice mesh calls to all other players
      if (packet.type === 'LOBBY_SYNC' && this.role === 'client') {
        this.syncVoiceMesh(packet.players);
      }

      this.callbacks?.onPacket(packet, conn.peer);
    });

    conn.on('close', () => {
      if (isIncomingOnHost) {
        this.clientConns.delete(conn.peer);
      }
      this.removeRemoteAudio(conn.peer);
      this.callbacks?.onPeerDisconnect?.(conn.peer);
    });
  }

  private syncVoiceMesh(players: PlayerInfo[]): void {
    if (!this.peer || !this.localStream) return;
    for (const p of players) {
      if (p.id !== this.localPlayerId && !this.mediaCalls.has(p.id)) {
        // Avoid double-calling by lexicographical peer ID tie-breaker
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
      // ignore voice call errors so gameplay remains unaffected
    }
  }

  private handleIncomingMediaCall(call: MediaConnection): void {
    try {
      // Answer with our muted localStream (or answer silently if no mic)
      if (this.localStream) {
        call.answer(this.localStream);
      } else {
        // Create silent dummy audio stream so we can still receive remote voice!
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
      void audioEl.play().catch(() => {
        // Autoplay may wait until user gesture; unlocked on first click
      });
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
