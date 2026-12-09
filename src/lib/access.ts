import {
  CN_DIRECT_HOST_SUFFIXES,
  CN_LAB_DIRECT_LINKS,
  classifyUrlAccess as classifyUrlAccessCore,
  resolveChinaModelDirectLink as resolveChinaModelDirectLinkCore,
  resolveCnHfModelMirror as resolveCnHfModelMirrorCore,
  resolveItemAccess as resolveItemAccessCore,
} from '../../scripts/lib/access-core.mjs';

export type AccessTier = 'cn-direct' | 'global-only';

export { CN_DIRECT_HOST_SUFFIXES, CN_LAB_DIRECT_LINKS };

export function classifyUrlAccess(rawUrl: string | null | undefined): AccessTier {
  return classifyUrlAccessCore(rawUrl) as AccessTier;
}

export function resolveChinaModelDirectLink(params: {
  organization?: string;
  openRouterId?: string | null;
  isOpenWeights?: boolean;
}): { url: string; labelZh: string } | null {
  return resolveChinaModelDirectLinkCore(params);
}

export function resolveCnHfModelMirror(author: string): string | null {
  return resolveCnHfModelMirrorCore(author);
}

export function resolveItemAccess(url: string | null | undefined, cnDirectUrl?: string | null): AccessTier {
  return resolveItemAccessCore(url, cnDirectUrl ?? null) as AccessTier;
}
