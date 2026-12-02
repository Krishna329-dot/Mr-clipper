import { useEffect, useState } from 'react';

export const STAGE_WIDTH = 1672;
export const STAGE_HEIGHT = 941;

function getViewportState() {
  if (typeof window === 'undefined') {
    return { vw: STAGE_WIDTH, vh: STAGE_HEIGHT, scale: 1, isMobile: false };
  }
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const isMobile = vw < 900 || vh > vw;
  const scale = isMobile ? 1 : Math.min(vw / STAGE_WIDTH, vh / STAGE_HEIGHT);
  return { vw, vh, scale, isMobile };
}

export function useStageScale() {
  const [state, setState] = useState(getViewportState);

  useEffect(() => {
    const onResize = () => setState(getViewportState());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return state;
}

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (event) => setReduced(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}
