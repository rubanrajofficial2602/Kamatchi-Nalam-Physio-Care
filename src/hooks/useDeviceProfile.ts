import { useEffect, useState } from 'react';

export type DeviceCategory = 'mobile' | 'tablet' | 'laptop' | 'desktop';

export interface DeviceProfile {
  category: DeviceCategory;
  isMobile: boolean;
  isTablet: boolean;
  isLaptop: boolean;
  isDesktop: boolean;
  isTouch: boolean;
  isPortrait: boolean;
  viewportWidth: number;
  viewportHeight: number;
}

function readDeviceProfile(): DeviceProfile {
  if (typeof window === 'undefined') {
    return {
      category: 'desktop',
      isMobile: false,
      isTablet: false,
      isLaptop: false,
      isDesktop: true,
      isTouch: false,
      isPortrait: false,
      viewportWidth: 1440,
      viewportHeight: 900,
    };
  }

  const w = window.innerWidth;
  const h = window.innerHeight;
  const coarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const touchCapable =
    coarsePointer || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0 && w < 1280);

  const category: DeviceCategory =
    w < 640
      ? 'mobile'
      : w < 1024
        ? 'tablet'
        : w < 1366
          ? 'laptop'
          : 'desktop';

  return {
    category,
    isMobile: category === 'mobile',
    isTablet: category === 'tablet',
    isLaptop: category === 'laptop',
    isDesktop: category === 'desktop',
    isTouch: touchCapable,
    isPortrait: h >= w,
    viewportWidth: w,
    viewportHeight: h,
  };
}

export function useDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(() => readDeviceProfile());

  useEffect(() => {
    const sync = () => {
      const next = readDeviceProfile();
      setProfile((prev) => {
        if (
          prev.category === next.category &&
          prev.isTouch === next.isTouch &&
          prev.isPortrait === next.isPortrait &&
          prev.viewportWidth === next.viewportWidth &&
          prev.viewportHeight === next.viewportHeight
        ) {
          return prev;
        }
        return next;
      });

      const root = document.documentElement;
      root.dataset.device = next.category;
      root.dataset.input = next.isTouch ? 'touch' : 'pointer';
      root.dataset.orientation = next.isPortrait ? 'portrait' : 'landscape';
    };

    sync();

    let rafId: number | null = null;
    const handleResize = () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(sync);
    };

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });

    const pointerQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)')
        : null;
    pointerQuery?.addEventListener?.('change', sync);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      pointerQuery?.removeEventListener?.('change', sync);
    };
  }, []);

  return profile;
}
