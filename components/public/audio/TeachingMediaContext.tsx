'use client';

import React, { createContext, useContext, useState, useCallback } from 'react';
import { useOptionalAudioPlayer } from './AudioPlayerProvider';

interface TeachingMediaContextValue {
  activeVideoKey: string | null;
  openVideo: (key: string) => void;
  closeVideo: () => void;
}

const TeachingMediaContext = createContext<TeachingMediaContextValue | null>(null);

export function TeachingMediaProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [activeVideoKey, setActiveVideoKey] = useState<string | null>(null);
  const audioPlayer = useOptionalAudioPlayer();

  const openVideo = useCallback(
    (key: string) => {
      audioPlayer?.pause();
      setActiveVideoKey((prev) => (prev === key ? null : key));
    },
    [audioPlayer]
  );

  const closeVideo = useCallback(() => {
    setActiveVideoKey(null);
  }, []);

  return (
    <TeachingMediaContext.Provider
      value={{ activeVideoKey, openVideo, closeVideo }}
    >
      {children}
    </TeachingMediaContext.Provider>
  );
}

export function useOptionalTeachingMedia() {
  return useContext(TeachingMediaContext);
}