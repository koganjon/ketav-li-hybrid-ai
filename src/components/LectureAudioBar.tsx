import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Mic,
  Pause,
  Play,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { AudioTranscriptSegment, PageAudioRecording, PersistedStroke } from '../types';
import {
  deleteAudioRecordingBlob,
  formatAudioTimestamp,
  getStrokeTimelineMarkers,
  loadAudioRecordingBlob,
  saveAudioRecordingBlob,
} from '../engine/audioInkSync';
import { useLanguage } from '../i18n/LanguageContext';

export interface ActiveRecordingSession {
  recordingId: string;
  startedAtMs: number;
  originPageId?: string;
}

export interface AudioPlaybackState {
  recordingId: string;
  currentTimeMs: number;
  isPlaying: boolean;
}

interface LectureAudioBarProps {
  pageId: string;
  recordings: PageAudioRecording[];
  strokes: PersistedStroke[];
  audioSeekMode: boolean;
  onToggleAudioSeekMode: () => void;
  seekRequest?: { recordingId: string; offsetMs: number; nonce: number } | null;
  onRecordingSessionChange: (session: ActiveRecordingSession | null) => void;
  onPlaybackChange: (state: AudioPlaybackState | null) => void;
  onSaveRecording: (recording: PageAudioRecording, targetPageId?: string) => void;
  onDeleteRecording: (recordingId: string) => void;
  onSummarizeWithInk?: (
    recordingTitle: string,
    durationLabel: string,
    fullTranscript?: string,
  ) => void;
  onClose?: () => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5, 2] as const;

