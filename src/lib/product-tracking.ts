import type { ClientEvent, MetricContext } from './product-events';
import type { ReferralPlacement } from './referrals';

// The self-hosted app has no analytics collector.
export function trackEvent(_name: ClientEvent['name'], _fields?: Partial<ClientEvent>, _context?: MetricContext) {}
export function metricContext(): MetricContext | undefined { return undefined; }
export function trackRecipeEvent(_name: 'recipe_cta_view' | 'recipe_cta_click', _path: string, _placement: ReferralPlacement) {}
