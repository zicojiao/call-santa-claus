import { recipesHref, referralPath, type ReferralPlacement } from "../lib/referrals";
import { useEffect, useRef, useState } from 'react';
import { useLocation } from '@tanstack/react-router';
import { trackEvent, trackRecipeEvent } from '../lib/product-tracking';
import { resolveQa } from '../lib/browser-qa';
export function useReferralTracking(placement: ReferralPlacement) {
  const { pathname, searchStr } = useLocation();
  const [qa, setQa] = useState<boolean>();
  useEffect(() => { void resolveQa().then(setQa); }, [pathname, searchStr]);
  const page = placement === 'call_capacity' ? '/' : referralPath(pathname);
  const href = qa === undefined
    ? `/api/recipes?${new URLSearchParams({ page, placement })}`
    : recipesHref(page, placement, qa);
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const element = ref.current; if (!element || typeof IntersectionObserver === 'undefined') return;
    let timer: ReturnType<typeof setTimeout> | undefined, visible = false, sent = false;
    const update = () => {
      clearTimeout(timer);
      if (!sent && visible && document.visibilityState === 'visible') timer = setTimeout(() => {
        sent = true;
        trackEvent('recipe_cta_view', { placement });
        trackRecipeEvent('recipe_cta_view', window.location.pathname, placement);
      }, 1000);
    };
    const observer = new IntersectionObserver(entries => { visible = entries[0].intersectionRatio >= .5; update(); }, { threshold: [.5] });
    observer.observe(element); document.addEventListener('visibilitychange', update);
    return () => { clearTimeout(timer); observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, [pathname, placement]);
  const onClick = () => {
    trackEvent('recipe_cta_click', { placement });
    trackRecipeEvent('recipe_cta_click', window.location.pathname, placement);
  };
  return { ref, href, rel: qa === undefined ? 'noopener' : 'noopener noreferrer', referrerPolicy: 'same-origin' as const, onClick, onAuxClick: (e: React.MouseEvent) => { if (e.button === 1) onClick(); } };
}