export function LectureAudioBar({
  pageId,
  recordings,
  strokes,
  audioSeekMode,
  onToggleAudioSeekMode,
  seekRequest,
  onRecordingSessionChange,
  onPlaybackChange,
  onSaveRecording,
  onDeleteRecording,
  onSummarizeWithInk,
  onClose,
}: LectureAudioBarProps) {
  const { dir, lang, t } = useLanguage();

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordElapsedMs, setRecordElapsedMs] = useState(0);
  const [liveCaption, setLiveCaption] = useState<string>('');
  const [showTranscriptDrawer, setShowTranscriptDrawer] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const speechRecRef = useRef<{ stop: () => void } | null>(null);
  const transcriptSegmentsRef = useRef<AudioTranscriptSegment[]>([]);
  const chunksRef = useRef<Blob[]>([]);
  const activeRecSessionRef = useRef<ActiveRecordingSession | null>(null);

  // Playback state
  const [selectedRecId, setSelectedRecId] = useState<string | null>(
    recordings[recordings.length - 1]?.id ?? null,
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [playbackRateIdx, setPlaybackRateIdx] = useState(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  // Keep selected recording valid when switching pages or deleting
  useEffect(() => {
    if (recordings.length === 0) {
      setSelectedRecId(null);
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setDurationMs(0);
      onPlaybackChange(null);
      return;
    }
    if (!selectedRecId || !recordings.some((r) => r.id === selectedRecId)) {
      const latest = recordings[recordings.length - 1];
      setSelectedRecId(latest.id);
      setDurationMs(latest.durationMs);
      setCurrentTimeMs(0);
      setIsPlaying(false);
    }
  }, [pageId, recordings, selectedRecId, onPlaybackChange]);

  // Recording timer
  useEffect(() => {
    if (!isRecording) return;
    const id = window.setInterval(() => {
      const sess = activeRecSessionRef.current;
      if (sess) {
        setRecordElapsedMs(Date.now() - sess.startedAtMs);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Cleanup recorder & object URL on unmount
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      onRecordingSessionChange(null);
      onPlaybackChange(null);
    };
  }, [onRecordingSessionChange, onPlaybackChange]);

  // Load selected audio blob from IndexedDB into hidden <audio> element
  useEffect(() => {
    let cancelled = false;
    const rec = recordings.find((r) => r.id === selectedRecId);
    if (!rec) {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current.removeAttribute('src');
      }
      setIsPlaying(false);
      setCurrentTimeMs(0);
      setDurationMs(0);
      return;
    }

    setDurationMs(rec.durationMs);

    void loadAudioRecordingBlob(rec.id).then((blob) => {
      if (cancelled) return;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (!blob) {
        setErrorMsg(
          t(
            'קובץ ההקלטה לא נמצא בזיכרון המקומי של מכשיר זה.',
            'Recording audio file was not found in this device’s local storage.',
          ),
        );
        return;
      }
      setErrorMsg(null);
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      if (audioElRef.current) {
        audioElRef.current.src = url;
        audioElRef.current.playbackRate = SPEED_OPTIONS[playbackRateIdx];
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedRecId, recordings, playbackRateIdx, t]);

  // Handle tap-on-ink seek requests from DrawingCanvas
  useEffect(() => {
    if (!seekRequest) return;
    const { recordingId, offsetMs } = seekRequest;
    const targetRec = recordings.find((r) => r.id === recordingId);
    if (!targetRec) return;

    const performSeekAndPlay = () => {
      const el = audioElRef.current;
      if (!el) return;
      const targetSec = Math.max(0, offsetMs / 1000);
      try {
        el.currentTime = targetSec;
      } catch {
        // ignore if metadata not yet loaded
      }
      setCurrentTimeMs(offsetMs);
      void el.play().then(
        () => {
          setIsPlaying(true);
          onPlaybackChange({ recordingId, currentTimeMs: offsetMs, isPlaying: true });
        },
        () => {
          // autoplay blocked fallback: keep seek position ready
          onPlaybackChange({ recordingId, currentTimeMs: offsetMs, isPlaying: false });
        },
      );
    };

    if (selectedRecId !== recordingId) {
      setSelectedRecId(recordingId);
      const timer = window.setTimeout(performSeekAndPlay, 180);
      return () => window.clearTimeout(timer);
    }

    performSeekAndPlay();
  }, [seekRequest, recordings, selectedRecId, onPlaybackChange]);

  const startRecording = async () => {
    setErrorMsg(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setErrorMsg(
        t(
          'הקלטת אודיו אינה נתמכת בדפדפן זה.',
          'Audio recording is not supported in this browser.',
        ),
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      const recordingId = `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const startedAtMs = Date.now();
      const originPageId = pageId;
      const session: ActiveRecordingSession = { recordingId, startedAtMs, originPageId };
      activeRecSessionRef.current = session;
      chunksRef.current = [];
      transcriptSegmentsRef.current = [];
      setLiveCaption('');

      // Start $0 parallel browser SpeechRecognition for timestamped Lecture Time-Machine captions
      const SpeechRec =
        (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

      if (SpeechRec) {
        try {
          const rec = new SpeechRec() as {
            lang: string;
            continuous: boolean;
            interimResults: boolean;
            onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
            onerror: () => void;
            onend: () => void;
            start: () => void;
            stop: () => void;
          };
          rec.lang = lang === 'en' ? 'en-US' : 'he-IL';
          rec.continuous = true;
          rec.interimResults = true;
          rec.onresult = (event) => {
            const latest = event.results[event.results.length - 1];
            if (!latest) return;
            const spoken = latest[0]?.transcript?.trim();
            if (!spoken) return;
            setLiveCaption(spoken);
            if (latest.isFinal) {
              const offsetMs = Math.max(0, Date.now() - startedAtMs);
              transcriptSegmentsRef.current.push({ offsetMs, text: spoken });
            }
          };
          rec.onerror = () => {};
          rec.onend = () => {
            if (activeRecSessionRef.current?.recordingId === recordingId) {
              try {
                rec.start();
              } catch {
                // ignore restart race
              }
            }
          };
          rec.start();
          speechRecRef.current = rec;
        } catch {
          speechRecRef.current = null;
        }
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const elapsed = Math.max(1000, Date.now() - startedAtMs);
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        try {
          speechRecRef.current?.stop();
        } catch {
          // ignore
        }
        speechRecRef.current = null;
        stream.getTracks().forEach((tr) => tr.stop());
        mediaStreamRef.current = null;
        mediaRecorderRef.current = null;
        activeRecSessionRef.current = null;
        setIsRecording(false);
        setLiveCaption('');
        onRecordingSessionChange(null);

        if (blob.size > 0) {
          await saveAudioRecordingBlob(recordingId, blob);
          const segments = [...transcriptSegmentsRef.current];
          const fullTranscript = segments.map((s) => s.text).join(' ').trim();
          const recNum = recordings.length + 1;
          const newRec: PageAudioRecording = {
            id: recordingId,
            title: t(`הקלטת הרצאה #${recNum}`, `Lecture Recording #${recNum}`),
            createdAt: startedAtMs,
            durationMs: elapsed,
            mimeType,
            transcriptSegments: segments.length > 0 ? segments : undefined,
            fullTranscript: fullTranscript || undefined,
          };
          onSaveRecording(newRec, originPageId);
          setSelectedRecId(recordingId);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
      setRecordElapsedMs(0);
      onRecordingSessionChange(session);
    } catch {
      setErrorMsg(
        t(
          'נדרשת הרשאת מיקרופון כדי להקליט הרצאה ולסנכרן לכתב היד.',
          'Microphone permission is required to record lectures and sync to ink.',
        ),
      );
    }
  };

  const stopRecording = () => {
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    speechRecRef.current = null;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      setIsRecording(false);
      activeRecSessionRef.current = null;
      onRecordingSessionChange(null);
    }
  };

  const togglePlayPause = () => {
    const el = audioElRef.current;
    if (!el || !selectedRecId) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      onPlaybackChange({ recordingId: selectedRecId, currentTimeMs, isPlaying: false });
    } else {
      void el.play().then(
        () => {
          setIsPlaying(true);
          onPlaybackChange({ recordingId: selectedRecId, currentTimeMs, isPlaying: true });
        },
        () => {
          setErrorMsg(t('לא ניתן להפעיל את ההקלטה כרגע.', 'Could not play this recording right now.'));
        },
      );
    }
  };

  const handleScrub = (nextMs: number) => {
    setCurrentTimeMs(nextMs);
    if (audioElRef.current) {
      audioElRef.current.currentTime = nextMs / 1000;
    }
    if (selectedRecId) {
      onPlaybackChange({ recordingId: selectedRecId, currentTimeMs: nextMs, isPlaying });
    }
  };

  const handleDeleteCurrent = async () => {
    if (!selectedRecId) return;
    if (audioElRef.current) audioElRef.current.pause();
    setIsPlaying(false);
    await deleteAudioRecordingBlob(selectedRecId);
    onDeleteRecording(selectedRecId);
    onPlaybackChange(null);
  };

  const selectedRecording = recordings.find((r) => r.id === selectedRecId) || null;
  const effectiveDurationMs = Math.max(1000, durationMs || selectedRecording?.durationMs || 1000);

  const syncedStrokeCount = useMemo(() => {
    if (!selectedRecId) return 0;
    return strokes.filter((s) => s.audioRecordingId === selectedRecId).length;
  }, [strokes, selectedRecId]);

  const timelineMarkers = useMemo(() => {
    if (!selectedRecId) return [];
    return getStrokeTimelineMarkers(strokes, selectedRecId, effectiveDurationMs);
  }, [strokes, selectedRecId, effectiveDurationMs]);

  const activeTranscriptSegment = useMemo(() => {
    const segs = selectedRecording?.transcriptSegments;
    if (!segs || segs.length === 0) return null;
    let current = segs[0];
    for (const seg of segs) {
      if (seg.offsetMs <= currentTimeMs + 800) {
        current = seg;
      } else {
        break;
      }
    }
    return current;
  }, [selectedRecording?.transcriptSegments, currentTimeMs]);

  return (
    <div
      dir={dir}
      onClick={(e) => e.stopPropagation()}
      className="no-print w-full max-w-[818px] mx-auto mb-3 rounded-2xl bg-[#FCFBF7] dark:bg-[#11201B] border border-[#DFD8CA] dark:border-[#243D33] shadow-sm px-3.5 py-2.5 space-y-2"
    >
      <audio
        ref={audioElRef}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setDurationMs(Math.round(d * 1000));
          }
        }}
        onTimeUpdate={(e) => {
          const ms = Math.round(e.currentTarget.currentTime * 1000);
          setCurrentTimeMs(ms);
          if (selectedRecId) {
            onPlaybackChange({ recordingId: selectedRecId, currentTimeMs: ms, isPlaying: !e.currentTarget.paused });
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
          if (selectedRecId) {
            onPlaybackChange({ recordingId: selectedRecId, currentTimeMs: 0, isPlaying: false });
          }
        }}
      />

      {/* Top Row: Record Control + Player Controls + Ink-to-Audio Seek Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isRecording ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>{t('עצור הקלטה', 'Stop')}</span>
              <span className="font-mono-num tabular-nums ms-1">
                {formatAudioTimestamp(recordElapsedMs)}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startRecording()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#093626] hover:bg-[#0D4A35] dark:bg-[#A3E635] dark:hover:bg-[#BEF264] text-white dark:text-[#093626] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-3.5 h-3.5 text-[#A3E635] dark:text-[#093626]" />
              <span>{t('הקלט הרצאה (שמע + תמלול לדיו)', 'Record Lecture (Audio + Transcript Sync)')}</span>
            </button>
          )}

          {isRecording && (
            <span className="text-[11px] font-medium text-red-700 dark:text-red-300 truncate max-w-[340px]">
              {liveCaption
                ? `🎙️ "${liveCaption}"`
                : t(
                    'כל קו שתכתוב עכשיו מסתנכרן לשניית ההקלטה ולתמלול החי',
                    'Every stroke is auto-synced to audio & live transcript',
                  )}
            </span>
          )}

          {!isRecording && recordings.length > 0 && (
            <select
              value={selectedRecId || ''}
              onChange={(e) => {
                setSelectedRecId(e.target.value);
                setIsPlaying(false);
                setCurrentTimeMs(0);
              }}
              aria-label={t('בחר הקלטת הרצאה', 'Select lecture recording')}
              className="text-xs font-semibold bg-white dark:bg-[#152721] border border-[#DFD8CA] dark:border-[#2A453B] text-[#112A20] dark:text-[#EAF3EE] rounded-lg px-2 py-1 max-w-[190px] truncate"
            >
              {recordings.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {rec.title} ({formatAudioTimestamp(rec.durationMs)})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedRecording && !isRecording && (
            <>
              <button
                type="button"
                onClick={onToggleAudioSeekMode}
                title={t(
                  'לחץ על כל מילה שכתבת בזמן ההרצאה כדי לקפוץ ישירות לשנייה שבה המרצה הסביר אותה',
                  'Tap any stroke written during the lecture to jump straight to that second',
                )}
                aria-pressed={audioSeekMode}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                  audioSeekMode
                    ? 'bg-[#ECFCCB] dark:bg-[#234427] border-[#84CC16] text-[#093626] dark:text-[#BEF264]'
                    : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#2A453B] text-[#364A40] dark:text-[#C4D6CD] hover:bg-[#F4F1EA] dark:hover:bg-[#1C332B]'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>{t('לחץ על דיו לקפיצה', 'Tap Ink to Seek')}</span>
              </button>

              {selectedRecording.transcriptSegments && selectedRecording.transcriptSegments.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowTranscriptDrawer((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    showTranscriptDrawer
                      ? 'bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] border-[#093626]'
                      : 'bg-white dark:bg-[#152721] border-[#DFD8CA] dark:border-[#2A453B] text-[#364A40] dark:text-[#C4D6CD]'
                  }`}
                >
                  {t(`תמלול (${selectedRecording.transcriptSegments.length})`, `Transcript (${selectedRecording.transcriptSegments.length})`)}
                </button>
              )}

              {onSummarizeWithInk && (
                <button
                  type="button"
                  onClick={() =>
                    onSummarizeWithInk(
                      selectedRecording.title,
                      formatAudioTimestamp(effectiveDurationMs),
                      selectedRecording.fullTranscript,
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#F1F6EB] hover:bg-[#E4EEDC] dark:bg-[#193529] dark:hover:bg-[#214535] border border-[#CFE0C9] dark:border-[#34614A] text-xs font-semibold text-[#093626] dark:text-[#ECFDF5] cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  <span className="hidden sm:inline">{t('השלם פערים עם Ink', 'Fill Gaps with Ink')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleDeleteCurrent()}
                title={t('מחק הקלטה זו', 'Delete this recording')}
                className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {onClose && !isRecording && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('הסתר סרגל הקלטה', 'Hide audio bar')}
              className="p-1.5 rounded-lg text-[#6B7280] dark:text-[#9AB1A6] hover:bg-[#EFECE3] dark:hover:bg-[#1A3028] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Player Scrubber Row (when a recording is available and not actively recording) */}
      {selectedRecording && !isRecording && (
        <div className="flex items-center gap-2.5 pt-1 border-t border-[#EAE5D9] dark:border-[#20362D]">
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? t('השהה', 'Pause') : t('נגן', 'Play')}
            className="w-8 h-8 rounded-full bg-[#093626] dark:bg-[#A3E635] text-white dark:text-[#093626] flex items-center justify-center shrink-0 cursor-pointer hover:opacity-90"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ms-0.5" />}
          </button>

          <span className="text-[11px] font-mono-num tabular-nums text-[#364A40] dark:text-[#C4D6CD] w-10 shrink-0">
            {formatAudioTimestamp(currentTimeMs)}
          </span>

          {/* Scrubber with Ink Sync Tick Marks */}
          <div className="relative flex-1 flex items-center h-6">
            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-[#E6E0D2] dark:bg-[#1E352B] overflow-hidden pointer-events-none">
              <div
                className="h-full bg-[#65A30D] dark:bg-[#A3E635]"
                style={{
                  width: `${Math.min(100, (currentTimeMs / effectiveDurationMs) * 100)}%`,
                }}
              />
            </div>
            {timelineMarkers.map((pos, idx) => (
              <span
                key={idx}
                style={{ left: `${pos * 100}%` }}
                className="absolute top-1/2 -translate-y-1/2 w-1 h-3 rounded-full bg-[#093626]/55 dark:bg-[#A3E635]/70 pointer-events-none"
                title={t('קו דיו מסונכרן', 'Synced ink stroke')}
              />
            ))}
            <input
              type="range"
              min={0}
              max={effectiveDurationMs}
              step={200}
              value={Math.min(effectiveDurationMs, currentTimeMs)}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label={t('ציר זמן הקלטה', 'Recording timeline')}
              className="relative z-10 w-full opacity-0 cursor-pointer h-6"
            />
          </div>

          <span className="text-[11px] font-mono-num tabular-nums text-[#6B7280] dark:text-[#8CA89B] w-10 shrink-0 text-end">
            {formatAudioTimestamp(effectiveDurationMs)}
          </span>

          <button
            type="button"
            onClick={() => {
              const nextIdx = (playbackRateIdx + 1) % SPEED_OPTIONS.length;
              setPlaybackRateIdx(nextIdx);
              if (audioElRef.current) {
                audioElRef.current.playbackRate = SPEED_OPTIONS[nextIdx];
              }
            }}
            className="px-2 py-0.5 rounded-lg bg-[#EFECE3] dark:bg-[#1A3028] text-[11px] font-mono-num font-bold text-[#093626] dark:text-[#ECFDF5] cursor-pointer shrink-0"
          >
            {SPEED_OPTIONS[playbackRateIdx]}x
          </button>

          <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-[#586A61] dark:text-[#8CA89B] shrink-0">
            <Volume2 className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
            <span className="font-mono-num">{syncedStrokeCount}</span>
            <span>{t('קווים מסונכרנים', 'synced strokes')}</span>
          </span>
        </div>
      )}

      {/* Time-Machine Synced Spoken Caption Strip */}
      {selectedRecording && !isRecording && activeTranscriptSegment && (
        <div className="rounded-xl bg-[#F4F8ED] dark:bg-[#162B22] border border-[#D4E6BC] dark:border-[#2B4E3D] px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
          <div className="min-w-0 truncate text-[#0B2A1E] dark:text-[#ECFDF5]">
            <span className="font-mono-num font-bold text-[#4D7C0F] dark:text-[#A3E635] me-1.5">
              [{formatAudioTimestamp(activeTranscriptSegment.offsetMs)}]
            </span>
            <span>“{activeTranscriptSegment.text}”</span>
          </div>
        </div>
      )}

      {/* Expandable Clickable Full Transcript Timeline */}
      {selectedRecording && !isRecording && showTranscriptDrawer && selectedRecording.transcriptSegments && (
        <div className="max-h-36 overflow-y-auto rounded-xl bg-white dark:bg-[#0D1A15] border border-[#DFD8CA] dark:border-[#243D33] p-2 space-y-1">
          {selectedRecording.transcriptSegments.map((seg, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleScrub(seg.offsetMs)}
              className={`w-full text-start px-2 py-1 rounded-lg text-xs flex items-start gap-2 cursor-pointer transition-colors ${
                activeTranscriptSegment === seg
                  ? 'bg-[#ECFCCB] dark:bg-[#1E3B2E] text-[#093626] dark:text-[#ECFDF5] font-semibold'
                  : 'hover:bg-[#F5F2EA] dark:hover:bg-[#152721] text-[#364A40] dark:text-[#C4D6CD]'
              }`}
            >
              <span className="font-mono-num text-[10px] font-bold text-[#4D7C0F] dark:text-[#A3E635] shrink-0 pt-0.5">
                {formatAudioTimestamp(seg.offsetMs)}
              </span>
              <span className="leading-snug">{seg.text}</span>
            </button>
          ))}
        </div>
      )}

      {errorMsg && (
        <p className="text-[11px] font-medium text-red-700 dark:text-red-300">{errorMsg}</p>
      )}
    </div>
  );
}
