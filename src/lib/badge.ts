import {
  buildModelBadgeSvg,
  buildPersonBadgeSvg,
  estimateBadgeTextWidth,
  renderFlatBadgeSvg,
} from '../../scripts/lib/badge-core.mjs';

export { buildModelBadgeSvg, buildPersonBadgeSvg, estimateBadgeTextWidth, renderFlatBadgeSvg };

export function svgBadgeResponse(svg: string): Response {
  return new Response(svg, {
    headers: {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  });
}
