import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Hand,
  HelpCircle,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PanelLeftClose,
  PanelLeftOpen,
  PhoneOff,
  Radio,
  Send,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  UserX,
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
  camStreamId?: string;
  screenStreamId?: string;
  handRaised: boolean;
  mutedByHost: boolean;
  allowedToSpeakByHost?: boolean;
  joinedAt?: number;
}

interface RoomAnswer {
  id: number;
  lecture_id: number;
  message_id: number;
  user_id: number;
  sender_name: string;
  participant_identifier?: string;
  sender_role: string;
  sender_avatar?: string;
  body: string;
  is_correct: number;
  is_featured: number;
  host_reply?: string;
  host_reply_by?: string;
  host_reply_at?: string;
  sent_date?: string;
  sent_time?: string;
  created_at: string;
}

interface RoomMessage {
  id: number;
  lecture_id: number;
  user_id: number;
  sender_name: string;
  participant_identifier?: string;
  sender_role: string;
  sender_avatar?: string;
  message_type: 'chat' | 'comment' | 'question';
  body: string;
  is_answered: number;
  answer_text?: string;
  answered_by?: string;
  is_host_prompt?: number;
  discussion_open?: number;
  is_pinned?: number;
  answers?: RoomAnswer[];
  sent_date?: string;
  sent_time?: string;
  status?: string;
  created_at: string;
}

interface FloatingReaction {
  id: string;
  senderName: string;
  senderIdentifier?: string;
  emoji: string;
}

interface PeerRtcMeta {
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  iceQueue: RTCIceCandidateInit[];
  screenSender: RTCRtpSender | null;
}

const REACTION_CHOICES = ['👏', '👍', '❤️', '😂'];

const RemoteVideoPlayer: React.FC<{
  stream: MediaStream | undefined;
  muted?: boolean;
  className?: string;
}> = ({ stream, muted = true, className = 'w-full h-full object-cover' }) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== (stream || null)) {
      el.srcObject = stream || null;
    }
    el.muted = muted;
    el.volume = muted ? 0 : 1;
    if (stream) {
      el.play().catch(() => {});
    }
  }, [stream, muted]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
};

