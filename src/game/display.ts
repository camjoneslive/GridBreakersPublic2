export interface FullscreenLandscapeResult {
  fullscreenEntered: boolean;
  orientationLocked: boolean;
  needsManualRotate: boolean;
}

type FullscreenDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

type FullscreenElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type OrientationWithLock = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'natural' | 'any') => Promise<void>;
  unlock?: () => void;
};

export function isFullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement as FullscreenElement;
  return Boolean(
    document.fullscreenEnabled ||
      typeof el.requestFullscreen === 'function' ||
      typeof el.webkitRequestFullscreen === 'function',
  );
}

export function isFullscreenActive(): boolean {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
}

export function isPortraitViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerHeight > window.innerWidth;
}

export async function requestFullscreenSafe(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  if (isFullscreenActive()) return true;
  const el = document.documentElement as FullscreenElement;
  try {
    if (typeof el.requestFullscreen === 'function') {
      await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
      return true;
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      await el.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen can be blocked in embedded previews or some mobile browsers.
  }
  return false;
}

export async function exitFullscreenSafe(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;
  try {
    const orientation = window.screen?.orientation as OrientationWithLock | undefined;
    orientation?.unlock?.();
  } catch {
    // Ignore unsupported unlock calls.
  }
  try {
    if (doc.fullscreenElement && typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch {
    // Ignore exit failures.
  }
}

export async function tryLockLandscape(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const orientation = window.screen?.orientation as OrientationWithLock | undefined;
  if (!orientation || typeof orientation.lock !== 'function') return false;
  try {
    await orientation.lock('landscape');
    return true;
  } catch {
    return false;
  }
}

/**
 * Triggers fullscreen and landscape lock directly from a user gesture.
 * Never throws or blocks game launch indefinitely.
 */
export async function launchLandscapeFullscreen(
  shouldAttempt: boolean,
): Promise<FullscreenLandscapeResult> {
  if (!shouldAttempt) {
    return {
      fullscreenEntered: isFullscreenActive(),
      orientationLocked: false,
      needsManualRotate: false,
    };
  }

  const fullscreenEntered = await requestFullscreenSafe();
  const orientationLocked = await tryLockLandscape();

  // Give the browser a brief beat to emit orientation/resize layout updates
  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, 140);
  });

  const needsManualRotate = isPortraitViewport() && !orientationLocked;
  return {
    fullscreenEntered,
    orientationLocked,
    needsManualRotate,
  };
}
