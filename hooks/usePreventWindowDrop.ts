// hooks/usePreventWindowDrop.ts
'use client';

import { useEffect } from 'react';

/**
 * Prevents the browser from navigating away to a local file URL when a user
 * misses a dropzone while dragging files onto the page.
 */
export function usePreventWindowDrop(enabled = true) {
  useEffect(() => {
    if (!enabled) return;

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
    };

    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [enabled]);
}