const RemoteAudioPlayer: React.FC<{
  stream: MediaStream | undefined;
  volume: number;
  onAutoplayBlocked: () => void;
}> = ({ stream, volume, onAutoplayBlocked }) => {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, volume));
  }, [volume]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== (stream || null)) {
      el.srcObject = stream || null;
    }
    el.volume = Math.max(0, Math.min(1, volume));
    if (!stream) return;

    const tryPlay = () => {
      el.play().catch((err) => {
        if (err?.name === 'NotAllowedError') {
          onAutoplayBlocked();
        }
      });
    };
    tryPlay();

    const onAddTrack = () => tryPlay();
    stream.addEventListener('addtrack', onAddTrack);
    return () => {
      stream.removeEventListener('addtrack', onAddTrack);
    };
  }, [stream, volume, onAutoplayBlocked]);

  return <audio ref={ref} data-remote-audio="1" autoPlay playsInline />;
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
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun2.l.google.com:19302',
        'stun:stun3.l.google.com:19302',
        'stun:stun4.l.google.com:19302'
      ]
    }
  ]);
  const [materials, setMaterials] = useState<any[]>([]);

  // Lobby vs In-room state
  const [joinedRoom, setJoinedRoom] = useState(false);
  const [roomEndedMsg, setRoomEndedMsg] = useState('');
  const [mediaWarning, setMediaWarning] = useState('');
  const [roomNotice, setRoomNotice] = useState('');
  const [audioAutoplayBlocked, setAudioAutoplayBlocked] = useState(false);
  const [screenShareIframeBlocked, setScreenShareIframeBlocked] = useState(false);
  const [confirmEndMeeting, setConfirmEndMeeting] = useState(false);
  const [reconnectingWs, setReconnectingWs] = useState(false);

  // Local media streams & device flags
  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(0.95);
  const [listenOnly, setListenOnly] = useState(false);

  // Signaling & Peer Mesh state
  const [wsConnected, setWsConnected] = useState(false);
  const [selfPeerId, setSelfPeerId] = useState('');
  const [attendanceLogId, setAttendanceLogId] = useState<number>(0);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<Record<string, Record<string, MediaStream>>>({});
  const [peerConnStates, setPeerConnStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<{ peerId: string; name: string } | null>(null);
  const [activePromptAlert, setActivePromptAlert] = useState<{ questionId: number; senderName: string; body: string } | null>(null);
  const [permissions, setPermissions] = useState({
    allow_trainee_mic: true,
    allow_trainee_camera: true,
    allow_trainee_screenshare: false,
    allow_chat: true,
    allow_qa: true
  });

  // Unified Drawer & Q&A state
  const [drawerTab, setDrawerTab] = useState<'comments' | 'peers' | 'materials'>('comments');
  const [desktopDrawerOpen, setDesktopDrawerOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [unreadBadgeCount, setUnreadBadgeCount] = useState(0);
  const [qaFilter, setQaFilter] = useState<'all' | 'prompts' | 'comments'>('all');
  const [commentInput, setCommentInput] = useState('');
  const [commentMode, setCommentMode] = useState<'comment' | 'question' | 'host_prompt'>('comment');
  const [commentSortOrder, setCommentSortOrder] = useState<'oldest' | 'newest'>('oldest');
  const [sendingComment, setSendingComment] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);
  const [kickConfirmPeerId, setKickConfirmPeerId] = useState<string | null>(null);
  const [answerDrafts, setAnswerDrafts] = useState<Record<number, string>>({});
  const [memberReplyDrafts, setMemberReplyDrafts] = useState<Record<number, string>>({});
  const [hostAnswerReplyDrafts, setHostAnswerReplyDrafts] = useState<Record<number, string>>({});
  const [elapsedSec, setElapsedSec] = useState(0);

  // Refs for stable access inside WebSocket & WebRTC handlers
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<any>(null);
  const reconnectAttemptsRef = useRef<number>(0);
  const joinedRoomRef = useRef<boolean>(false);
  const kickedOrEndedRef = useRef<boolean>(false);

  const peerConnsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const peerMetaRef = useRef<Map<string, PeerRtcMeta>>(new Map());
  const localMediaStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStageVideoRef = useRef<HTMLVideoElement | null>(null);
  const selfPeerIdRef = useRef<string>('');
  const iceServersRef = useRef<RTCIceServer[]>(iceServers);
  const micStateRef = useRef<boolean>(false);
  const camStateRef = useRef<boolean>(false);
  const screenStateRef = useRef<boolean>(false);
  const drawerVisibleRef = useRef<boolean>(true);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  const isHost = selfRole === 'admin' || selfRole === 'instructor';
  const selfPeer = useMemo(() => peers.find((p) => p.peerId === selfPeerId) || null, [peers, selfPeerId]);
  const canUseMicNow =
    isHost || ((permissions.allow_trainee_mic || Boolean(selfPeer?.allowedToSpeakByHost)) && !Boolean(selfPeer?.mutedByHost));

  const logoUrl = settings.logo_url || '/assets/aistudio/FB_IMG_1789831319399_ac126220.jpg';
  const canDisplayCapture =
    typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
  const isEmbeddedIframe = typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    iceServersRef.current = iceServers;
  }, [iceServers]);

  useEffect(() => {
    joinedRoomRef.current = joinedRoom;
  }, [joinedRoom]);

  useEffect(() => {
    const isDesktop = typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
    drawerVisibleRef.current = (isDesktop ? desktopDrawerOpen : mobileDrawerOpen) && drawerTab === 'comments';
    if (drawerVisibleRef.current) {
      setUnreadBadgeCount(0);
    }
  }, [desktopDrawerOpen, mobileDrawerOpen, drawerTab]);

  const unlockAudioPlayback = useCallback(() => {
    const audios = document.querySelectorAll('audio[data-remote-audio="1"]');
    let stillBlocked = false;
    audios.forEach((node) => {
      const a = node as HTMLAudioElement;
      if (a.srcObject && a.paused) {
        a.play().catch((err) => {
          if (err?.name === 'NotAllowedError') {
            stillBlocked = true;
          }
        });
      }
    });
    if (!stillBlocked) {
      setAudioAutoplayBlocked(false);
    }
  }, []);

  useEffect(() => {
    if (!joinedRoom) return;
    const handler = () => unlockAudioPlayback();
    window.addEventListener('pointerdown', handler, { passive: true });
    window.addEventListener('keydown', handler, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handler);
      window.removeEventListener('keydown', handler);
    };
  }, [joinedRoom, unlockAudioPlayback]);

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

  useEffect(() => {
    const streamToPreview = screenSharing ? localScreenStreamRef.current : localMediaStreamRef.current;
    if (previewVideoRef.current && previewVideoRef.current.srcObject !== (streamToPreview || null)) {
      previewVideoRef.current.srcObject = streamToPreview || null;
    }
    if (localStageVideoRef.current && localStageVideoRef.current.srcObject !== (streamToPreview || null)) {
      localStageVideoRef.current.srcObject = streamToPreview || null;
    }
  }, [camOn, micOn, screenSharing, joinedRoom]);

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
      sendWs({
        type: 'media:state',
        micOn: nextMic,
        camOn: nextCam,
        screenSharing: nextScreen,
        camStreamId: nextCam ? localMediaStreamRef.current?.id || '' : '',
        screenStreamId: nextScreen ? localScreenStreamRef.current?.id || '' : ''
      });
    },
    [sendWs]
  );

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

  const triggerNegotiationOffer = useCallback(
    async (remotePeerId: string, pc: RTCPeerConnection) => {
      const meta = peerMetaRef.current.get(remotePeerId);
      if (!meta || meta.makingOffer || pc.signalingState !== 'stable') return;
      try {
        meta.makingOffer = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (pc.localDescription) {
          sendWs({ type: 'rtc:offer', targetPeerId: remotePeerId, sdp: pc.localDescription });
        }
      } catch {
        // ignore transient signaling race; Perfect Negotiation handles collision
      } finally {
        meta.makingOffer = false;
      }
    },
    [sendWs]
  );

  const syncTracksToPeers = useCallback(async () => {
    const audioTrack = localMediaStreamRef.current?.getAudioTracks()?.[0] || null;
    const camTrack = camStateRef.current ? localMediaStreamRef.current?.getVideoTracks()?.[0] || null : null;
    const screenTrack = screenStateRef.current ? localScreenStreamRef.current?.getVideoTracks()?.[0] || null : null;

    for (const [remotePid, pc] of peerConnsRef.current.entries()) {
      const meta = peerMetaRef.current.get(remotePid);
      if (!meta) continue;
      let shouldOffer = false;

      const transceivers = pc.getTransceivers();

      // 1. Audio transceiver
      const audioTrans = transceivers.find(
        (t) => t.receiver.track?.kind === 'audio' || t.sender.track?.kind === 'audio'
      );
      if (audioTrack && localMediaStreamRef.current) {
        if (audioTrans) {
          const prevTrack = audioTrans.sender.track;
          if (prevTrack !== audioTrack) {
            await audioTrans.sender.replaceTrack(audioTrack).catch(() => {});
          }
          if (audioTrans.direction !== 'sendrecv') {
            audioTrans.direction = 'sendrecv';
            shouldOffer = true;
          }
        } else {
          pc.addTrack(audioTrack, localMediaStreamRef.current);
          shouldOffer = true;
        }
      } else if (audioTrans) {
        if (audioTrans.sender.track) {
          audioTrans.sender.track.enabled = false;
        }
      }

      // 2. Camera video transceiver (exclude screenSender)
      const camTrans = transceivers.find(
        (t) =>
          (t.receiver.track?.kind === 'video' || t.sender.track?.kind === 'video') &&
          t.sender !== meta.screenSender
      );
      if (camTrack && localMediaStreamRef.current) {
        if (camTrans) {
          if (camTrans.sender.track !== camTrack) {
            await camTrans.sender.replaceTrack(camTrack).catch(() => {});
          }
          if (camTrans.direction !== 'sendrecv') {
            camTrans.direction = 'sendrecv';
            shouldOffer = true;
          }
        } else {
          pc.addTrack(camTrack, localMediaStreamRef.current);
          shouldOffer = true;
        }
      } else if (camTrans) {
        if (camTrans.sender.track) {
          await camTrans.sender.replaceTrack(null).catch(() => {});
        }
        if (camTrans.direction === 'sendrecv') {
          camTrans.direction = 'recvonly';
          shouldOffer = true;
        }
      }

      // 3. Dedicated Screen Share transceiver
      if (screenTrack && localScreenStreamRef.current) {
        if (meta.screenSender) {
          await meta.screenSender.replaceTrack(screenTrack).catch(() => {});
          const sTrans = transceivers.find((t) => t.sender === meta.screenSender);
          if (sTrans && sTrans.direction !== 'sendrecv' && sTrans.direction !== 'sendonly') {
            sTrans.direction = 'sendrecv';
            shouldOffer = true;
          }
        } else {
          meta.screenSender = pc.addTrack(screenTrack, localScreenStreamRef.current);
          shouldOffer = true;
        }
      } else if (meta.screenSender) {
        if (meta.screenSender.track) {
          await meta.screenSender.replaceTrack(null).catch(() => {});
        }
        const sTrans = transceivers.find((t) => t.sender === meta.screenSender);
        if (sTrans && sTrans.direction !== 'inactive') {
          sTrans.direction = 'inactive';
          shouldOffer = true;
        }
      }

      if (shouldOffer) {
        await triggerNegotiationOffer(remotePid, pc);
      }
    }
  }, [triggerNegotiationOffer]);

  const createPeerConnection = useCallback(
    (remotePeerId: string): RTCPeerConnection => {
      const existing = peerConnsRef.current.get(remotePeerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: iceServersRef.current });
      const polite = selfPeerIdRef.current < remotePeerId;
      const meta: PeerRtcMeta = {
        polite,
        makingOffer: false,
        ignoreOffer: false,
        iceQueue: [],
        screenSender: null
      };
      peerConnsRef.current.set(remotePeerId, pc);
      peerMetaRef.current.set(remotePeerId, meta);

      const audioTrack = localMediaStreamRef.current?.getAudioTracks()?.[0];
      if (audioTrack && localMediaStreamRef.current) {
        pc.addTrack(audioTrack, localMediaStreamRef.current);
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      const camTrack = camStateRef.current ? localMediaStreamRef.current?.getVideoTracks()?.[0] : undefined;
      if (camTrack && localMediaStreamRef.current) {
        pc.addTrack(camTrack, localMediaStreamRef.current);
      } else {
        pc.addTransceiver('video', { direction: 'recvonly' });
      }

      const screenTrack = screenStateRef.current ? localScreenStreamRef.current?.getVideoTracks()?.[0] : undefined;
      if (screenTrack && localScreenStreamRef.current) {
        meta.screenSender = pc.addTrack(screenTrack, localScreenStreamRef.current);
      }

      pc.onnegotiationneeded = async () => {
        // Wait briefly for synchronous setup batching
        if (!selfPeerIdRef.current) return;
        await triggerNegotiationOffer(remotePeerId, pc);
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          sendWs({ type: 'rtc:ice-candidate', targetPeerId: remotePeerId, candidate: ev.candidate });
        }
      };

      pc.ontrack = (ev) => {
        const track = ev.track;
        const incomingStream = ev.streams?.[0];

        if (track.kind === 'audio') {
          setRemoteAudioStreams((prev) => {
            const existingAudio = prev[remotePeerId];
            if (existingAudio) {
              const hasTrack = existingAudio.getAudioTracks().some((t) => t.id === track.id);
              if (!hasTrack) {
                const next = new MediaStream([...existingAudio.getAudioTracks(), track]);
                return { ...prev, [remotePeerId]: next };
              }
              return { ...prev, [remotePeerId]: new MediaStream(existingAudio.getAudioTracks()) };
            }
            const next = new MediaStream([track]);
            return { ...prev, [remotePeerId]: next };
          });
        }

        if (track.kind === 'video') {
          const sid = incomingStream?.id || `vid_${track.id}`;
          const vidStream = incomingStream || new MediaStream([track]);
          setRemoteVideoStreams((prev) => ({
            ...prev,
            [remotePeerId]: {
              ...(prev[remotePeerId] || {}),
              [sid]: vidStream
            }
          }));
          track.onended = () => {
            setRemoteVideoStreams((prev) => {
              const peerMap = { ...(prev[remotePeerId] || {}) };
              delete peerMap[sid];
              return { ...prev, [remotePeerId]: peerMap };
            });
          };
        }
      };

      pc.onconnectionstatechange = () => {
        setPeerConnStates((prev) => ({ ...prev, [remotePeerId]: pc.connectionState }));
        if (pc.connectionState === 'failed') {
          try {
            pc.restartIce();
          } catch {
            // ignore
          }
        }
      };

      return pc;
    },
    [sendWs, triggerNegotiationOffer]
  );

  // Local Microphone Speaking Level Detector (reliable across mic & synthetic test tracks)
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
      ctx.resume().catch(() => {});
      const source = ctx.createMediaStreamSource(new MediaStream([audioTracks[0]]));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const timeData = new Uint8Array(analyser.fftSize);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      timer = setInterval(() => {
        if (ctx?.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        analyser.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i++) {
          const n = (timeData[i] - 128) / 128;
          sumSq += n * n;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        analyser.getByteFrequencyData(freqData);
        const avgFreq = freqData.reduce((a, b) => a + b, 0) / freqData.length;

        const speaking = (rms > 0.015 || avgFreq > 10) && micStateRef.current;
        if (speaking !== lastSpeaking) {
          lastSpeaking = speaking;
          sendWs({ type: 'speaker:active', speaking });
        }
      }, 450);
    } catch {
      // Ignore if AudioContext blocked
    }

    return () => {
      if (timer) clearInterval(timer);
      if (lastSpeaking) sendWs({ type: 'speaker:active', speaking: false });
      ctx?.close().catch(() => {});
    };
  }, [joinedRoom, micOn, sendWs]);

  const closeAllPeerConnections = useCallback(() => {
    for (const pc of peerConnsRef.current.values()) {
      try {
        pc.onnegotiationneeded = null;
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.close();
      } catch {
        // ignore
      }
    }
    peerConnsRef.current.clear();
    peerMetaRef.current.clear();
    setRemoteAudioStreams({});
    setRemoteVideoStreams({});
    setPeerConnStates({});
  }, []);

  const cleanupMediaAndConnections = useCallback(async () => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    kickedOrEndedRef.current = true;
    closeAllPeerConnections();

    localMediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    localMediaStreamRef.current = null;
    localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
    localScreenStreamRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.onclose = null;
        wsRef.current.close(1000, 'Left room');
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    setWsConnected(false);
    setReconnectingWs(false);

    if (attendanceLogId) {
      await apiFetch(`/api/academy/lectures/${lectureId}/leave-attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId: attendanceLogId })
      }).catch(() => {});
    }
  }, [attendanceLogId, closeAllPeerConnections, lectureId]);

  useEffect(() => {
    const handleUnload = () => {
      if (attendanceLogId && navigator.sendBeacon) {
        const blob = new Blob([JSON.stringify({ logId: attendanceLogId })], { type: 'application/json' });
        navigator.sendBeacon(`/api/academy/lectures/${lectureId}/leave-attendance`, blob);
      }
    };
    window.addEventListener('beforeunload', handleUnload);
    return () => window.removeEventListener('beforeunload', handleUnload);
  }, [attendanceLogId, lectureId]);

  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      closeAllPeerConnections();
      localMediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
      }
    };
  }, [closeAllPeerConnections]);

  const connectRoomWebSocket = useCallback(() => {
    if (kickedOrEndedRef.current) return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getStoredAuthToken() || '';
    const wsUrl = `${proto}//${window.location.host}/ws/academy-room?lectureId=${lectureId}${token ? `&token=${encodeURIComponent(token)}` : ''}`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      setReconnectingWs(false);
      reconnectAttemptsRef.current = 0;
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
        closeAllPeerConnections();
        selfPeerIdRef.current = msg.selfPeerId;
        setSelfPeerId(msg.selfPeerId);
        if (msg.attendanceLogId) setAttendanceLogId(msg.attendanceLogId);
        setPeers(msg.peers || []);
        if (Array.isArray(msg.messages)) setMessages(msg.messages);
        if (msg.permissions) setPermissions(msg.permissions);

        sendWs({
          type: 'media:state',
          micOn: micStateRef.current,
          camOn: camStateRef.current,
          screenSharing: screenStateRef.current,
          camStreamId: camStateRef.current ? localMediaStreamRef.current?.id || '' : '',
          screenStreamId: screenStateRef.current ? localScreenStreamRef.current?.id || '' : ''
        });

        for (const peer of msg.peers || []) {
          if (peer.peerId === msg.selfPeerId) continue;
          const pc = createPeerConnection(peer.peerId);
          // Impolite peer (lexicographically greater selfPeerId) initiates cleanly, or negotiationneeded handles it
          if (msg.selfPeerId > peer.peerId) {
            await triggerNegotiationOffer(peer.peerId, pc);
          }
        }
        return;
      }

      if (msg.type === 'peer:joined') {
        const peer: PeerInfo = msg.peer;
        setPeers((prev) => [...prev.filter((p) => p.peerId !== peer.peerId), peer]);
        const pc = createPeerConnection(peer.peerId);
        if (selfPeerIdRef.current && selfPeerIdRef.current > peer.peerId) {
          await triggerNegotiationOffer(peer.peerId, pc);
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
          try {
            pc.close();
          } catch {}
          peerConnsRef.current.delete(pid);
        }
        peerMetaRef.current.delete(pid);
        setRemoteAudioStreams((prev) => {
          const copy = { ...prev };
          delete copy[pid];
          return copy;
        });
        setRemoteVideoStreams((prev) => {
          const copy = { ...prev };
          delete copy[pid];
          return copy;
        });
        setPeerConnStates((prev) => {
          const copy = { ...prev };
          delete copy[pid];
          return copy;
        });
        return;
      }

      if (msg.type === 'rtc:offer' || msg.type === 'rtc:answer') {
        const fromId = String(msg.fromPeerId || '');
        if (!fromId || !msg.sdp) return;
        const pc = createPeerConnection(fromId);
        const meta = peerMetaRef.current.get(fromId);
        if (!meta) return;

        try {
          const description = new RTCSessionDescription(msg.sdp);
          const offerCollision = description.type === 'offer' && (meta.makingOffer || pc.signalingState !== 'stable');
          meta.ignoreOffer = !meta.polite && offerCollision;
          if (meta.ignoreOffer) return;

          await pc.setRemoteDescription(description);
          while (meta.iceQueue.length > 0) {
            const queued = meta.iceQueue.shift()!;
            await pc.addIceCandidate(new RTCIceCandidate(queued)).catch(() => {});
          }
          if (description.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            if (pc.localDescription) {
              sendWs({ type: 'rtc:answer', targetPeerId: fromId, sdp: pc.localDescription });
            }
          }
        } catch {
          // ignore transient collision
        }
        return;
      }

      if (msg.type === 'rtc:ice-candidate') {
        const fromId = String(msg.fromPeerId || '');
        const pc = createPeerConnection(fromId);
        const meta = peerMetaRef.current.get(fromId);
        if (msg.candidate && meta) {
          if (!pc.remoteDescription || !pc.remoteDescription.type) {
            meta.iceQueue.push(msg.candidate);
          } else {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch {
              if (!meta.ignoreOffer) {
                // ignore stale candidate
              }
            }
          }
        }
        return;
      }

      if (msg.type === 'rtc:renegotiate') {
        const fromId = String(msg.fromPeerId || '');
        const pc = peerConnsRef.current.get(fromId);
        if (pc) {
          await triggerNegotiationOffer(fromId, pc);
        }
        return;
      }

      if (msg.type === 'chat:message') {
        setMessages((prev) => [...prev.filter((m) => m.id !== msg.message.id), msg.message]);
        if (!drawerVisibleRef.current) {
          setUnreadBadgeCount((c) => c + 1);
        }
        return;
      }

      if (msg.type === 'qa:new-prompt') {
        setActivePromptAlert({
          questionId: msg.questionId,
          senderName: msg.senderName || 'المحاضر',
          body: msg.body || ''
        });
        if (!drawerVisibleRef.current) {
          setUnreadBadgeCount((c) => c + 1);
        }
        return;
      }

      if (msg.type === 'qa:updated') {
        setMessages((prev) => prev.map((m) => (m.id === msg.message.id ? msg.message : m)));
        return;
      }

      if (msg.type === 'qa:answer-added') {
        const mid = Number(msg.messageId);
        const ans: RoomAnswer = msg.answer;
        if (!mid || !ans) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (Number(m.id) !== mid) return m;
            const cur = m.answers || [];
            if (cur.some((a) => a.id === ans.id)) return m;
            return { ...m, answers: [...cur, ans] };
          })
        );
        if (!drawerVisibleRef.current) {
          setUnreadBadgeCount((c) => c + 1);
        }
        return;
      }

      if (msg.type === 'qa:answer-updated') {
        const ans: RoomAnswer = msg.answer;
        if (!ans) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (Number(m.id) !== Number(ans.message_id)) return m;
            return {
              ...m,
              answers: (m.answers || []).map((a) => (a.id === ans.id ? ans : a))
            };
          })
        );
        return;
      }

      if (msg.type === 'chat:deleted') {
        const deletedId = Number(msg.messageId);
        setMessages((prev) => prev.filter((m) => Number(m.id) !== deletedId));
        return;
      }

      if (msg.type === 'reaction:burst') {
        const item: FloatingReaction = {
          id: msg.id,
          senderName: msg.senderName,
          senderIdentifier: msg.senderIdentifier,
          emoji: msg.emoji
        };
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

      if (msg.type === 'host:allow-speak') {
        setRoomNotice(msg.info || `سمح لك ${msg.byName || 'المحاضر'} بالتحدث — يمكنك فتح الميكروفون الآن.`);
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

      if (msg.type === 'host:kicked') {
        setRoomEndedMsg(msg.message || 'تم إخراجك من الجلسة بواسطة المحاضر.');
        await cleanupMediaAndConnections();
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

    ws.onclose = (ev) => {
      setWsConnected(false);
      wsRef.current = null;
      const nonRecoverableCodes = new Set([1000, 4000, 4003, 4009]);
      if (joinedRoomRef.current && !kickedOrEndedRef.current && !nonRecoverableCodes.has(ev.code)) {
        setReconnectingWs(true);
        const attempt = reconnectAttemptsRef.current + 1;
        reconnectAttemptsRef.current = attempt;
        const delayMs = Math.min(5000, attempt * 1200);
        reconnectTimerRef.current = setTimeout(() => {
          connectRoomWebSocket();
        }, delayMs);
      }
    };
  }, [
    cleanupMediaAndConnections,
    closeAllPeerConnections,
    createPeerConnection,
    lectureId,
    sendWs,
    syncMediaState,
    syncTracksToPeers,
    triggerNegotiationOffer
  ]);

  const enterLiveRoom = async (asListenOnly = false) => {
    setRoomEndedMsg('');
    kickedOrEndedRef.current = false;
    unlockAudioPlayback();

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
    joinedRoomRef.current = true;
    connectRoomWebSocket();
  };

  const toggleMic = async () => {
    unlockAudioPlayback();
    if (!canUseMicNow) {
      setRoomNotice('الميكروفون مغلق للمتدربين حالياً — يمكنك رفع اليد لطلب التحدث من المحاضر.');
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

  const toggleCam = async () => {
    unlockAudioPlayback();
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

  const toggleScreenShare = async () => {
    setScreenShareIframeBlocked(false);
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
    if (!canDisplayCapture) {
      setRoomNotice('متصفح هذا الجهاز لا يدعم خاصية مشاركة الشاشة (getDisplayMedia غير متاح). يرجى استخدام متصفح حديث على الكمبيوتر.');
      return;
    }
    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: false
      });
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
    } catch (err: any) {
      const errName = String(err?.name || '');
      if ((errName === 'NotAllowedError' || errName === 'SecurityError') && isEmbeddedIframe) {
        setScreenShareIframeBlocked(true);
        setRoomNotice('متصفحك منع مشاركة الشاشة داخل الإطار المدمج. افتح القاعة في نافذة مستقلة لتعمل مشاركة الشاشة مباشرة.');
      } else if (errName === 'AbortError' || errName === 'NotAllowedError') {
        setRoomNotice('تم إلغاء أو رفض إذن مشاركة الشاشة. يمكنك إعادة المحاولة واختيار الشاشة أو النافذة المطلوبة.');
      } else {
        setRoomNotice(err?.message || 'تعذر بدء مشاركة الشاشة على هذا المتصفح.');
      }
    }
  };

  const handleLeaveRoom = async () => {
    await cleanupMediaAndConnections();
    navigate('/member/academy');
  };

  const handleHostEndMeeting = async () => {
    sendWs({ type: 'host:end-meeting' });
    await apiFetch(`/api/academy/lectures/${lectureId}/end`, { method: 'POST' }).catch(() => {});
    setConfirmEndMeeting(false);
    await cleanupMediaAndConnections();
    setRoomEndedMsg('تم إنهاء المحاضرة المباشرة وإغلاق القاعة وحفظ سجل الحضور والأرشيف بنجاح.');
  };

  const handleSendUnifiedComment = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commentInput.trim();
    if (!clean || sendingComment) return;
    const messageType = commentMode === 'comment' ? 'comment' : 'question';
    const isHostPrompt = isHost && commentMode === 'host_prompt';

    if (!isHost && !permissions.allow_chat && messageType === 'comment') {
      setRoomNotice('الدردشة والتعليقات مغلقة حالياً من المحاضر.');
      return;
    }
    if (!isHost && !permissions.allow_qa && messageType === 'question') {
      setRoomNotice('إرسال الأسئلة مغلق حالياً من المحاضر.');
      return;
    }
    setSendingComment(true);
    sendWs({
      type: 'chat:send',
      messageType,
      isHostPrompt,
      discussionOpen: isHostPrompt,
      body: clean
    });
    setCommentInput('');
    setTimeout(() => setSendingComment(false), 1200);
  };

  const sortedMessages = useMemo(() => {
    const filtered = messages.filter((m) => {
      if (qaFilter === 'prompts') return Boolean(m.is_host_prompt) || m.message_type === 'question';
      if (qaFilter === 'comments') return m.message_type !== 'question' && !m.is_host_prompt;
      return true;
    });
    const copy = [...filtered];
    copy.sort((a, b) => {
      const idDiff = (Number(a.id) || 0) - (Number(b.id) || 0);
      return commentSortOrder === 'newest' ? -idDiff : idDiff;
    });
    return copy;
  }, [messages, commentSortOrder, qaFilter]);

  const latestHostPrompt = useMemo(() => {
    const prompts = messages.filter((m) => Boolean(m.is_host_prompt));
    return prompts.length > 0 ? prompts[prompts.length - 1] : null;
  }, [messages]);

  const openQaDrawerToRespond = (questionId?: number) => {
    setDrawerTab('comments');
    setDesktopDrawerOpen(true);
    setMobileDrawerOpen(true);
    setActivePromptAlert(null);
    if (questionId) {
      setQaFilter('all');
      setTimeout(() => {
        const el = document.getElementById(`qa-card-${questionId}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    } else {
      setTimeout(() => commentInputRef.current?.focus(), 100);
    }
  };

  const resolvePeerScreenStream = (peer: PeerInfo | null): MediaStream | undefined => {
    if (!peer || !peer.screenSharing) return undefined;
    if (peer.peerId === selfPeerId) return localScreenStreamRef.current || undefined;
    const map = remoteVideoStreams[peer.peerId] || {};
    if (peer.screenStreamId && map[peer.screenStreamId]) return map[peer.screenStreamId];
    const entries = Object.entries(map).filter(([sid]) => sid !== peer.camStreamId);
    return entries.length > 0 ? entries[entries.length - 1][1] : Object.values(map)[0];
  };

  const resolvePeerCamStream = (peer: PeerInfo | null): MediaStream | undefined => {
    if (!peer || !peer.camOn) return undefined;
    if (peer.peerId === selfPeerId) return localMediaStreamRef.current || undefined;
    const map = remoteVideoStreams[peer.peerId] || {};
    if (peer.camStreamId && map[peer.camStreamId]) return map[peer.camStreamId];
    const entries = Object.entries(map).filter(([sid]) => sid !== peer.screenStreamId);
    return entries.length > 0 ? entries[0][1] : undefined;
  };

  if (authLoading || loadingRoom) {
    return (
      <div className="min-h-screen bg-[#0a192f] text-white flex items-center justify-center p-6 text-sm" dir="rtl">
        جارٍ تجهيز القاعة التدريبية المباشرة والتحقق من الصلاحية...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#0a192f] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <Shield className="w-11 h-11 text-blue-700 mx-auto" />
          <h1 className="text-xl font-bold font-display">تسجيل الدخول مطلوب لدخول القاعة</h1>
          <p className="text-sm text-slate-600">
            حفاظاً على أمان القاعة ودقة رصد الحضور باسم المتدرب الحقيقي، يلزم تسجيل الدخول بحساب العضوية المعتمد.
          </p>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="w-full py-2.5 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-sm font-bold"
          >
            تسجيل الدخول للمبادرة
          </button>
        </div>
      </div>
    );
  }

  if (accessError || !lecture) {
    return (
      <div className="min-h-screen bg-[#0a192f] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <AlertTriangle className="w-11 h-11 text-[#c89b3c] mx-auto" />
          <h1 className="text-xl font-bold font-display">تعذر دخول القاعة المباشرة</h1>
          <p className="text-sm text-slate-600">{accessError || 'هذه القاعة غير متاحة لحسابك'}</p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => navigate('/member/academy')}
              className="px-5 py-2.5 rounded-xl bg-[#0a192f] text-white text-xs font-bold"
            >
              العودة لأكاديميتي
            </button>
            <button
              type="button"
              onClick={() => navigate('/courses')}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
            >
              استعراض البرامج
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (roomEndedMsg) {
    return (
      <div className="min-h-screen bg-[#0a192f] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-md w-full bg-white text-slate-900 rounded-2xl p-8 text-center space-y-4">
          <CheckCircle2 className="w-12 h-12 text-blue-700 mx-auto" />
          <h1 className="text-xl font-bold font-display">انتهت الجلسة المباشرة</h1>
          <p className="text-sm text-slate-600">{roomEndedMsg}</p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => navigate('/member/academy')}
              className="px-5 py-2.5 rounded-xl bg-[#0a192f] text-white text-xs font-bold"
            >
              سجل الحضور وأكاديميتي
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

  // Pre-join Lobby
  if (!joinedRoom) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#0a192f] via-[#13294b] to-[#1e3a8a] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="max-w-4xl w-full bg-white text-slate-900 rounded-3xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-12">
          <div className="md:col-span-7 bg-[#0a192f] p-6 flex flex-col justify-between text-white">
            <div className="flex items-center gap-3">
              <img src={logoUrl} alt="مبادرة جيل رقمي آمن" className="w-10 h-10 rounded-xl bg-white p-0.5 object-contain" />
              <div>
                <p className="text-xs font-semibold text-[#e6c473]">الأكاديمية التدريبية · مبادرة جيل رقمي آمن</p>
                <p className="text-sm font-bold">{lecture.course_title}</p>
              </div>
            </div>

            <div className="my-5 aspect-video rounded-2xl bg-slate-950/90 border border-white/10 overflow-hidden relative flex items-center justify-center">
              {camOn && localMediaStreamRef.current ? (
                <video ref={previewVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              ) : (
                <div className="text-center space-y-2 p-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-[#13294b] border-2 border-[#c89b3c] flex items-center justify-center text-xl font-bold text-[#e6c473]">
                    {String(participantMeta?.name || user.name).slice(0, 1)}
                  </div>
                  <p className="text-sm font-semibold">{participantMeta?.name || user.name}</p>
                  <p className="text-xs text-sky-200">الكاميرا متوقفة حالياً — يمكنك تفعيلها بالأسفل</p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={toggleMic}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  micOn ? 'bg-blue-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {micOn ? 'الميكروفون يعمل' : 'تشغيل الميكروفون'}
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 ${
                  camOn ? 'bg-blue-600 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
                {camOn ? 'الكاميرا تعمل' : 'تشغيل الكاميرا'}
              </button>
            </div>
          </div>

          <div className="md:col-span-5 p-6 sm:p-7 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700">
                <Video className="w-4 h-4" />
                استعداد دخول القاعة التفاعلية
              </div>
              <h1 className="text-xl font-bold text-slate-950 font-display">{lecture.title_ar}</h1>
              {lecture.description_ar && <p className="text-xs text-slate-600 leading-relaxed">{lecture.description_ar}</p>}

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                {lecture.instructor_avatar ? (
                  <img src={lecture.instructor_avatar} alt={lecture.instructor_name} className="w-10 h-10 rounded-full object-cover" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[#0a192f] text-[#e6c473] flex items-center justify-center font-bold">
                    {String(lecture.instructor_name || 'م').slice(0, 1)}
                  </div>
                )}
                <div className="text-xs min-w-0">
                  <p className="font-bold text-slate-900 truncate">{lecture.instructor_name || 'محاضر المبادرة'}</p>
                  <p className="text-slate-500">
                    دخولك بصفتك: <strong className="text-[#0a192f]">{isHost ? 'محاضر / إدارة' : `عضو متدرب (${participantMeta?.identifier || ''})`}</strong>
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
                className="w-full py-3 rounded-xl bg-[#0a192f] hover:bg-blue-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Video className="w-4 h-4 text-[#c89b3c]" />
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
                onClick={() => navigate('/member/academy')}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-800"
              >
                إلغاء والعودة لأكاديميتي
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Stage spotlight: prioritize screen sharing participant, then camera-active host, then host
  const remotePeers = peers.filter((p) => p.peerId !== selfPeerId);
  const screenPeer = peers.find((p) => p.screenSharing) || null;
  const hostPeer = peers.find((p) => p.role === 'instructor' || p.role === 'admin') || null;
  const camPeer = peers.find((p) => p.camOn) || null;
  const stagePeer = screenPeer || (hostPeer?.camOn ? hostPeer : camPeer || hostPeer || peers[0] || null);
  const stageIsSelf = stagePeer?.peerId === selfPeerId;
  const showingScreen = Boolean(stagePeer?.screenSharing);
  const stageStream = showingScreen ? resolvePeerScreenStream(stagePeer) : resolvePeerCamStream(stagePeer);
  const stageHasActiveVideo = stageIsSelf
    ? Boolean((showingScreen && screenSharing && localScreenStreamRef.current) || (!showingScreen && camOn && localMediaStreamRef.current))
    : Boolean(stageStream && (stagePeer?.screenSharing || stagePeer?.camOn));

  const raisedHands = peers.filter((p) => p.handRaised);
  const canShareScreen = isHost || permissions.allow_trainee_screenshare;

  const formatTimer = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  };

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] bg-[#0a192f] text-white flex flex-col lg:overflow-hidden" dir="rtl">
      {/* Hidden dedicated WebRTC audio playback elements for every remote peer */}
      <div className="hidden" aria-hidden="true">
        {remotePeers.map((p) => (
          <RemoteAudioPlayer
            key={`aud_${p.peerId}`}
            stream={remoteAudioStreams[p.peerId]}
            volume={remoteVolume}
            onAutoplayBlocked={() => setAudioAutoplayBlocked(true)}
          />
        ))}
      </div>

      {/* Top Bar */}
      <header className="min-h-14 sm:h-16 bg-[#0a192f] border-b border-slate-800 px-3 sm:px-5 py-2 flex items-center justify-between gap-2 sm:gap-3 shrink-0 sticky top-0 z-20">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <img src={logoUrl} alt="جيل رقمي آمن" className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white p-0.5 object-contain shrink-0" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  wsConnected ? 'bg-emerald-400 animate-pulse' : reconnectingWs ? 'bg-amber-400 animate-ping' : 'bg-rose-400'
                }`}
              />
              <h1 className="text-xs sm:text-base font-bold truncate font-display">{lecture.title_ar}</h1>
            </div>
            <p className="text-[10px] sm:text-[11px] text-sky-200/80 truncate">
              {lecture.course_title} · المحاضر: {hostPeer?.name || lecture.instructor_name || 'فريق التدريب'}
              {hostPeer ? ' (متصل الآن)' : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {activeSpeaker && (
            <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#13294b] border border-[#c89b3c]/50 text-xs">
              <Mic className="w-3.5 h-3.5 text-[#c89b3c] animate-pulse" />
              <span className="text-sky-200">المتحدث:</span>
              <span className="font-bold text-white">{activeSpeaker.name}</span>
            </div>
          )}

          <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
            <Volume2 className="w-3.5 h-3.5 text-[#e6c473]" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={remoteVolume}
              onChange={(e) => setRemoteVolume(Number(e.target.value))}
              aria-label="مستوى الصوت"
              className="w-16 accent-[#c89b3c] cursor-pointer"
            />
          </div>

          <span className="hidden sm:inline-block font-mono-num text-xs text-[#e6c473] px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/10">
            {formatTimer(elapsedSec)}
          </span>

          <button
            type="button"
            onClick={() => setDesktopDrawerOpen((v) => !v)}
            title={desktopDrawerOpen ? 'إخفاء اللوحة الجانبية وتوسيع العرض' : 'إظهار اللوحة الجانبية'}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
          >
            {desktopDrawerOpen ? <PanelLeftClose className="w-4 h-4 text-[#e6c473]" /> : <PanelLeftOpen className="w-4 h-4 text-[#e6c473]" />}
            <span>{desktopDrawerOpen ? 'توسيع العرض' : 'الأسئلة والمشاركون'}</span>
            {!desktopDrawerOpen && unreadBadgeCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#c89b3c] text-slate-950 text-[10px] font-bold font-mono-num">
                {unreadBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileDrawerOpen((v) => !v)}
            className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 lg:hidden relative"
          >
            <Users className="w-3.5 h-3.5 text-[#e6c473]" />
            <span className="font-mono-num">{peers.length}</span>
            {unreadBadgeCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-[#c89b3c] text-slate-950 text-[10px] font-bold font-mono-num">
                {unreadBadgeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleLeaveRoom}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">مغادرة</span>
          </button>
        </div>
      </header>

      {/* Autoplay Unlock Banner */}
      {audioAutoplayBlocked && (
        <div className="bg-[#c89b3c] text-slate-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>المتصفح قيّد التشغيل التلقائي للصوت — اضغط لتفعيل سماع صوت المحاضر والمشاركين فوراً</span>
          </div>
          <button
            type="button"
            onClick={unlockAudioPlayback}
            className="px-3.5 py-1.5 rounded-lg bg-[#0a192f] text-white text-xs font-bold"
          >
            اضغط لتفعيل الصوت
          </button>
        </div>
      )}

      {/* New Interactive Host Prompt Alert */}
      {activePromptAlert && (
        <div className="bg-[#1e3a8a] border-b border-blue-500/40 px-4 py-2.5 text-xs text-white flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <HelpCircle className="w-4 h-4 text-[#e6c473] shrink-0" />
            <span className="font-bold text-[#e6c473] shrink-0">سؤال مباشر من {activePromptAlert.senderName}:</span>
            <span className="truncate">{activePromptAlert.body}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openQaDrawerToRespond(activePromptAlert.questionId)}
              className="px-3 py-1 rounded-lg bg-[#c89b3c] text-slate-950 font-bold"
            >
              أجب الآن
            </button>
            <button type="button" onClick={() => setActivePromptAlert(null)} className="text-sky-200 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Alerts / Screen Share Iframe Help */}
      {(roomNotice || mediaWarning || reconnectingWs) && (
        <div className="bg-amber-500/15 border-b border-amber-400/30 px-4 py-2 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <span>{reconnectingWs ? 'انقطع الاتصال مؤقتاً — جارٍ إعادة الاتصال بالقاعة المباشرة...' : roomNotice || mediaWarning}</span>
            {screenShareIframeBlocked && typeof window !== 'undefined' && (
              <a
                href={window.location.href}
                target="_top"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-lg bg-[#c89b3c] text-slate-950 font-bold inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                فتح القاعة في نافذة مستقلة
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setRoomNotice('');
              setMediaWarning('');
              setScreenShareIframeBlocked(false);
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {confirmEndMeeting && (
        <div className="bg-rose-950 border-b border-rose-700 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <span className="font-semibold text-rose-100">هل تؤكد إنهاء المحاضرة المباشرة لجميع المشاركين وحفظ سجل الحضور والأرشيف؟</span>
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

      {/* Main Content: Responsive Centerpiece Stage + Collapsible Side Panel */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row lg:overflow-hidden relative">
        <div className="flex-1 min-w-0 flex flex-col p-2.5 sm:p-4 gap-2.5 sm:gap-3 lg:overflow-y-auto">
          {/* Spotlight Stage */}
          {stageHasActiveVideo ? (
            <div
              className={`relative w-full aspect-video max-h-[44dvh] sm:max-h-[54dvh] lg:aspect-auto lg:max-h-none lg:flex-1 lg:min-h-[340px] rounded-2xl bg-[#071224] overflow-hidden flex items-center justify-center border shrink-0 ${
                showingScreen ? 'border-[#c89b3c] ring-2 ring-[#c89b3c]/30' : 'border-slate-800'
              }`}
            >
              {stageIsSelf ? (
                <video
                  ref={localStageVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full bg-slate-950 ${showingScreen ? 'object-contain' : 'object-cover'}`}
                />
              ) : (
                <RemoteVideoPlayer
                  stream={stageStream}
                  muted
                  className={`w-full h-full bg-slate-950 ${showingScreen ? 'object-contain' : 'object-cover'}`}
                />
              )}

              {stagePeer && (
                <div className="absolute top-2.5 start-2.5 px-2.5 py-1 rounded-xl bg-slate-950/80 backdrop-blur-sm border border-white/10 text-[11px] sm:text-xs flex items-center gap-1.5">
                  {stagePeer.screenSharing && <Monitor className="w-3.5 h-3.5 text-[#c89b3c]" />}
                  <span className="font-semibold">
                    {stagePeer.screenSharing ? `مشاركة الشاشة: ${stagePeer.name}` : stagePeer.name}
                  </span>
                </div>
              )}

              {/* Floating Live Reactions */}
              <div className="absolute bottom-3 end-3 flex flex-col-reverse gap-1.5 pointer-events-none">
                {reactions.map((r) => (
                  <div
                    key={r.id}
                    className="px-2.5 py-1 rounded-xl bg-slate-950/85 border border-[#c89b3c]/50 text-xs flex items-center gap-1.5 shadow-lg animate-bounce"
                  >
                    <span className="text-sm">{r.emoji}</span>
                    <span className="text-white font-semibold">{r.senderName}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Audio-only / Pre-share Compact Session Card — eliminates giant empty black screen on mobile & desktop */
            <div className="relative rounded-2xl bg-gradient-to-br from-[#071224] via-[#0d2142] to-[#13294b] border border-slate-700/70 p-5 sm:p-7 lg:flex-1 lg:min-h-[300px] flex flex-col items-center justify-center text-center gap-4 shrink-0 overflow-hidden">
              <div className="flex flex-col items-center gap-2.5 max-w-md">
                <div
                  className={`relative rounded-full p-1 transition-all ${
                    activeSpeaker?.peerId === hostPeer?.peerId ? 'ring-4 ring-[#c89b3c] animate-pulse' : ''
                  }`}
                >
                  {hostPeer?.avatar || lecture.instructor_avatar ? (
                    <img
                      src={hostPeer?.avatar || lecture.instructor_avatar}
                      alt={hostPeer?.name || lecture.instructor_name}
                      className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover border-3 border-[#c89b3c]"
                    />
                  ) : (
                    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-[#13294b] border-3 border-[#c89b3c] flex items-center justify-center text-2xl sm:text-3xl font-bold text-[#e6c473]">
                      {String(hostPeer?.name || lecture.instructor_name || 'م').slice(0, 1)}
                    </div>
                  )}
                  {hostPeer?.micOn && (
                    <span className="absolute -bottom-1 -end-1 w-7 h-7 rounded-full bg-emerald-600 border-2 border-[#0a192f] flex items-center justify-center">
                      <Mic className="w-3.5 h-3.5 text-white" />
                    </span>
                  )}
                </div>

                <div>
                  <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#e6c473]">
                    <Radio className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{hostPeer ? 'المحاضر متصل داخل القاعة' : 'بانتظار دخول المحاضر'}</span>
                  </div>
                  <h2 className="text-base sm:text-xl font-bold font-display text-white mt-0.5">
                    {hostPeer?.name || lecture.instructor_name || 'محاضر المبادرة'}
                  </h2>
                  <p className="text-xs text-sky-200/80 mt-0.5">
                    {listenOnly ? 'وضع الاستماع والمشاهدة مفعّل' : 'البث الصوتي التفاعلي نشط'} ·{' '}
                    <span className="font-mono-num">{peers.length}</span> مشاركين في الجلسة
                  </p>
                </div>
              </div>

              {/* Latest Interactive Prompt Spotlight right on stage */}
              {latestHostPrompt && (
                <div className="w-full max-w-lg rounded-xl bg-[#0a192f]/80 border border-[#c89b3c]/50 p-3.5 text-start space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-[#e6c473] inline-flex items-center gap-1">
                      <HelpCircle className="w-3.5 h-3.5" />
                      سؤال تفاعلي مطروح الآن
                    </span>
                    <span className="text-sky-200 font-mono-num">{(latestHostPrompt.answers || []).length} إجابات</span>
                  </div>
                  <p className="text-xs sm:text-sm text-white leading-relaxed">{latestHostPrompt.body}</p>
                  <button
                    type="button"
                    onClick={() => openQaDrawerToRespond(latestHostPrompt.id)}
                    className="px-3 py-1.5 rounded-lg bg-[#c89b3c] hover:bg-[#b5892e] text-slate-950 text-xs font-bold"
                  >
                    عرض الإجابات والمشاركة
                  </button>
                </div>
              )}

              {/* Floating Live Reactions */}
              {reactions.length > 0 && (
                <div className="absolute bottom-3 end-3 flex flex-col-reverse gap-1.5 pointer-events-none">
                  {reactions.map((r) => (
                    <div
                      key={r.id}
                      className="px-2.5 py-1 rounded-xl bg-slate-950/85 border border-[#c89b3c]/50 text-xs flex items-center gap-1.5 shadow-lg animate-bounce"
                    >
                      <span className="text-sm">{r.emoji}</span>
                      <span className="text-white font-semibold">{r.senderName}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Participant Strip (scrollable compact strip on mobile, responsive grid on desktop) */}
          <div className="flex lg:grid lg:grid-cols-4 xl:grid-cols-5 gap-2 overflow-x-auto pb-1 lg:pb-0 shrink-0">
            {peers.map((p) => {
              const isMe = p.peerId === selfPeerId;
              const peerCamStream = resolvePeerCamStream(p);
              const isSpeakingNow = activeSpeaker?.peerId === p.peerId;
              const connState = peerConnStates[p.peerId];
              return (
                <div
                  key={p.peerId}
                  className={`relative w-36 sm:w-44 lg:w-auto h-24 sm:h-28 rounded-xl bg-[#112240] overflow-hidden border transition-all shrink-0 ${
                    isSpeakingNow
                      ? 'border-[#c89b3c] ring-2 ring-[#c89b3c]/40'
                      : p.screenSharing
                        ? 'border-sky-400'
                        : 'border-slate-800'
                  }`}
                >
                  {p.camOn && peerCamStream ? (
                    <RemoteVideoPlayer stream={peerCamStream} muted className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-1">
                      {p.avatar ? (
                        <img src={p.avatar} alt={p.name} className="w-10 h-10 rounded-full object-cover border border-[#c89b3c]/60" />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#0a192f] text-[#e6c473] flex items-center justify-center font-bold text-sm border border-slate-700">
                          {p.name.slice(0, 1)}
                        </div>
                      )}
                      {!isMe && connState === 'connected' && (
                        <span className="text-[9px] text-emerald-300/90">صوت متصل</span>
                      )}
                    </div>
                  )}

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/90 to-transparent px-2 py-1 flex items-center justify-between gap-1 text-[11px]">
                    <span className="truncate font-semibold">
                      {p.name}
                      {isMe ? ' (أنت)' : ''}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {p.screenSharing && <Monitor className="w-3 h-3 text-sky-400" />}
                      {p.handRaised && <Hand className="w-3.5 h-3.5 text-[#c89b3c]" />}
                      {p.micOn ? <Mic className="w-3 h-3 text-emerald-400" /> : <MicOff className="w-3 h-3 text-rose-400" />}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mobile inline quick-jump cards for Q&A & Participants when drawer is closed */}
          <div className="lg:hidden grid grid-cols-2 gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setDrawerTab('comments');
                setMobileDrawerOpen(true);
              }}
              className="p-3 rounded-xl bg-[#13294b] border border-slate-700 text-start flex items-center justify-between"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">الأسئلة والمناقشة</p>
                <p className="text-[11px] text-sky-200 font-mono-num">{messages.length} مشاركة</p>
              </div>
              <MessageSquare className="w-4 h-4 text-[#e6c473] shrink-0" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('peers');
                setMobileDrawerOpen(true);
              }}
              className="p-3 rounded-xl bg-[#13294b] border border-slate-700 text-start flex items-center justify-between"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-white">المشاركون والتحكم</p>
                <p className="text-[11px] text-sky-200 font-mono-num">{peers.length} متصل الآن</p>
              </div>
              <Users className="w-4 h-4 text-[#e6c473] shrink-0" />
            </button>
          </div>
        </div>

        {/* Collapsible Side Panel (Interactive Q&A, Discussion, Chat, Peers, Materials) */}
        <aside
          className={`${
            mobileDrawerOpen ? 'fixed inset-0 z-40 flex' : 'hidden'
          } ${desktopDrawerOpen ? 'lg:static lg:flex lg:w-[410px]' : 'lg:hidden'} bg-white text-slate-900 border-s border-slate-200 flex-col shrink-0`}
        >
          <div className="p-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-1 shrink-0">
            <div className="flex gap-1 overflow-x-auto">
              {[
                { id: 'comments', label: `الأسئلة والنقاش (${messages.length})`, icon: MessageSquare },
                { id: 'peers', label: `المشاركون (${peers.length})`, icon: Users },
                { id: 'materials', label: `المرفقات (${materials.length})`, icon: FileText }
              ].map((t) => {
                const Icon = t.icon;
                const active = drawerTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDrawerTab(t.id as any)}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                      active ? 'bg-[#0a192f] text-white' : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#c89b3c]' : 'text-blue-700'}`} />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setMobileDrawerOpen(false)} className="lg:hidden p-1.5 text-slate-500">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col">
            {drawerTab === 'comments' ? (
              <>
                <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                    {[
                      { id: 'all', label: 'الكل' },
                      { id: 'prompts', label: 'الأسئلة' },
                      { id: 'comments', label: 'الدردشة' }
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setQaFilter(f.id as any)}
                        className={`px-2 py-0.5 rounded-md font-bold ${
                          qaFilter === f.id ? 'bg-[#0a192f] text-white' : 'text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setCommentSortOrder((s) => (s === 'oldest' ? 'newest' : 'oldest'))}
                    className="inline-flex items-center gap-1 font-bold text-[#0a192f] hover:underline"
                  >
                    <ArrowUpDown className="w-3 h-3" />
                    <span>{commentSortOrder === 'oldest' ? 'الأقدم أولاً' : 'الأحدث أولاً'}</span>
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  {sortedMessages.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">
                      لا توجد أسئلة أو تعليقات في هذه الجلسة بعد. اكتب سؤالك أو تعليقك في الأسفل.
                    </p>
                  ) : (
                    sortedMessages.map((m) => {
                      const isQuestion = m.message_type === 'question';
                      const isHostPrompt = Boolean(m.is_host_prompt);
                      const canReplyThread = isHostPrompt || Boolean(m.discussion_open) || isQuestion;
                      const answers = m.answers || [];

                      return (
                        <div
                          id={`qa-card-${m.id}`}
                          key={m.id}
                          className={`border rounded-xl p-3 text-xs space-y-2 ${
                            isHostPrompt
                              ? 'bg-blue-50/70 border-blue-300 ring-1 ring-blue-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-bold text-[#0a192f]">
                                {m.sender_name}
                                {m.sender_role !== 'trainee' ? ' · المحاضر' : ''}
                              </span>
                              {m.participant_identifier && (
                                <span className="ms-1.5 text-[10px] font-mono-num text-blue-700">({m.participant_identifier})</span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span
                                className={`font-bold text-[10px] px-1.5 py-0.5 rounded ${
                                  isHostPrompt
                                    ? 'bg-[#0a192f] text-[#e6c473]'
                                    : isQuestion
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {isHostPrompt ? 'سؤال تفاعلي' : isQuestion ? 'استفسار' : 'تعليق'}
                              </span>
                              {isHost && (
                                deleteConfirmId === m.id ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      sendWs({ type: 'comment:delete', messageId: m.id });
                                      setDeleteConfirmId(null);
                                    }}
                                    className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold"
                                  >
                                    تأكيد
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setDeleteConfirmId(m.id)}
                                    title="حذف المشاركة من القاعة"
                                    className="text-slate-400 hover:text-rose-600 p-0.5"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          <p className="text-slate-900 whitespace-pre-wrap leading-relaxed font-medium">{m.body}</p>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500 font-mono-num">
                            <span>
                              {m.sent_date || String(m.created_at || '').slice(0, 10)} · {m.sent_time || String(m.created_at || '').slice(11, 16)}
                            </span>
                            <div className="flex items-center gap-2 font-sans">
                              {isHost && (
                                <button
                                  type="button"
                                  onClick={() => sendWs({ type: 'qa:toggle-discussion', messageId: m.id, open: !m.discussion_open })}
                                  className="text-blue-700 font-semibold hover:underline inline-flex items-center gap-0.5"
                                >
                                  {m.discussion_open ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                                  <span>{m.discussion_open ? 'إغلاق النقاش' : 'فتح النقاش'}</span>
                                </button>
                              )}
                              {isQuestion && !isHostPrompt && (
                                <span className={m.is_answered ? 'text-emerald-700 font-bold' : 'text-amber-700 font-semibold'}>
                                  {m.is_answered ? 'تمت الإجابة' : 'بانتظار الرد'}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Host single summary answer (on trainee questions) */}
                          {m.is_answered && m.answer_text && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-2 text-slate-900">
                              <p className="font-bold text-[11px] text-emerald-900">رد {m.answered_by || 'المحاضر'}:</p>
                              <p className="mt-0.5 leading-relaxed">{m.answer_text}</p>
                            </div>
                          )}

                          {/* Member & Host Threaded Answers List */}
                          {answers.length > 0 && (
                            <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
                              <p className="text-[11px] font-bold text-slate-600">إجابات ومناقشات المشاركين ({answers.length}):</p>
                              {answers.map((ans) => (
                                <div
                                  key={ans.id}
                                  className={`p-2 rounded-lg border text-[11px] space-y-1 ${
                                    ans.is_correct
                                      ? 'bg-emerald-50 border-emerald-300'
                                      : ans.is_featured
                                        ? 'bg-amber-50 border-amber-300'
                                        : 'bg-white border-slate-200'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-bold text-[#0a192f]">
                                      {ans.sender_name}
                                      {ans.sender_role !== 'trainee' ? ' · المحاضر' : ''}
                                      {ans.participant_identifier ? (
                                        <span className="ms-1 font-mono-num text-[10px] text-slate-500">({ans.participant_identifier})</span>
                                      ) : null}
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {Boolean(ans.is_correct) && (
                                        <span className="text-emerald-700 font-bold inline-flex items-center gap-0.5">
                                          <CheckCircle2 className="w-3 h-3" /> صحيحة
                                        </span>
                                      )}
                                      {Boolean(ans.is_featured) && (
                                        <span className="text-amber-700 font-bold inline-flex items-center gap-0.5">
                                          <Sparkles className="w-3 h-3" /> مميزة
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <p className="text-slate-800 whitespace-pre-wrap leading-relaxed">{ans.body}</p>

                                  {ans.host_reply && (
                                    <div className="bg-blue-50 border border-blue-200 rounded p-1.5 text-slate-900">
                                      <span className="font-bold text-[#0a192f]">تعقيب {ans.host_reply_by || 'المحاضر'}: </span>
                                      <span>{ans.host_reply}</span>
                                    </div>
                                  )}

                                  {isHost && (
                                    <div className="pt-1 space-y-1.5">
                                      <div className="flex flex-wrap gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            sendWs({
                                              type: 'qa:mark-answer',
                                              answerId: ans.id,
                                              field: 'is_correct',
                                              value: !ans.is_correct
                                            })
                                          }
                                          className={`px-2 py-0.5 rounded border text-[10px] font-bold inline-flex items-center gap-1 ${
                                            ans.is_correct
                                              ? 'bg-emerald-600 border-emerald-600 text-white'
                                              : 'bg-white border-slate-300 text-slate-700'
                                          }`}
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          {ans.is_correct ? 'إلغاء الصحيحة' : 'اعتماد كصحيحة'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            sendWs({
                                              type: 'qa:mark-answer',
                                              answerId: ans.id,
                                              field: 'is_featured',
                                              value: !ans.is_featured
                                            })
                                          }
                                          className={`px-2 py-0.5 rounded border text-[10px] font-bold inline-flex items-center gap-1 ${
                                            ans.is_featured
                                              ? 'bg-[#c89b3c] border-[#c89b3c] text-slate-950'
                                              : 'bg-white border-slate-300 text-slate-700'
                                          }`}
                                        >
                                          <Award className="w-3 h-3" />
                                          {ans.is_featured ? 'إزالة التمييز' : 'إجابة مميزة'}
                                        </button>
                                      </div>

                                      <div className="flex gap-1">
                                        <input
                                          type="text"
                                          placeholder="رد المحاضر على هذه الإجابة..."
                                          value={hostAnswerReplyDrafts[ans.id] || ''}
                                          onChange={(e) =>
                                            setHostAnswerReplyDrafts((p) => ({ ...p, [ans.id]: e.target.value }))
                                          }
                                          className="flex-1 px-2 py-1 border border-slate-200 rounded bg-white text-[11px]"
                                        />
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const txt = (hostAnswerReplyDrafts[ans.id] || '').trim();
                                            if (!txt) return;
                                            sendWs({ type: 'qa:reply-answer', answerId: ans.id, replyText: txt });
                                            setHostAnswerReplyDrafts((p) => ({ ...p, [ans.id]: '' }));
                                          }}
                                          className="px-2 py-1 rounded bg-[#0a192f] text-white font-bold text-[10px]"
                                        >
                                          رد
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Member Answer / Discussion Input on Questions */}
                          {canReplyThread && (
                            <div className="flex gap-1.5 pt-1">
                              <input
                                type="text"
                                placeholder={isHostPrompt ? 'اكتب إجابتك على سؤال المحاضر...' : 'أضف إجابة أو مشاركة بالناقش...'}
                                value={memberReplyDrafts[m.id] || ''}
                                onChange={(e) => setMemberReplyDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                                className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:border-blue-700"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const txt = (memberReplyDrafts[m.id] || '').trim();
                                  if (!txt) return;
                                  sendWs({ type: 'qa:answer-submit', messageId: m.id, body: txt });
                                  setMemberReplyDrafts((p) => ({ ...p, [m.id]: '' }));
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold text-[11px]"
                              >
                                إرسال
                              </button>
                            </div>
                          )}

                          {/* Quick Host direct answer box for trainee inquiry */}
                          {isHost && isQuestion && !isHostPrompt && !m.is_answered && (
                            <div className="flex gap-1.5 pt-1">
                              <input
                                type="text"
                                placeholder="تثبيت إجابة رسمية للسؤال..."
                                value={answerDrafts[m.id] || ''}
                                onChange={(e) => setAnswerDrafts((p) => ({ ...p, [m.id]: e.target.value }))}
                                className="flex-1 px-2.5 py-1.5 border border-slate-200 rounded-lg text-xs bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const ans = (answerDrafts[m.id] || '').trim();
                                  if (!ans) return;
                                  sendWs({ type: 'qa:answer', messageId: m.id, answerText: ans });
                                  setAnswerDrafts((p) => ({ ...p, [m.id]: '' }));
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-[#0a192f] text-white font-semibold"
                              >
                                اعتماد
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Single Unified Q&A & Chat Composer */}
                <form onSubmit={handleSendUnifiedComment} className="p-3 border-t border-slate-200 space-y-2 bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label htmlFor="unified-comment-input" className="font-bold text-[#0a192f]">
                      {commentMode === 'host_prompt' ? 'طرح سؤال للأعضاء' : 'مشاركة مباشرة'}
                    </label>
                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCommentMode('comment')}
                        className={`px-2 py-0.5 rounded-md font-bold ${
                          commentMode === 'comment' ? 'bg-[#0a192f] text-white' : 'text-slate-600'
                        }`}
                      >
                        تعليق
                      </button>
                      <button
                        type="button"
                        onClick={() => setCommentMode('question')}
                        className={`px-2 py-0.5 rounded-md font-bold ${
                          commentMode === 'question' ? 'bg-blue-700 text-white' : 'text-slate-600'
                        }`}
                      >
                        سؤال
                      </button>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => setCommentMode('host_prompt')}
                          className={`px-2 py-0.5 rounded-md font-bold ${
                            commentMode === 'host_prompt' ? 'bg-[#c89b3c] text-slate-950' : 'text-slate-600'
                          }`}
                        >
                          سؤال تفاعلي
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <input
                      ref={commentInputRef}
                      id="unified-comment-input"
                      type="text"
                      placeholder={
                        commentMode === 'host_prompt'
                          ? 'اكتب سؤالاً تفاعلياً يظهر لجميع الأعضاء...'
                          : commentMode === 'question'
                            ? 'اكتب سؤالك للمحاضر...'
                            : 'اكتب تعليقك أو مشاركتك...'
                      }
                      value={commentInput}
                      onChange={(e) => setCommentInput(e.target.value)}
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl bg-white focus:outline-none focus:border-blue-700"
                    />
                    <button
                      type="submit"
                      disabled={!commentInput.trim() || sendingComment}
                      className="px-3.5 py-2 rounded-xl bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-40 inline-flex items-center justify-center"
                      aria-label="إرسال"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </form>
              </>
            ) : drawerTab === 'peers' ? (
              <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
                {isHost && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-[#0a192f]">صلاحيات القاعة (تحكم فوري)</p>
                      <div className="flex flex-wrap gap-1.5">
                        {raisedHands.length > 0 && (
                          <button
                            type="button"
                            onClick={() => sendWs({ type: 'host:lower-hand', targetPeerId: 'all' })}
                            className="px-2 py-1 rounded-lg bg-amber-100 text-amber-900 text-[11px] font-bold"
                          >
                            إنزال الأيدي
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'host:allow-all-mics' })}
                          className="px-2 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-bold"
                        >
                          السماح للجميع
                        </button>
                        <button
                          type="button"
                          onClick={() => sendWs({ type: 'host:mute-all', restrictAll: false })}
                          className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                        >
                          كتم الجميع
                        </button>
                      </div>
                    </div>
                    {[
                      { key: 'allow_trainee_mic', label: 'السماح للمتدربين بفتح الميكروفون' },
                      { key: 'allow_trainee_camera', label: 'السماح للمتدربين بفتح الكاميرا' },
                      { key: 'allow_trainee_screenshare', label: 'السماح للمتدربين بمشاركة الشاشة' },
                      { key: 'allow_chat', label: 'تفعيل التعليقات والدردشة' },
                      { key: 'allow_qa', label: 'تفعيل طرح الأسئلة والمناقشة' }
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

                {raisedHands.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 text-xs">
                    <p className="font-bold text-amber-900 flex items-center gap-1.5">
                      <Hand className="w-3.5 h-3.5" />
                      <span>قائمة الأيدي المرفوعة ({raisedHands.length})</span>
                    </p>
                    {raisedHands.map((p) => (
                      <div key={`hand_${p.peerId}`} className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-slate-900 truncate">
                          {p.name} <span className="font-mono-num text-[11px] text-slate-500">({p.identifier})</span>
                        </span>
                        {isHost && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'host:unmute-peer', targetPeerId: p.peerId })}
                              className="px-2 py-0.5 rounded bg-blue-700 text-white font-semibold text-[11px]"
                            >
                              السماح بالتحدث
                            </button>
                            <button
                              type="button"
                              onClick={() => sendWs({ type: 'host:lower-hand', targetPeerId: p.peerId })}
                              className="px-2 py-0.5 rounded bg-white border border-amber-300 text-amber-900 font-semibold text-[11px]"
                            >
                              إنزال اليد
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <div className="divide-y divide-slate-100">
                  {peers.map((p) => {
                    const isSelf = p.peerId === selfPeerId;
                    const isTraineePeer = p.role === 'trainee';
                    return (
                      <div key={p.peerId} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full shrink-0 ${p.micOn ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                            <span className="truncate">
                              {p.name} {isSelf ? '(أنت)' : ''}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {isTraineePeer ? `عضو متدرب · ${p.identifier}` : `محاضر / إدارة · ${p.identifier}`}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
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
                          {isHost && !isSelf && isTraineePeer && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  sendWs({
                                    type: p.micOn || !p.mutedByHost ? 'host:mute-peer' : 'host:unmute-peer',
                                    targetPeerId: p.peerId
                                  })
                                }
                                className={`px-2 py-1 rounded text-[11px] font-semibold ${
                                  p.mutedByHost || !permissions.allow_trainee_mic
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {p.mutedByHost || !permissions.allow_trainee_mic ? 'سماح بالتحدث' : 'كتم'}
                              </button>

                              {kickConfirmPeerId === p.peerId ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    sendWs({ type: 'host:kick-peer', targetPeerId: p.peerId });
                                    setKickConfirmPeerId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold"
                                >
                                  تأكيد الإخراج
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setKickConfirmPeerId(p.peerId)}
                                  title="إخراج من الجلسة"
                                  className="p-1.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700"
                                >
                                  <UserX className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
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
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-blue-700 font-bold inline-flex items-center gap-1 shrink-0"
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
      <footer className="bg-[#0a192f] border-t border-slate-800 px-2.5 sm:px-4 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-center gap-1.5 sm:gap-2.5 shrink-0 sticky bottom-0 z-20">
        <button
          type="button"
          onClick={toggleMic}
          className={`px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            micOn ? 'bg-blue-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4 text-rose-300" />}
          <span className="hidden sm:inline">{micOn ? 'إيقاف الصوت' : 'تشغيل الصوت'}</span>
        </button>

        <button
          type="button"
          onClick={toggleCam}
          className={`px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            camOn ? 'bg-blue-600 text-white' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {camOn ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4 text-rose-300" />}
          <span className="hidden sm:inline">{camOn ? 'إيقاف الكاميرا' : 'تشغيل الكاميرا'}</span>
        </button>

        <button
          type="button"
          onClick={toggleScreenShare}
          disabled={!canShareScreen || !canDisplayCapture}
          title={
            !canDisplayCapture
              ? 'مشاركة الشاشة غير مدعومة في هذا المتصفح أو الجهاز'
              : !canShareScreen
                ? 'مشاركة الشاشة متاحة للمحاضر أو بتفعيل الإدارة'
                : 'مشاركة الشاشة'
          }
          className={`px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors disabled:opacity-40 ${
            screenSharing ? 'bg-[#c89b3c] text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          {screenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4 text-[#e6c473]" />}
          <span className="hidden sm:inline">{screenSharing ? 'إيقاف المشاركة' : 'مشاركة الشاشة'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !handRaised;
            setHandRaised(next);
            sendWs({ type: 'hand:toggle', handRaised: next });
          }}
          className={`px-3 sm:px-3.5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
            handRaised ? 'bg-[#c89b3c] text-slate-950' : 'bg-white/10 hover:bg-white/20 text-white'
          }`}
        >
          <Hand className="w-4 h-4" />
          <span className="hidden sm:inline">{handRaised ? 'خفض اليد' : 'رفع اليد'}</span>
        </button>

        {/* Reactions Popover: 👏 👍 ❤️ 😂 */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            className="px-3 sm:px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold"
          >
            👏 <span className="hidden sm:inline">تفاعل</span>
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
                  className="w-9 h-9 rounded-xl hover:bg-slate-100 text-lg flex items-center justify-center"
                >
                  {em}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setDrawerTab('comments');
            setMobileDrawerOpen(true);
          }}
          className="lg:hidden px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 relative"
        >
          <MessageSquare className="w-4 h-4 text-[#e6c473]" />
          <span>الأسئلة</span>
          {unreadBadgeCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-[#c89b3c] text-slate-950 text-[10px] font-bold font-mono-num">
              {unreadBadgeCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={handleLeaveRoom}
          className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
        >
          <PhoneOff className="w-4 h-4" />
          <span className="hidden sm:inline">مغادرة القاعة</span>
        </button>

        {isHost && (
          <button
            type="button"
            onClick={() => setConfirmEndMeeting(true)}
            className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-[#c89b3c] hover:bg-[#b5892e] text-slate-950 text-xs font-bold"
          >
            إنهاء للجميع
          </button>
        )}
      </footer>
    </div>
  );
};
