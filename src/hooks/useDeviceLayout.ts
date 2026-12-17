import { useEffect, useState } from 'react';

export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'large';
export type Orientation = 'portrait' | 'landscape';

export interface DeviceLayoutState {
  deviceType: DeviceType;
  orientation: Orientation;
  width: number;
  height: number;
  isTouch: boolean;
  isStandalone: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isCompact: boolean;
  isDesktopOrLarger: boolean;
  isLargeDisplay: boolean;
}

function resolveDeviceType(width: number): DeviceType {
  if (width < 768) return 'mobile';
  if (width < 1024) return 'tablet';
  if (width < 1600) return 'desktop';
  return 'large';
}

function measureViewportDimensions(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 800 };
  }

  let width =
    window.innerWidth ||
    document.documentElement.clientWidth ||
    window.visualViewport?.width ||
    0;

  let height =
    window.innerHeight ||
    document.documentElement.clientHeight ||
    window.visualViewport?.height ||
    0;

  // Guard against transient 0 dimensions during cold standalone PWA launch on mobile
  if (width <= 0) {
    if (window.matchMedia?.('(max-width: 767px)').matches) {
      width = window.screen?.availWidth && window.screen.availWidth < 768
        ? window.screen.availWidth
        : 390;
    } else if (window.matchMedia?.('(max-width: 1023px)').matches) {
      width = 800;
    } else if (window.screen?.availWidth && window.screen.availWidth > 0) {
      width = window.screen.availWidth;
    } else if (window.screen?.width && window.screen.width > 0) {
      width = window.screen.width;
    } else {
      width = 1280;
    }
  }

  if (height <= 0) {
    height = window.screen?.availHeight || window.screen?.height || 800;
  }

  return { width: Math.round(width), height: Math.round(height) };
}

function readLayoutState(): DeviceLayoutState {
  if (typeof window === 'undefined') {
    return {
      deviceType: 'desktop',
      orientation: 'landscape',
      width: 1280,
      height: 800,
      isTouch: false,
      isStandalone: false,
      isMobile: false,
      isTablet: false,
      isCompact: false,
      isDesktopOrLarger: true,
      isLargeDisplay: false,
    };
  }

  const { width, height } = measureViewportDimensions();
  const deviceType = resolveDeviceType(width);
  const orientation: Orientation = width >= height ? 'landscape' : 'portrait';
  const isTouch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    window.matchMedia?.('(any-pointer: coarse)').matches ||
    (navigator.maxTouchPoints ?? 0) > 0;
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

  return {
    deviceType,
    orientation,
    width,
    height,
    isTouch,
    isStandalone,
    isMobile: deviceType === 'mobile',
    isTablet: deviceType === 'tablet',
    isCompact: deviceType === 'mobile' || deviceType === 'tablet',
    isDesktopOrLarger: deviceType === 'desktop' || deviceType === 'large',
    isLargeDisplay: deviceType === 'large',
  };
}

function syncRootDataset(state: DeviceLayoutState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.device = state.deviceType;
  root.dataset.orientation = state.orientation;
  root.dataset.touch = state.isTouch ? 'true' : 'false';
  root.dataset.standalone = state.isStandalone ? 'true' : 'false';
}

export function useDeviceLayout(): DeviceLayoutState {
  const [layout, setLayout] = useState<DeviceLayoutState>(() => readLayoutState());

  useEffect(() => {
    let rafId: number | null = null;
    let settleTimer: number | null = null;

    const applyLatest = () => {
      const next = readLayoutState();
      syncRootDataset(next);
      setLayout((prev) => {
        if (
          prev.deviceType === next.deviceType &&
          prev.orientation === next.orientation &&
          prev.width === next.width &&
          prev.height === next.height &&
          prev.isTouch === next.isTouch &&
          prev.isStandalone === next.isStandalone
        ) {
          return prev;
        }
        return next;
      });
    };

    const scheduleUpdate = () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applyLatest();
      });
    };

    applyLatest();
    settleTimer = window.setTimeout(applyLatest, 120);

    window.addEventListener('resize', scheduleUpdate, { passive: true });
    window.addEventListener('orientationchange', scheduleUpdate, { passive: true });
    window.addEventListener('pageshow', scheduleUpdate, { passive: true });
    window.visualViewport?.addEventListener('resize', scheduleUpdate);

    const pointerMql = window.matchMedia?.('(pointer: coarse)');
    pointerMql?.addEventListener?.('change', scheduleUpdate);

    const standaloneMql = window.matchMedia?.('(display-mode: standalone)');
    standaloneMql?.addEventListener?.('change', scheduleUpdate);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('orientationchange', scheduleUpdate);
      window.removeEventListener('pageshow', scheduleUpdate);
      window.visualViewport?.removeEventListener('resize', scheduleUpdate);
      pointerMql?.removeEventListener?.('change', scheduleUpdate);
      standaloneMql?.removeEventListener?.('change', scheduleUpdate);
    };
  }, []);

  return layout;
}
