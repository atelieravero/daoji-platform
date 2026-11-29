'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AudioTrack } from '@/lib/media-utils';

const STORAGE_KEY = 'daoji_audio_player_v1';
const PLAYBACK_RATES = [1, 1.25, 1.5] as const;

interface PersistedAudioState {
  queue: AudioTrack[];
  currentIndex: number;
  playbackRate: number;
  positions: Record<string, number>;
}

interface PendingSeek {
  trackId: string;
  seconds: number;
  autoplay: boolean;
}

interface AudioPlayerContextValue {
  queue: AudioTrack[];
  currentIndex: number;
  currentTrack: AudioTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  isQueueOpen: boolean;
  setQueueOpen: (open: boolean) => void;
  playNow: (track: AudioTrack, startSeconds?: number) => void;
  playAt: (track: AudioTrack, startSeconds?: number) => void;
  addToQueue: (track: AudioTrack) => { added: boolean; duplicate: boolean };
  playPlaylist: (tracks: AudioTrack[], startIndex?: number) => void;
  addPlaylistToQueue: (tracks: AudioTrack[]) => { addedCount: number };
  togglePlayPause: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  seekRelative: (deltaSeconds: number) => void;
  cyclePlaybackRate: () => void;
  jumpToIndex: (index: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  removeFromQueue: (index: number) => void;
  moveInQueue: (fromIndex: number, toIndex: number) => void;
  clearQueue: () => void;
}

const AudioPlayerContext = createContext<AudioPlayerContextValue | null>(null);

export function useAudioPlayer(): AudioPlayerContextValue {
  const ctx = useContext(AudioPlayerContext);
  if (!ctx) {
    throw new Error('useAudioPlayer must be used within an AudioPlayerProvider');
  }
  return ctx;
}

export function useOptionalAudioPlayer(): AudioPlayerContextValue | null {
  return useContext(AudioPlayerContext);
}

function prunePositions(positions: Record<string, number>): Record<string, number> {
  const entries = Object.entries(positions);
  if (entries.length <= 100) return positions;
  return Object.fromEntries(entries.slice(entries.length - 100));
}

export default function AudioPlayerProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<PendingSeek | null>(null);
  const positionsRef = useRef<Record<string, number>>({});
  const lastSavedAtRef = useRef<number>(0);

  const [hydrated, setHydrated] = useState(false);
  const [queue, setQueue] = useState<AudioTrack[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isQueueOpen, setQueueOpen] = useState(false);

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const queueRef = useRef(queue);
  const currentIndexRef = useRef(currentIndex);
  const currentTrackRef = useRef(currentTrack);
  queueRef.current = queue;
  currentIndexRef.current = currentIndex;
  currentTrackRef.current = currentTrack;

  // Hydrate persisted state from localStorage on mount
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PersistedAudioState>;
        const restoredQueue = Array.isArray(parsed.queue) ? parsed.queue : [];
        const restoredIdx =
          typeof parsed.currentIndex === 'number' &&
          parsed.currentIndex >= 0 &&
          parsed.currentIndex < restoredQueue.length
            ? parsed.currentIndex
            : restoredQueue.length > 0
              ? 0
              : -1;
        const restoredRate = PLAYBACK_RATES.includes(parsed.playbackRate as any)
          ? (parsed.playbackRate as number)
          : 1;
        const restoredPositions =
          parsed.positions && typeof parsed.positions === 'object'
            ? parsed.positions
            : {};

        positionsRef.current = restoredPositions;
        setQueue(restoredQueue);
        setCurrentIndex(restoredIdx);
        setPlaybackRate(restoredRate);

