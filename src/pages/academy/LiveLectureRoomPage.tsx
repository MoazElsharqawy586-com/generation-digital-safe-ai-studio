import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  FileText,
  Hand,
  HelpCircle,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Send,
  Shield,
  Users,
  Video,
  Volume2,
  X
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { apiFetch, getStoredAuthToken } from '../../lib/authFetch';

interface PeerInfo {
  peerId: string;
  userId: number;
  name: string;
  identifier: string;
  role: 'admin' | 'instructor' | 'trainee';
  avatar: string;
  micOn: boolean;
  camOn: boolean;
  screenSharing: boolean;
  handRaised: boolean;
  mutedByHost: boolean;
}

interface RoomMessage {
  id: number;
  lecture_id: number;
  user_id: number;
  sender_name: string;
  sender_role: string;
  sender_avatar?: string;
  message_type: 'chat' | 'question';
  body: string;
  is_answered: number;
  answer_text?: string;
  answered_by?: string;
  created_at: string;
}

interface FloatingReaction {
  id: string;
  senderName: string;
  emoji: string;
}

const REACTION_CHOICES = ['👏', '❤️', '👍', '💡', '🎉', '🔥'];

const RemoteVideoPlayer: React.FC<{
  stream: MediaStream | undefined;
  volume: number;
  muted?: boolean;
  className?: string;
}> = ({ stream, volume, muted = false, className = 'w-full h-full object-cover' }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== (stream || null)) {
      el.srcObject = stream || null;
    }
    el.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
  }, [stream, volume, muted]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
};

const RemoteAudioPlayer: React.FC<{
  stream: MediaStream | undefined;
  volume: number;
}> = ({ stream, volume }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== (stream || null)) {
      el.srcObject = stream || null;
    }
    el.volume = Math.max(0, Math.min(1, volume));
  }, [stream, volume]);

  return <audio ref={ref} autoPlay playsInline />;
};

function mapMediaPermissionError(err: any): string {
  const name = String(err?.name || '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'تم رفض إذن الكاميرا أو الميكروفون من المتصفح. يرجى السماح بالوصول من أيقونة القفل بجانب رابط الموقع ثم إعادة المحاولة، أو الدخول بوضع الاستماع والمشاهدة فقط.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'لم يتم العثور على كاميرا أو ميكروفون متصلين بهذا الجهاز. يمكنك الدخول بوضع الاستماع والمشاهدة فقط.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'الكاميرا أو الميكروفون مستخدمان حالياً بواسطة تطبيق آخر. أغلق التطبيق الآخر ثم أعد المحاولة.';
  }
  return err?.message || 'تعذر تشغيل الكاميرا أو الميكروفون. يمكنك الدخول بوضع الاستماع والمشاهدة فقط.';
}