        if (restoredIdx >= 0 && restoredQueue[restoredIdx]) {
          const active = restoredQueue[restoredIdx];
          const savedPos = restoredPositions[active.id] || 0;
          setCurrentTime(savedPos);
          setDuration(active.durationSeconds || 0);
          if (savedPos > 0) {
            pendingSeekRef.current = {
              trackId: active.id,
              seconds: savedPos,
              autoplay: false,
            };
          }
        }
      }
    } catch {
      // Ignore storage errors (private browsing, quota, etc.)
    } finally {
      setHydrated(true);
    }
  }, []);

  const persistState = useCallback(
    (
      nextQueue: AudioTrack[],
      nextIndex: number,
      nextRate: number,
      nextPositions?: Record<string, number>
    ) => {
      try {
        const payload: PersistedAudioState = {
          queue: nextQueue,
          currentIndex: nextIndex,
          playbackRate: nextRate,
          positions: prunePositions(nextPositions ?? positionsRef.current),
        };
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Ignore storage write errors
      }
    },
    []
  );

  // Persist structural state changes after hydration
  useEffect(() => {
    if (!hydrated) return;
    persistState(queue, currentIndex, playbackRate);
  }, [hydrated, queue, currentIndex, playbackRate, persistState]);

  const saveCurrentTrackPosition = useCallback(() => {
    const audio = audioRef.current;
    const active = currentTrackRef.current;
    if (!audio || !active) return;
    if (Number.isFinite(audio.currentTime) && audio.currentTime > 1) {
      positionsRef.current = {
        ...positionsRef.current,
        [active.id]: Math.floor(audio.currentTime),
      };
      persistState(queueRef.current, currentIndexRef.current, audio.playbackRate || 1);
    }
  }, [persistState]);

  const applyPendingSeekAndPlay = useCallback((audio: HTMLAudioElement, track: AudioTrack) => {
    const pending = pendingSeekRef.current;
    if (!pending || pending.trackId !== track.id) return;

    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Infinity;
    const targetSec = Math.min(Math.max(0, pending.seconds), maxDur);

    try {
      audio.currentTime = targetSec;
      setCurrentTime(targetSec);
    } catch {
      // Ignore seek error before metadata ready
    }

    const shouldAutoplay = pending.autoplay;
    pendingSeekRef.current = null;

    if (shouldAutoplay) {
      audio.play().catch(() => {
        setIsPlaying(false);
      });
    }
  }, []);

  // Sync audio element source when active track changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!currentTrack) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      setIsPlaying(false);
      setIsBuffering(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const currentSrc = audio.getAttribute('src');
    if (currentSrc !== currentTrack.audioUrl) {
      setDuration(currentTrack.durationSeconds || 0);
      setCurrentTime(pendingSeekRef.current?.trackId === currentTrack.id ? pendingSeekRef.current.seconds : 0);
      setIsBuffering(Boolean(pendingSeekRef.current?.autoplay));
      audio.src = currentTrack.audioUrl;
      audio.playbackRate = playbackRate;
      audio.load();
    } else if (pendingSeekRef.current?.trackId === currentTrack.id) {
      if (audio.readyState >= 1) {
        applyPendingSeekAndPlay(audio, currentTrack);
      }
    }
  }, [currentTrack, playbackRate, applyPendingSeekAndPlay]);

  // Sync playbackRate onto audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Wire MediaSession API for mobile lock screen & headphone buttons
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!currentTrack) {
      navigator.mediaSession.metadata = null;
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.titleZh || currentTrack.titleEn || 'Dhamma Audio',
        artist: currentTrack.speakerZh || currentTrack.speakerEn || '阿贊耀 Ajahn Yiu',
        album: '道跡禪院 Maggapaṭipadā',
        artwork: currentTrack.coverUrl
          ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
          : [],
      });
    } catch {
      // Ignore MediaMetadata errors on unsupported browsers
    }
  }, [currentTrack]);

  const pause = useCallback(() => {
    const audio = audioRef.current;
    if (audio && !audio.paused) {
      audio.pause();
    }
    setIsPlaying(false);
  }, []);

  const seekTo = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const maxDur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : seconds;
    const clamped = Math.min(Math.max(0, seconds), maxDur);
    audio.currentTime = clamped;
    setCurrentTime(clamped);
    if (currentTrackRef.current) {
      positionsRef.current = {
        ...positionsRef.current,
        [currentTrackRef.current.id]: Math.floor(clamped),
      };
    }
  }, []);

  const seekRelative = useCallback(
    (deltaSeconds: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      seekTo((audio.currentTime || 0) + deltaSeconds);
    },
    [seekTo]
  );

  const togglePlayPause = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrackRef.current) return;
    if (audio.paused) {
      audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  }, []);

  /**
   * Queue-preserving inline/dock play-at-timestamp:
   * 1) Same track active -> seek in place & play
   * 2) Same track elsewhere in queue -> jump to slot, seek & play (no duplicate)
   * 3) Different track in non-empty queue -> save current resume pos, insert right after active, switch & play
   * 4) Empty queue -> load track & play from startSeconds
   */
  const playAt = useCallback(
    (track: AudioTrack, startSeconds = 0) => {
      const seekSec = Math.max(0, Math.floor(startSeconds || 0));
      const q = queueRef.current;
      const idx = currentIndexRef.current;
      const active = idx >= 0 && idx < q.length ? q[idx] : null;
      const audio = audioRef.current;

      // Case 1: Same track is already active
      if (active && active.id === track.id) {
        if (audio && audio.getAttribute('src') === track.audioUrl && audio.readyState >= 1) {
          audio.currentTime = Math.min(
            seekSec,
            Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : seekSec
          );
          setCurrentTime(seekSec);
          audio.play().catch(() => setIsPlaying(false));
        } else {
          pendingSeekRef.current = { trackId: track.id, seconds: seekSec, autoplay: true };
          if (audio) audio.play().catch(() => setIsPlaying(false));
        }
        return;
      }

      // Save current track's resume position before switching
      saveCurrentTrackPosition();

      // Case 2: Same track exists elsewhere in the queue
      const existingIdx = q.findIndex((item) => item.id === track.id);
      if (existingIdx !== -1) {
        pendingSeekRef.current = { trackId: track.id, seconds: seekSec, autoplay: true };
        setCurrentIndex(existingIdx);
        return;
      }

      // Case 3: Non-empty queue with a different active track -> insert immediately after current slot
      if (q.length > 0 && idx >= 0) {
        const insertAt = idx + 1;
        const nextQueue = [...q.slice(0, insertAt), track, ...q.slice(insertAt)];
        pendingSeekRef.current = { trackId: track.id, seconds: seekSec, autoplay: true };
        setQueue(nextQueue);
        setCurrentIndex(insertAt);
        return;
      }

      // Case 4: Queue is empty
      pendingSeekRef.current = { trackId: track.id, seconds: seekSec, autoplay: true };
      setQueue([track]);
      setCurrentIndex(0);
    },
    [saveCurrentTrackPosition]
  );

  const playNow = useCallback(
    (track: AudioTrack, startSeconds?: number) => {
      if (typeof startSeconds === 'number') {
        playAt(track, startSeconds);
        return;
      }
      const saved = positionsRef.current[track.id] || 0;
      const nearEnd =
        track.durationSeconds && saved >= Math.max(0, track.durationSeconds - 5);
      playAt(track, nearEnd ? 0 : saved);
    },
    [playAt]
  );

  const addToQueue = useCallback((track: AudioTrack) => {
    const q = queueRef.current;
    if (q.some((item) => item.id === track.id)) {
      return { added: false, duplicate: true };
    }
    const nextQueue = [...q, track];
    setQueue(nextQueue);
    if (currentIndexRef.current < 0) {
      setCurrentIndex(0);
    }
    return { added: true, duplicate: false };
  }, []);

  const playPlaylist = useCallback(
    (tracks: AudioTrack[], startIndex = 0) => {
      const seen = new Set<string>();
      const unique = tracks.filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      });
      if (unique.length === 0) return;

      saveCurrentTrackPosition();
      const safeIndex = Math.min(Math.max(0, startIndex), unique.length - 1);
      const first = unique[safeIndex];
      pendingSeekRef.current = { trackId: first.id, seconds: 0, autoplay: true };
      setQueue(unique);
      setCurrentIndex(safeIndex);
    },
    [saveCurrentTrackPosition]
  );

  const addPlaylistToQueue = useCallback((tracks: AudioTrack[]) => {
    const q = queueRef.current;
    const existingIds = new Set(q.map((item) => item.id));
    const toAdd: AudioTrack[] = [];
    for (const t of tracks) {
      if (!existingIds.has(t.id)) {
        existingIds.add(t.id);
        toAdd.push(t);
      }
    }
    if (toAdd.length === 0) return { addedCount: 0 };

    const nextQueue = [...q, ...toAdd];
    setQueue(nextQueue);
    if (currentIndexRef.current < 0) {
      setCurrentIndex(0);
    }
    return { addedCount: toAdd.length };
  }, []);

  const jumpToIndex = useCallback(
    (index: number) => {
      const q = queueRef.current;
      if (index < 0 || index >= q.length) return;
      saveCurrentTrackPosition();
      const target = q[index];
      const saved = positionsRef.current[target.id] || 0;
      const nearEnd =
        target.durationSeconds && saved >= Math.max(0, target.durationSeconds - 5);
      pendingSeekRef.current = {
        trackId: target.id,
        seconds: nearEnd ? 0 : saved,
        autoplay: true,
      };
      setCurrentIndex(index);
    },
    [saveCurrentTrackPosition]
  );

  const nextTrack = useCallback(() => {
    const q = queueRef.current;
    const nextIdx = currentIndexRef.current + 1;
    if (nextIdx < q.length) {
      jumpToIndex(nextIdx);
    }
  }, [jumpToIndex]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio && audio.currentTime > 4) {
      seekTo(0);
      return;
    }
    const prevIdx = currentIndexRef.current - 1;
    if (prevIdx >= 0) {
      jumpToIndex(prevIdx);
    }
  }, [jumpToIndex, seekTo]);

  const removeFromQueue = useCallback((index: number) => {
    const q = queueRef.current;
    const cur = currentIndexRef.current;
    if (index < 0 || index >= q.length) return;

    const nextQueue = q.filter((_, i) => i !== index);
    if (nextQueue.length === 0) {
      setQueue([]);
      setCurrentIndex(-1);
      setIsPlaying(false);
      return;
    }

    if (index < cur) {
      setQueue(nextQueue);
      setCurrentIndex(cur - 1);
    } else if (index === cur) {
      const nextIdx = Math.min(cur, nextQueue.length - 1);
      const nextItem = nextQueue[nextIdx];
      pendingSeekRef.current = {
        trackId: nextItem.id,
        seconds: positionsRef.current[nextItem.id] || 0,
        autoplay: false,
      };
      setQueue(nextQueue);
      setCurrentIndex(nextIdx);
    } else {
      setQueue(nextQueue);
    }
  }, []);

  const moveInQueue = useCallback((fromIndex: number, toIndex: number) => {
    const q = queueRef.current;
    const cur = currentIndexRef.current;
    if (
      fromIndex < 0 ||
      fromIndex >= q.length ||
      toIndex < 0 ||
      toIndex >= q.length ||
      fromIndex === toIndex
    ) {
      return;
    }

    const activeId = cur >= 0 ? q[cur]?.id : null;
    const nextQueue = [...q];
    const [moved] = nextQueue.splice(fromIndex, 1);
    nextQueue.splice(toIndex, 0, moved);

    setQueue(nextQueue);
    if (activeId) {
      setCurrentIndex(nextQueue.findIndex((item) => item.id === activeId));
    }
  }, []);

  const clearQueue = useCallback(() => {
    saveCurrentTrackPosition();
    setQueue([]);
    setCurrentIndex(-1);
    setIsPlaying(false);
    setQueueOpen(false);
  }, [saveCurrentTrackPosition]);

  const cyclePlaybackRate = useCallback(() => {
    setPlaybackRate((prev) => {
      const idx = PLAYBACK_RATES.indexOf(prev as any);
      return PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    });
  }, []);

  // Register MediaSession action handlers
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler('play', () => audioRef.current?.play().catch(() => {}));
      ms.setActionHandler('pause', () => audioRef.current?.pause());
      ms.setActionHandler('seekbackward', () => seekRelative(-15));
      ms.setActionHandler('seekforward', () => seekRelative(30));
      ms.setActionHandler('previoustrack', () => prevTrack());
      ms.setActionHandler('nexttrack', () => nextTrack());
    } catch {
      // Ignore unsupported handlers
    }
  }, [seekRelative, prevTrack, nextTrack]);

  const value = useMemo<AudioPlayerContextValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      playbackRate,
      isQueueOpen,
      setQueueOpen,
      playNow,
      playAt,
      addToQueue,
      playPlaylist,
      addPlaylistToQueue,
      togglePlayPause,
      pause,
      seekTo,
      seekRelative,
      cyclePlaybackRate,
      jumpToIndex,
      nextTrack,
      prevTrack,
      removeFromQueue,
      moveInQueue,
      clearQueue,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      playbackRate,
      isQueueOpen,
      playNow,
      playAt,
      addToQueue,
      playPlaylist,
      addPlaylistToQueue,
      togglePlayPause,
      pause,
      seekTo,
      seekRelative,
      cyclePlaybackRate,
      jumpToIndex,
      nextTrack,
      prevTrack,
      removeFromQueue,
      moveInQueue,
      clearQueue,
    ]
  );

  return (
    <AudioPlayerContext.Provider value={value}>
      {children}
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const audio = e.currentTarget;
          if (Number.isFinite(audio.duration) && audio.duration > 0) {
            setDuration(audio.duration);
          }
          audio.playbackRate = playbackRate;
          if (currentTrackRef.current) {
            applyPendingSeekAndPlay(audio, currentTrackRef.current);
          }
        }}
        onCanPlay={() => setIsBuffering(false)}
        onWaiting={() => setIsBuffering(true)}
        onPlay={() => {
          setIsPlaying(true);
          setIsBuffering(false);
        }}
        onPause={() => {
          setIsPlaying(false);
          saveCurrentTrackPosition();
        }}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime || 0;
          setCurrentTime(t);
          const now = Date.now();
          if (currentTrackRef.current && now - lastSavedAtRef.current > 5000) {
            lastSavedAtRef.current = now;
            positionsRef.current = {
              ...positionsRef.current,
              [currentTrackRef.current.id]: Math.floor(t),
            };
            persistState(queueRef.current, currentIndexRef.current, playbackRate);
          }
        }}
        onEnded={() => {
          if (currentTrackRef.current) {
            positionsRef.current = {
              ...positionsRef.current,
              [currentTrackRef.current.id]: 0,
            };
          }
          const nextIdx = currentIndexRef.current + 1;
          if (nextIdx < queueRef.current.length) {
            const nextItem = queueRef.current[nextIdx];
            pendingSeekRef.current = { trackId: nextItem.id, seconds: 0, autoplay: true };
            setCurrentIndex(nextIdx);
          } else {
            setIsPlaying(false);
          }
        }}
      />
    </AudioPlayerContext.Provider>
  );
}