export const LiveLectureRoomPage: React.FC<{ lectureId: number }> = ({ lectureId }) => {
  const { user, authLoading, navigate, settings } = useApp();

  // Room metadata & access
  const [loadingRoom, setLoadingRoom] = useState(true);
  const [accessError, setAccessError] = useState('');
  const [lecture, setLecture] = useState<any>(null);
  const [selfRole, setSelfRole] = useState<'admin' | 'instructor' | 'trainee'>('trainee');
  const [participantMeta, setParticipantMeta] = useState<any>(null);
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }
  ]);
  const [materials, setMaterials] = useState<any[]>([]);

  // Lobby vs In-room state
  const [joinedRoom, setJoinedRoom] = useState(false);
  const [roomEndedMsg, setRoomEndedMsg] = useState('');
  const [mediaWarning, setMediaWarning] = useState('');
  const [roomNotice, setRoomNotice] = useState('');
  const [confirmEndMeeting, setConfirmEndMeeting] = useState(false);

  // Local media streams & device flags
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(0.9);
  const [listenOnly, setListenOnly] = useState(false);

  // Signaling & Peer Mesh state
  const [wsConnected, setWsConnected] = useState(false);
  const [selfPeerId, setSelfPeerId] = useState('');
  const [attendanceLogId, setAttendanceLogId] = useState<number>(0);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<{ peerId: string; name: string } | null>(null);
  const [permissions, setPermissions] = useState({
    allow_trainee_mic: true,
    allow_trainee_camera: true,
    allow_trainee_screenshare: false,
    allow_chat: true,
    allow_qa: true
  });

  // UI Drawer & Chat inputs
  const [drawerTab, setDrawerTab] = useState<'chat' | 'qa' | 'peers' | 'materials'>('chat');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [qaInput, setQaInput] = useState('');
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [elapsedSec, setElapsedSec] = useState(0);

  // Refs for stable access inside WebSocket & WebRTC handlers
  const wsRef = useRef<WebSocket | null>(null);
  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const localMediaStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStageVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfPeerIdRef = useRef<string>('');
  const iceServersRef = useRef<RTCIceServer[]>(iceServers);
  const micStateRef = useRef<boolean>(false);
  const camStateRef = useRef<boolean>(false);
  const screenStateRef = useRef<boolean>(false);

  const isHost = selfRole === 'admin' || selfRole === 'instructor';
  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';

  useEffect(() => {
    iceServersRef.current = iceServers;
  }, [iceServers]);

  // 1. Load lecture details & authorization check
  const loadRoomDetails = useCallback(async () => {
    if (!user) {
      setLoadingRoom(false);
      return;
    }
    setLoadingRoom(true);
    setAccessError('');
    try {
      const res = await apiFetch(`/api/academy/lectures/${lectureId}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'غير مصرح لك بدخول هذه القاعة المباشرة');
      }
      setLecture(data.lecture);
      setSelfRole(data.role);
      setParticipantMeta(data.participant);
      if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
        setIceServers(data.iceServers);
      }
      setMaterials(data.materials || []);
      setMessages(data.messages || []);
      setPermissions({
        allow_trainee_mic: Boolean(data.lecture.allow_trainee_mic),
        allow_trainee_camera: Boolean(data.lecture.allow_trainee_camera),
        allow_trainee_screenshare: Boolean(data.lecture.allow_trainee_screenshare),
        allow_chat: Boolean(data.lecture.allow_chat),
        allow_qa: Boolean(data.lecture.allow_qa)
      });
    } catch (e: any) {
      setAccessError(e.message || 'تعذر فتح القاعة');
    } finally {
      setLoadingRoom(false);
    }
  }, [lectureId, user]);

  useEffect(() => {
    if (!authLoading) loadRoomDetails();
  }, [authLoading, loadRoomDetails]);

  // Bind local camera/screen preview video safely
  useEffect(() => {
    const streamToPreview = screenSharing ? localScreenStreamRef.current : localMediaStreamRef.current;
    if (previewVideoRef.current && previewVideoRef.current.srcObject !== (streamToPreview || null)) {
      previewVideoRef.current.srcObject = streamToPreview || null;
    }
    if (localStageVideoRef.current && localStageVideoRef.current.srcObject !== (streamToPreview || null)) {
      localStageVideoRef.current.srcObject = streamToPreview || null;
    }
  }, [camOn, micOn, screenSharing, joinedRoom]);

  // Elapsed timer when inside room
  useEffect(() => {
    if (!joinedRoom) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [joinedRoom]);

  const sendWs = useCallback((payload: unknown) => {
    const sock = wsRef.current;
    if (sock && sock.readyState === WebSocket.OPEN) {
      sock.send(JSON.stringify(payload));
    }
  }, []);

  const syncMediaState = useCallback(
    (nextMic: boolean, nextCam: boolean, nextScreen: boolean) => {
      micStateRef.current = nextMic;
      camStateRef.current = nextCam;
      screenStateRef.current = nextScreen;
      setMicOn(nextMic);
      setCamOn(nextCam);
      setScreenSharing(nextScreen);
      sendWs({ type: 'media:state', micOn: nextMic, camOn: nextCam, screenSharing: nextScreen });
    },
    [sendWs]
  );

  // Request or toggle local mic/camera with clean permission error handling
  const acquireLocalDevices = async (wantAudio: boolean, wantVideo: boolean): Promise<MediaStream | null> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMediaWarning('متصفحك لا يدعم الوصول المباشر للكاميرا والميكروفون. يمكنك البقاء في وضع الاستماع والمشاهدة فقط.');
      return null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: wantAudio ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true } : false,
        video: wantVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false
      });
      setMediaWarning('');
      setListenOnly(false);
      return stream;
    } catch (err) {
      setMediaWarning(mapMediaPermissionError(err));
      return null;
    }
  };

  // Replace or attach tracks on all active PeerConnections
  const syncTracksToPeers = useCallback(async () => {
    const audioTrack = localMediaStreamRef.current?.getAudioTracks()?.[0] || null;
    const videoTrack = screenStateRef.current
      ? localScreenStreamRef.current?.getVideoTracks()?.[0] || null
      : camStateRef.current
        ? localMediaStreamRef.current?.getVideoTracks()?.[0] || null
        : null;

    for (const [remotePid, pc] of peerConnsRef.current.entries()) {
      const senders = pc.getSenders();
      const audioSender = senders.find((s) => s.track?.kind === 'audio');
      const videoSender = senders.find((s) => s.track?.kind === 'video');

      let needsRenegotiate = false;
      if (audioTrack) {
        if (audioSender) {
          await audioSender.replaceTrack(audioTrack).catch(() => {});
        } else {
          pc.addTrack(audioTrack, localMediaStreamRef.current!);
          needsRenegotiate = true;
        }
      } else if (audioSender) {
        audioSender.track && (audioSender.track.enabled = false);
      }

      if (videoTrack) {
        const srcStream = screenStateRef.current ? localScreenStreamRef.current! : localMediaStreamRef.current!;
        if (videoSender) {
          await videoSender.replaceTrack(videoTrack).catch(() => {});
        } else {
          pc.addTrack(videoTrack, srcStream);
          needsRenegotiate = true;
        }
      } else if (videoSender) {
        await videoSender.replaceTrack(null).catch(() => {});
      }

      if (needsRenegotiate && selfPeerIdRef.current < remotePid) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({ type: 'rtc:offer', targetPeerId: remotePid, sdp: pc.localDescription });
        } catch {
          // ignore
        }
      }
    }
  }, [sendWs]);

  const createPeerConnection = useCallback(
    (remotePeerId: string): RTCPeerConnection => {
      const existing = peerConnsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      peerConnsRef.current.set(remotePeerId, pc);

      // Attach any currently active local audio/video tracks immediately
      const audioTrack = localMediaStreamRef.current?.getAudioTracks()?.[0];
      if (audioTrack && localMediaStreamRef.current) {
        pc.addTrack(audioTrack, localMediaStreamRef.current);
      }
      const activeVideoTrack = screenStateRef.current
        ? localScreenStreamRef.current?.getVideoTracks()?.[0]
        : camStateRef.current
          ? localMediaStreamRef.current?.getVideoTracks()?.[0]
          : undefined;
      if (activeVideoTrack) {
        const srcStream = screenStateRef.current ? localScreenStreamRef.current! : localMediaStreamRef.current!;
        pc.addTrack(activeVideoTrack, srcStream);
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({ type: 'rtc:ice-candidate', targetPeerId: remotePeerId, candidate: ev.candidate });
        }
      };

      pc.ontrack = (ev) => {
        const [stream] = ev.streams;
        if (stream) {
          setRemoteStreams((prev) => ({ ...prev, [remotePeerId]: stream }));
        } else {
          setRemoteStreams((prev) => {
            const nextStream = prev[remotePeerId] ? new MediaStream(prev[remotePeerId].getTracks()) : new MediaStream();
            nextStream.addTrack(ev.track);
            return { ...prev, [remotePeerId]: nextStream };
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peerConnsRef.current.delete(remotePeerId);
        }
      };

      return pc;
    },
    [sendWs]
  );

  // AudioContext local active speaker monitor
  useEffect(() => {
    if (!joinedRoom || !micOn || !localMediaStreamRef.current) return;
    const audioTracks = localMediaStreamRef.current.getAudioTracks();
    if (audioTracks.length === 0) return;

    let ctx: AudioContext | null = null;
    let timer: any = null;
    let lastSpeaking = false;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(localMediaStreamRef.current);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const buffer = new Uint8Array(analyser.frequencyBinCount);

      timer = setInterval(() => {
        analyser.getByteFrequencyData(buffer);
        const avg = buffer.reduce((a, b) => a + b, 0) / buffer.length;
        const speaking = avg > 20 && micStateRef.current;
        if (speaking !== lastSpeaking) {
          lastSpeaking = speaking;
          sendWs({ type: 'speaker:active', speaking });
        }
      }, 650);
    } catch {
      // Ignore if AudioContext blocked
    }

    return () => {
      if (timer) clearInterval(timer);
      if (lastSpeaking) sendWs({ type: 'speaker:active', speaking: false });
      ctx?.close().catch(() => {});
    };
  }, [joinedRoom, micOn, sendWs]);

  const cleanupMediaAndConnections = useCallback(async () => {
    for (const pc of peerConnsRef.current.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    peerConnsRef.current.clear();
    setRemoteStreams({});

    localMediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    localMediaStreamRef.current = null;
    localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localScreenStreamRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close(1000, 'Left room');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setWsConnected(false);

    if (attendanceLogId) {
      await apiFetch(`/api/academy/lectures/${lectureId}/leave-attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: attendanceLogId })
      }).catch(() => {});
    }
  }, [attendanceLogId, lectureId]);

  useEffect(() => {
    const handleUnload = () => {
      if (attendanceLogId && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify({ logId: attendanceLogId })], { type: 'application/json' });
        navigator.sendBeacon(`/api/academy/lectures/${lectureId}/leave-attendance`, blob);
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [attendanceLogId, lectureId]);

  useEffect(() => {
    return () => {
      for (const pc of peerConnsRef.current.values()) {
        try {
          pc.close();
        } catch {}
      }
      localMediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      wsRef.current?.close();
    };
  }, []);

  // Connect WebSocket signaling room when user clicks Enter Room
  const enterLiveRoom = async (asListenOnly = false) => {
    setRoomEndedMsg('');
    if (!asListenOnly && !localMediaStreamRef.current && (micOn || camOn)) {
      const s = await acquireLocalDevices(micOn, camOn);
      if (s) localMediaStreamRef.current = s;
    }
    if (asListenOnly) {
      setListenOnly(true);
      setMicOn(false);
      setCamOn(false);
      micStateRef.current = false;
      camStateRef.current = false;
    }

    setJoinedRoom(true);
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getStoredAuthToken() || '';
    const wsUrl = `${proto}//${window.location.host}/ws/academy-room?lectureId=${lectureId}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
    };

    ws.onmessage = async (event) => {
      let msg: any = null;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg?.type) return;

      if (msg.type === 'room:init') {
        selfPeerIdRef.current = msg.selfPeerId;
        setSelfPeerId(msg.selfPeerId);
        if (msg.attendanceLogId) setAttendanceLogId(msg.attendanceLogId);
        setPeers(msg.peers || []);
        if (Array.isArray(msg.messages)) setMessages(msg.messages);
        if (msg.permissions) setPermissions(msg.permissions);

        // Broadcast initial media flags
        sendWs({
          type: 'media:state',
          micOn: micStateRef.current,
          camOn: camStateRef.current,
          screenSharing: screenStateRef.current
        });

        // Initiate WebRTC offers deterministically for peers where selfPeerId < peer.peerId
        for (const peer of msg.peers || []) {
          if (peer.peerId === msg.selfPeerId) continue;
          const pc = createPeerConnection(peer.peerId);
          if (msg.selfPeerId < peer.peerId) {
            try {
              const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
              await pc.setLocalDescription(offer);
              sendWs({ type: 'rtc:offer', targetPeerId: peer.peerId, sdp: pc.localDescription });
            } catch {
              // ignore
            }
          }
        }
        return;
      }

      if (msg.type === 'peer:joined') {
        const peer: PeerInfo = msg.peer;
        setPeers((prev) => [...prev.filter((p) => p.peerId !== peer.peerId), peer]);
        const pc = createPeerConnection(peer.peerId);
        if (selfPeerIdRef.current && selfPeerIdRef.current < peer.peerId) {
          try {
            const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
            await pc.setLocalDescription(offer);
            sendWs({ type: 'rtc:offer', targetPeerId: peer.peerId, sdp: pc.localDescription });
          } catch {
            // ignore
          }
        }
        return;
      }

      if (msg.type === 'peer:updated') {
        const peer: PeerInfo = msg.peer;
        setPeers((prev) => prev.map((p) => (p.peerId === peer.peerId ? peer : p)));
        if (peer.peerId === selfPeerIdRef.current) {
          setHandRaised(peer.handRaised);
        }
        return;
      }

      if (msg.type === 'peer:left') {
        const pid = String(msg.peerId || '');
        setPeers((prev) => prev.filter((p) => p.peerId !== pid));
        const pc = peerConnsRef.current.get(pid);
        if (pc) {
          pc.close();
          peerConnsRef.current.delete(pid);
        }
        setRemoteStreams((prev) => {
          const copy = { ...prev };
          delete copy[pid];
          return copy;
        });
        return;
      }

      if (msg.type === 'rtc:offer') {
        const fromId = String(msg.fromPeerId || '');
        const pc = createPeerConnection(fromId);
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs({ type: 'rtc:answer', targetPeerId: fromId, sdp: pc.localDescription });
        } catch {
          // ignore race
        }
        return;
      }

      if (msg.type === 'rtc:answer') {
        const fromId = String(msg.fromPeerId || '');
        const pc = peerConnsRef.current.get(fromId);
        if (pc && msg.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
        }
        return;
      }

      if (msg.type === 'rtc:ice-candidate') {
        const fromId = String(msg.fromPeerId || '');
        const pc = peerConnsRef.current.get(fromId);
        if (pc && msg.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
        }
        return;
      }

      if (msg.type === 'chat:message') {
        setMessages((prev) => [...prev, msg.message]);
        return;
      }

      if (msg.type === 'qa:updated') {
        setMessages((prev) => prev.map((m) => (m.id === msg.message.id ? msg.message : m)));
        return;
      }

      if (msg.type === 'reaction:burst') {
        const item: FloatingReaction = { id: msg.id, senderName: msg.senderName, emoji: msg.emoji };
        setReactions((prev) => [...prev.slice(-12), item]);
        setTimeout(() => {
          setReactions((prev) => prev.filter((r) => r.id !== item.id));
        }, 3200);
        return;
      }

      if (msg.type === 'speaker:updated') {
        if (msg.speaking) {
          setActiveSpeaker({ peerId: msg.peerId, name: msg.name });
        } else {
          setActiveSpeaker((cur) => (cur?.peerId === msg.peerId ? null : cur));
        }
        return;
      }

      if (msg.type === 'room:policy') {
        if (msg.permissions) setPermissions(msg.permissions);
        return;
      }

      if (msg.type === 'host:force-mute') {
        localMediaStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
        syncMediaState(false, camStateRef.current, screenStateRef.current);
        setRoomNotice(`قام ${msg.byName || 'المحاضر'} بكتم الميكروفون الخاص بك.`);
        return;
      }

      if (msg.type === 'host:force-stop-screen') {
        localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
        syncMediaState(micStateRef.current, camStateRef.current, false);
        await syncTracksToPeers();
        setRoomNotice('أوقف المحاضر مشاركة الشاشة للمشاركين.');
        return;
      }

      if (msg.type === 'room:notice') {
        setRoomNotice(msg.error || msg.info || '');
        return;
      }

      if (msg.type === 'room:ended') {
        setRoomEndedMsg(msg.message || 'تم إنهاء المحاضرة المباشرة وحفظ سجل الحضور.');
        await cleanupMediaAndConnections();
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };
  };

  // Toggle Microphone
  const toggleMic = async () => {
    if (!isHost && !permissions.allow_trainee_mic) {
      setRoomNotice('الميكروفون مغلق للمتدربين حالياً بقرار المحاضر.');
      return;
    }
    const nextMic = !micOn;
    if (nextMic) {
      if (!localMediaStreamRef.current || localMediaStreamRef.current.getAudioTracks().length === 0) {
        const s = await acquireLocalDevices(true, camOn);
        if (!s) return;
        if (localMediaStreamRef.current) {
          s.getAudioTracks().forEach((t) => localMediaStreamRef.current!.addTrack(t));
        } else {
          localMediaStreamRef.current = s;
        }
      }
      localMediaStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = true));
    } else {
      localMediaStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
    }
    syncMediaState(nextMic, camOn, screenSharing);
    if (joinedRoom) await syncTracksToPeers();
  };

  // Toggle Camera
  const toggleCam = async () => {
    if (!isHost && !permissions.allow_trainee_camera) {
      setRoomNotice('الكاميرا مغلقة للمتدربين حالياً بقرار المحاضر.');
      return;
    }
    const nextCam = !camOn;
    if (nextCam) {
      if (!localMediaStreamRef.current || localMediaStreamRef.current.getVideoTracks().length === 0) {
        const s = await acquireLocalDevices(micOn, true);
        if (!s) return;
        if (localMediaStreamRef.current) {
          s.getVideoTracks().forEach((t) => localMediaStreamRef.current!.addTrack(t));
        } else {
          localMediaStreamRef.current = s;
        }
      }
      localMediaStreamRef.current.getVideoTracks().forEach((t) => (t.enabled = true));
    } else {
      localMediaStreamRef.current?.getVideoTracks().forEach((t) => (t.enabled = false));
    }
    syncMediaState(micOn, nextCam, screenSharing);
    if (joinedRoom) await syncTracksToPeers();
  };

  // Toggle Screen Share (governed by permissions)
  const toggleScreenShare = async () => {
    if (!isHost && !permissions.allow_trainee_screenshare) {
      setRoomNotice('مشاركة الشاشة غير مفعّلة للمتدربين حالياً وفق صلاحيات الإدارة.');
      return;
    }
    if (screenSharing) {
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
      syncMediaState(micOn, camOn, false);
      await syncTracksToPeers();
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setRoomNotice('متصفح هذا الجهاز لا يدعم مشاركة الشاشة.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      localScreenStreamRef.current = displayStream;
      const track = displayStream.getVideoTracks()[0];
      if (track) {
        track.onended = async () => {
          localScreenStreamRef.current = null;
          syncMediaState(micStateRef.current, camStateRef.current, false);
          await syncTracksToPeers();
        };
      }
      syncMediaState(micOn, camOn, true);
      await syncTracksToPeers();
    } catch (err) {
      setRoomNotice(mapMediaPermissionError(err));
    }
  };

  const handleLeaveRoom = async () => {
    await cleanupMediaAndConnections();
    navigate('/student-portal/academy');
  };

  const handleHostEndMeeting = async () => {
    sendWs({ type: 'host:end-meeting' });
    await apiFetch(`/api/academy/lectures/${lectureId}/end`, { method: 'POST' }).catch(() => {});
    setConfirmEndMeeting(false);
    await cleanupMediaAndConnections();
    setRoomEndedMsg('تم إنهاء المحاضرة المباشرة وإغلاق القاعة وحفظ سجل الحضور بنجاح.');
  };

  // Gate 1: Auth loading / unauthenticated
  if (authLoading || loadingRoom) {
    return (
      <div className="min-h-screen bg-[#022C22] text-white flex items-center justify-center p-6 text-sm" dir="rtl">
        جارٍ تجهيز القاعة التدريبية المباشرة والتحقق من الصلاحية...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#022C22] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-11 h-11 text-[#064E3B] mx-auto" />
          <h1 className="text-xl font-bold font-display">تسجيل الدخول مطلوب لدخول القاعة</h1>
          <p className="text-sm text-slate-600">
            حفاظاً على أمان القاعة ودقة رصد الحضور باسم المتدرب الحقيقي، يلزم تسجيل الدخول بحسابك المسجل في الدورة.
          </p>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="w-full py-2.5 rounded-xl bg-[#064E3B] text-white text-sm font-bold"
          >
            تسجيل الدخول للمبادرة
          </button>
        </div>
      </div>
    );
  }

  if (accessError || !lecture) {
    return (
      <div className="min-h-screen bg-[#022C22] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <AlertTriangle className="w-11 h-11 text-amber-600 mx-auto" />
          <h1 className="text-xl font-bold font-display">تعذر دخول القاعة المباشرة</h1>
          <p className="text-sm text-slate-600">{accessError || 'هذه القاعة غير متاحة لحسابك'}</p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => navigate('/student-portal/academy')}
              className="px-5 py-2.5 rounded-xl bg-[#064E3B] text-white text-xs font-bold"
            >
              العودة للأكاديمية
            </button>
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
            >
              استعراض الدورات
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (roomEndedMsg) {
    return (
      <div className="min-h-screen bg-[#022C22] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-emerald-700 mx-auto" />
          <h1 className="text-xl font-bold font-display">انتهت المحاضرة المباشرة</h1>
          <p className="text-sm text-slate-600">{roomEndedMsg}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/student-portal/academy')}
              className="px-5 py-2.5 rounded-xl bg-[#064E3B] text-white text-xs font-bold"
            >
              سجل الحضور والأكاديمية
            </button>
            {isHost && (
              <button
                type="button"
                onClick={() => navigate('/instructor')}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 text-xs font-semibold"
              >
                لوحة المحاضر
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Gate 2: Pre-join Lobby (Hardware permissions & confirmation)
  if (!joinedRoom) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#022C22] via-[#064E3B] to-[#0a192f] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-4xl w-full bg-white text-slate-900 rounded-3xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-7 bg-[#022C22] p-6 flex flex-col justify-between text-white">
            <div className="flex items-center gap-3">
              <img src={logoUrl} alt="مبادرة جيل رقمي آمن" className="w-10 h-10 rounded-xl bg-white p-0.5 object-contain" />
              <div>
                <p className="text-xs font-semibold text-amber-300">الأكاديمية التدريبية · مبادرة جيل رقمي آمن</p>
                <p className="text-sm font-bold">{lecture.course_title}</p>
              </div>
            </div>

            <div className="my-5 aspect-video rounded-2xl bg-slate-950/80 border border-white/10 overflow-hidden relative flex items-center justify-center">
              {camOn && localMediaStreamRef.current ? (
                <video ref={previewVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div className="text-center space-y-2 p-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-[#064E3B] border-2 border-amber-400 flex items-center justify-center text-xl font-bold text-amber-200">
                    {String(participantMeta?.name || user.name).slice(0, 1)}
                  </div>
                  <p className="text-sm font-semibold">{participantMeta?.name || user.name}</p>
                  <p className="text-xs text-emerald-200">الكاميرا متوقفة حالياً — يمكنك تفعيلها بالأسفل</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleMic}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  micOn ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {micOn ? 'الميكروفون يعمل' : 'تشغيل الميكروفون'}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  camOn ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                {camOn ? 'الكاميرا تعمل' : 'تشغيل الكاميرا'}
              </button>
            </div>
          </div>

          <div className="md:col-span-5 p-6 sm:p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#064E3B]">
                <Video className="w-4 h-4" />
                استعداد دخول القاعة التفاعلية
              </div>
              <h1 className="text-xl font-bold text-slate-950 font-display">{lecture.title_ar}</h1>
              {lecture.description_ar && <p className="text-xs text-slate-600 leading-relaxed">{lecture.description_ar}</p>}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                {lecture.instructor_avatar ? (
                  <img src={lecture.instructor_avatar} alt={lecture.instructor_name} className="w-10 h-10 rounded-full object-cover" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#064E3B] text-amber-300 flex items-center justify-center font-bold">
                    {String(lecture.instructor_name || 'م').slice(0, 1)}
                  </div>
                )}
                <div className="text-xs min-w-0">
                  <p className="font-bold text-slate-900 truncate">{lecture.instructor_name || 'محاضر المبادرة'}</p>
                  <p className="text-slate-500">
                    دخولك بصفتك: <strong className="text-[#064E3B]">{isHost ? 'محاضر / إدارة' : 'متدرب مسجل'}</strong>
                  </p>
                </div>
              </div>

              {mediaWarning && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs leading-relaxed">
                  {mediaWarning}
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => enterLiveRoom(false)}
                className="w-full py-3 rounded-xl bg-[#064E3B] hover:bg-[#022C22] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
              >
                <Video className="w-4 h-4 text-amber-300" />
                دخول القاعة المباشرة الآن
              </button>
              <button
                type="button"
                onClick={() => enterLiveRoom(true)}
                className="w-full py-2.5 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold"
              >
                الدخول بوضع المشاهدة والاستماع فقط
              </button>
              <button
                type="button"
                onClick={() => navigate('/student-portal/academy')}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-800"
              >
                إلغاء والعودة للأكاديمية
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Determine Main Stage spotlight peer (prefer screenshare, else host with cam, else host card)
  const remotePeers = peers.filter((p) => p.peerId !== selfPeerId);
  const screenPeer = peers.find((p) => p.screenSharing);
  const hostPeer = peers.find((p) => p.role === 'instructor' || p.role === 'admin');
  const stagePeer = screenPeer || hostPeer || peers[0] || null;
  const stageIsSelf = stagePeer?.peerId === selfPeerId;
  const stageRemoteStream = stagePeer && !stageIsSelf ? remoteStreams[stagePeer.peerId] : undefined;

  const chatMessages = messages.filter((m) => m.message_type === 'chat');
  const qaMessages = messages.filter((m) => m.message_type === 'question');

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  return (
    <div className="h-screen bg-[#022C22] text-white flex flex-col overflow-hidden" dir="rtl">
      {/* Hidden audio receivers for every connected remote peer */}
      <div className="hidden" aria-hidden="true">
        {remotePeers.map((p) => (
          <RemoteAudioPlayer key={`aud_${p.peerId}`} stream={remoteStreams[p.peerId]} volume={remoteVolume} />
        ))}
      </div>

      {/* Top Bar */}
      <header className="h-16 bg-[#022C22] border-b border-emerald-900/70 px-3 sm:px-5 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <img src={logoUrl} alt="جيل رقمي آمن" className="w-9 h-9 rounded-lg bg-white p-0.5 object-contain shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <h1 className="text-sm sm:text-base font-bold truncate font-display">{lecture.title_ar}</h1>
            </div>
            <p className="text-[11px] text-emerald-200/80 truncate">
              {lecture.course_title} · المحاضر: {lecture.instructor_name || 'فريق التدريب'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {activeSpeaker && (
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-900/80 border border-amber-400/40 text-xs">
              <Mic className="w-3.5 h-3.5 text-amber-300 animate-pulse" />
              <span className="text-emerald-200">المتحدث الحالي:</span>
              <span className="font-bold text-white">{activeSpeaker.name}</span>
            </div>
          )}

          {/* Master Volume */}
          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
            <Volume2 className="w-3.5 h-3.5 text-amber-300" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={remoteVolume}
              onChange={(e) => setRemoteVolume(Number(e.target.value))}
              aria-label="مستوى الصوت"
              className="w-16 accent-amber-400 cursor-pointer"
            />
          </div>

          <span className="hidden sm:inline-block font-mono-num text-xs text-amber-200 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
            {formatTimer(elapsedSec)}
          </span>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 lg:hidden"
          >
            <Users className="w-3.5 h-3.5 text-amber-300" />
            <span className="font-mono-num">{peers.length}</span>
          </button>

          <button
            type="button"
            onClick={handleLeaveRoom}
            className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">مغادرة</span>
          </button>
        </div>
      </header>

      {/* Alerts */}
      {(roomNotice || mediaWarning) && (
        <div className="bg-amber-500/15 border-b border-amber-400/30 px-4 py-2 text-xs text-amber-100 flex items-center justify-between gap-2 shrink-0">
          <span>{roomNotice || mediaWarning}</span>
          <button type="button" onClick={() => { setRoomNotice(''); setMediaWarning(''); }}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {confirmEndMeeting && (
        <div className="bg-rose-950 border-b border-rose-700 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <span className="font-semibold text-rose-100">هل تؤكد إنهاء المحاضرة المباشرة لجميع المشاركين وحفظ سجل الحضور النهائي؟</span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={handleHostEndMeeting} className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white font-bold">
              نعم، إنهاء المحاضرة للجميع
            </button>
            <button type="button" onClick={() => setConfirmEndMeeting(false)} className="px-3 py-1.5 rounded-lg bg-white/10 text-white">
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area: Stage + Side Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Stage & Tiles */}
        <div className="flex-1 min-w-0 flex flex-col p-3 sm:p-4 gap-3 overflow-y-auto">
          {/* Spotlight Stage */}
          <div className="relative flex-1 min-h-[260px] rounded-2xl bg-[#041f18] border border-emerald-800/70 overflow-hidden flex items-center justify-center">
            {stageIsSelf && (camOn || screenSharing) ? (
              <video ref={localStageVideoRef} autoPlay playsInline muted className="w-full h-full object-contain bg-slate-950" />
            ) : !stageIsSelf && stageRemoteStream && (stagePeer?.camOn || stagePeer?.screenSharing) ? (
              <RemoteVideoPlayer stream={stageRemoteStream} volume={remoteVolume} muted className="w-full h-full object-contain bg-slate-950" />
            ) : (
              <div className="text-center space-y-3 p-6">
                {stagePeer?.avatar || lecture.instructor_avatar ? (
                  <img
                    src={stagePeer?.avatar || lecture.instructor_avatar}
                    alt={stagePeer?.name || lecture.instructor_name}
                    className="w-24 h-24 rounded-full object-cover mx-auto border-4 border-amber-400/70 shadow-lg"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-[#064E3B] border-4 border-amber-400/70 mx-auto flex items-center justify-center text-3xl font-bold text-amber-200">
                    {String(stagePeer?.name || lecture.instructor_name || 'م').slice(0, 1)}
                  </div>
                )}
                <div>
                  <p className="text-lg font-bold font-display text-white">{stagePeer?.name || lecture.instructor_name}</p>
                  <p className="text-xs text-emerald-200 mt-0.5">
                    {stagePeer?.role === 'trainee' ? 'متدرب' : 'محاضر القاعة'} · {listenOnly ? 'وضع الاستماع والمشاهدة' : 'البث المباشر نشط'}
                  </p>
                </div>
              </div>
            )}

            {/* Stage Top-Right Badge */}
            {stagePeer && (
              <div className="absolute top-3 start-3 px-3 py-1.5 rounded-xl bg-slate-950/75 backdrop-blur-sm border border-white/10 text-xs flex items-center gap-2">
                {stagePeer.screenSharing && <Monitor className="w-3.5 h-3.5 text-amber-300" />}
                <span className="font-semibold">{stagePeer.name}</span>
              </div>
            )}

            {/* Floating Emoji Reactions */}
            <div className="absolute bottom-4 end-4 flex flex-col-reverse gap-1.5 pointer-events-none">
              {reactions.map((r) => (
                <div
                  key={r.id}
                  className="px-3 py-1 rounded-full bg-slate-950/80 border border-amber-400/40 text-xs flex items-center gap-1.5 animate-bounce"
                >
                  <span className="text-base">{r.emoji}</span>
                  <span className="text-amber-100">{r.senderName}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Participant Video Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5 shrink-0">
            {peers.map((p) => {
              const isMe = p.peerId === selfPeerId;
              const peerStream = isMe ? localMediaStreamRef.current || undefined : remoteStreams[p.peerId];
              const isSpeakingNow = activeSpeaker?.peerId === p.peerId;
              return (
                <div
                  key={p.peerId}
                  className={`relative h-28 rounded-xl bg-[#06382b] overflow-hidden border transition-all ${
                    isSpeakingNow ? 'border-amber-400 ring-2 ring-amber-400/40' : 'border-emerald-800/70'
                  }`}
                >
                  {p.camOn && peerStream ? (
                    <RemoteVideoPlayer stream={peerStream} volume={0} muted className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      {p.avatar ? (
                        <img src={p.avatar} alt={p.name} className="w-11 h-11 rounded-full object-cover border border-amber-300/60" />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#022C22] text-amber-300 flex items-center justify-center font-bold text-sm">
                          {p.name.slice(0, 1)}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent px-2.5 py-1.5 flex items-center justify-between gap-1 text-[11px]">
                    <span className="truncate font-semibold">{p.name}{isMe ? ' (أنت)' : ''}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {p.handRaised && <Hand className="w-3.5 h-3.5 text-amber-300" />}
                      {p.micOn ? <Mic className="w-3 h-3 text-emerald-400" /> : <MicOff className="w-3 h-3 text-rose-400" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side Panel (Desktop persistent, Mobile slide-over) */}
        <aside
          className={`${
            mobileDrawerOpen ? 'fixed inset-0 z-40 flex' : 'hidden lg:flex'
          } lg:static lg:w-88 xl:w-96 bg-white text-slate-900 border-s border-emerald-900/40 flex-col shrink-0`}
        >
          <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1 shrink-0">
            <div className="flex gap-1 overflow-x-auto">
              {[
                { id: 'chat', label: 'المحادثة', icon: MessageSquare, count: chatMessages.length },
                { id: 'qa', label: 'الأسئلة', icon: HelpCircle, count: qaMessages.length },
                { id: 'peers', label: `المشاركون (${peers.length})`, icon: Users },
                { id: 'materials', label: 'المرفقات', icon: FileText, count: materials.length }
              ].map((t) => {
                const Icon = t.icon;
                const active = drawerTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id as any)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                      active ? 'bg-[#064E3B] text-white' : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setMobileDrawerOpen(false)} className="lg:hidden p-1.5 text-slate-500">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 min-h-0 flex flex-col">
            {drawerTab === 'chat' ? (
              <>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                  {chatMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">ابدأ المحادثة النصية مع المحاضر والمتدربين...</p>
                  ) : (
                    chatMessages.map((m) => (
                      <div key={m.id} className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#064E3B]">
                            {m.sender_name} {m.sender_role !== 'trainee' ? '· المحاضر' : ''}
                          </span>
                          <span className="text-[10px] text-slate-400 font-mono-num">{String(m.created_at || '').slice(11, 16)}</span>
                        </div>
                        <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{m.body}</p>
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!chatInput.trim()) return;
                    sendWs({ type: 'chat:send', messageType: 'chat', body: chatInput.trim() });
                    setChatInput('');
                  }}
                  className="p-3 border-t border-slate-200 flex gap-2"
                >
                  <input
                    type="text"
                    placeholder={permissions.allow_chat || isHost ? 'اكتب رسالة في المحادثة...' : 'المحادثة مغلقة من المحاضر'}
                    disabled={!permissions.allow_chat && !isHost}
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#064E3B]"
                  />
                  <button
                    type="submit"
                    disabled={!permissions.allow_chat && !isHost}
                    className="px-3 py-2 rounded-xl bg-[#064E3B] text-white disabled:opacity-40"
                  >
                    <Send className="w-4 h-4" />
                  </button>
                </form>
              </>
            ) : drawerTab === 'qa' ? (
              <>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  {qaMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">لا توجد أسئلة أو استفسارات مرسلة بعد.</p>
                  ) : (
                    qaMessages.map((q) => (
                      <div key={q.id} className="border border-slate-200 rounded-xl p-3 text-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-950">{q.sender_name}</span>
                          <span className={q.is_answered ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                            {q.is_answered ? 'تمت الإجابة' : 'بانتظار الرد'}
                          </span>
                        </div>
                        <p className="text-slate-800">{q.body}</p>
                        {q.is_answered && q.answer_text && (
                          <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 text-emerald-950">
                            <p className="font-bold text-[11px]">رد {q.answered_by || 'المحاضر'}:</p>
                            <p>{q.answer_text}</p>
                          </div>
                        )}
                        {isHost && !q.is_answered && (
                          <div className="flex gap-1.5 pt-1">
                            <input
                              type="text"
                              placeholder="اكتب الرد..."
                              value={answerDrafts[q.id] || ''}
                              onChange={(e) => setAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                              className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                sendWs({ type: 'qa:answer', messageId: q.id, answerText: answerDrafts[q.id] || 'تمت الإجابة أثناء الشرح' });
                                setAnswerDrafts((p) => ({ ...p, [q.id]: '' }));
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#064E3B] text-white font-semibold"
                            >
                              اعتماد
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!qaInput.trim()) return;
                    sendWs({ type: 'chat:send', messageType: 'question', body: qaInput.trim() });
                    setQaInput('');
                  }}
                  className="p-3 border-t border-slate-200 flex gap-2"
                >
                  <input
                    type="text"
                    placeholder="أرسل سؤالاً أو استفساراً للمحاضر..."
                    value={qaInput}
                    onChange={(e) => setQaInput(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:outline-none focus:border-[#064E3B]"
                  />
                  <button type="submit" className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs">
                    إرسال
                  </button>
                </form>
              </>
            ) : drawerTab === 'peers' ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                {isHost && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-bold text-slate-900">صلاحيات المحاضرة (تحكم فوري)</p>
                      <button
                        type="button"
                        onClick={() => sendWs({ type: 'host:mute-all' })}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                      >
                        كتم الجميع
                      </button>
                    </div>
                    {[
                      { key: 'allow_trainee_mic', label: 'السماح للمتدربين بفتح الميكروفون' },
                      { key: 'allow_trainee_camera', label: 'السماح للمتدربين بفتح الكاميرا' },
                      { key: 'allow_trainee_screenshare', label: 'السماح للمتدربين بمشاركة الشاشة' },
                      { key: 'allow_chat', label: 'تفعيل المحادثة النصية' }
                    ].map((perm) => (
                      <label key={perm.key} className="flex items-center justify-between text-xs text-slate-700 cursor-pointer">
                        <span>{perm.label}</span>
                        <input
                          type="checkbox"
                          checked={Boolean((permissions as any)[perm.key])}
                          onChange={(e) => sendWs({ type: 'host:toggle-policy', key: perm.key, value: e.target.checked })}
                        />
                      </label>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-slate-100">
                  {peers.map((p) => (
                    <div key={p.peerId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">
                          {p.name} {p.peerId === selfPeerId ? '(أنت)' : ''}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {p.role === 'trainee' ? `متدرب · ${p.identifier}` : 'محاضر / إدارة'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {p.handRaised && (
                          <button
                            type="button"
                            onClick={() => isHost && sendWs({ type: 'host:lower-hand', targetPeerId: p.peerId })}
                            title={isHost ? 'خفض اليد' : 'رافع اليد'}
                            className="p-1 rounded bg-amber-100 text-amber-800"
                          >
                            <Hand className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isHost && p.peerId !== selfPeerId && p.role === 'trainee' && (
                          <button
                            type="button"
                            onClick={() =>
                              sendWs({
                                type: p.mutedByHost ? 'host:unmute-peer' : 'host:mute-peer',
                                targetPeerId: p.peerId
                              })
                            }
                            className={`px-2 py-1 rounded text-[11px] font-semibold ${
                              p.mutedByHost ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {p.mutedByHost ? 'سماح بالصوت' : 'كتم'}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                {materials.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-8">لا توجد ملفات أو مرفقات مضافة لهذه المحاضرة.</p>
                ) : (
                  materials.map((m) => (
                    <div key={m.id} className="p-3 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 truncate">{m.title_ar}</span>
                      <a
                        href={m.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#064E3B] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        تحميل
                      </a>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Interactive Dock */}
      <footer className="bg-[#022C22] border-t border-emerald-900/80 px-3 py-3 flex flex-wrap items-center justify-center gap-2 sm:gap-3 shrink-0 relative">
        <button
          type="button"
          onClick={toggleMic}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            micOn ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-rose-300" />}
          <span className="hidden sm:inline">{micOn ? 'إيقاف الصوت' : 'تشغيل الصوت'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            camOn ? 'bg-emerald-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4 text-rose-300" />}
          <span className="hidden sm:inline">{camOn ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}</span>
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          disabled={!isHost && !permissions.allow_trainee_screenshare}
          title={!isHost && !permissions.allow_trainee_screenshare ? 'مشاركة الشاشة متاحة للمحاضر أو بتفعيل الإدارة' : 'مشاركة الشاشة'}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 ${
            screenSharing ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {screenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4 text-amber-300" />}
          <span className="hidden sm:inline">{screenSharing ? 'إيقاف الشاشة' : 'مشاركة الشاشة'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !handRaised;
            setHandRaised(next);
            sendWs({ type: 'hand:toggle', handRaised: next });
          }}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            handRaised ? 'bg-amber-400 text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span className="hidden sm:inline">{handRaised ? 'خفض اليد' : 'رفع اليد'}</span>
        </button>

        {/* Reactions Popover */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
          >
            👏 تفاعل
          </button>
          {showEmojiPicker && (
            <div className="absolute bottom-full mb-2 start-1/2 -translate-x-1/2 bg-white text-slate-900 border border-slate-200 rounded-2xl p-1.5 shadow-xl flex gap-1 z-30">
              {REACTION_CHOICES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    sendWs({ type: 'reaction:send', emoji: em });
                    setShowEmojiPicker(false);
                  }}
                  className="w-8 h-8 rounded-xl hover:bg-slate-100 text-lg flex items-center justify-center"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="lg:hidden px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5"
        >
          <MessageSquare className="w-4 h-4 text-amber-300" />
          المحادثة
        </button>

        <button
          type="button"
          onClick={handleLeaveRoom}
          className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <PhoneOff className="w-4 h-4" />
          مغادرة القاعة
        </button>

        {isHost && (
          <button
            type="button"
            onClick={() => setConfirmEndMeeting(true)}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
          >
            إنهاء الاجتماع للجميع
          </button>
        )}
      </footer>
    </div>
  );
};
