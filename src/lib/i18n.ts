import type {
  Evidence,
  IssueEntry,
  MonthlyIssue,
  OliverNote,
  Person,
  PromptSnippet,
  Reproduction,
  SiteConfig,
  TopicDef,
  WatchlistCandidate,
  WeeklyWatchlist,
} from './schema';
import { formatDateCn, formatDateEn, formatNullableNumber, type RankDelta } from './format';

export type Locale = 'zh' | 'en';

export function localePrefix(locale: Locale): string {
  return locale === 'en' ? '/en' : '';
}

export function normalizeTrailingSlash(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  const clean = pathname.startsWith('/') ? pathname : `/${pathname}`;
  return clean.endsWith('/') ? clean : `${clean}/`;
}

export function localizedPath(zhPath: string, locale: Locale): string {
  const norm = normalizeTrailingSlash(zhPath);
  if (locale === 'zh') return norm;
  return norm === '/' ? '/en/' : `/en${norm}`;
}

export function stripLocalePrefix(pathname: string): string {
  const norm = normalizeTrailingSlash(pathname);
  if (norm === '/en/') return '/';
  if (norm.startsWith('/en/')) return norm.slice(3);
  return norm;
}

export function switchLocalePath(currentPath: string, targetLocale: Locale): string {
  const baseZhPath = stripLocalePrefix(currentPath);
  if (baseZhPath === '/404/' || baseZhPath === '/404.html/') {
    return targetLocale === 'en' ? '/en/' : '/';
  }
  return localizedPath(baseZhPath, targetLocale);
}

export function formatDateByLocale(dateStr: string, locale: Locale): string {
  return locale === 'en' ? formatDateEn(dateStr) : formatDateCn(dateStr);
}

export function formatDeltaLabel(delta: RankDelta, locale: Locale): string {
  if (locale === 'en' && delta.kind === 'first') return 'DEBUT';
  return delta.label;
}

export function formatNullableByLocale(n: number | null | undefined, locale: Locale): string {
  return formatNullableNumber(n, locale);
}

export function pickSiteName(site: SiteConfig, locale: Locale): string {
  return locale === 'en' ? site.siteEnglishName : site.siteName;
}

export function pickSiteTagline(site: SiteConfig, locale: Locale): string {
  if (locale === 'en') {
    return site.taglineEn ?? 'Monthly global ranking of hands-on AI practitioners based on reproducible prompts, bookmark impact, and verifiable public evidence.';
  }
  return site.tagline;
}

export function pickStatusBannerMessage(banner: SiteConfig['statusBanner'], locale: Locale): string {
  return locale === 'en' ? (banner.messageEn ?? banner.message) : banner.message;
}

export function pickPersonCopy(person: Person, locale: Locale) {
  const en = locale === 'en' ? person.i18n?.en : undefined;
  return {
    name: en?.name ?? person.name,
    displaySubtitle: en?.displaySubtitle ?? person.displaySubtitle,
    bio: en?.bio ?? person.bio,
    focusAreas: en?.focusAreas ?? person.focusAreas,
    copyablePromptTitle: en?.copyablePromptTitle ?? person.copyablePrompt?.title ?? null,
  };
}

export function pickIssueCopy(issue: MonthlyIssue, locale: Locale) {
  const en = locale === 'en' ? issue.i18n?.en : undefined;
  return {
    title: en?.title ?? issue.title,
    editorialNote: en?.editorialNote ?? issue.editorialNote,
    statusNote: en?.statusNote ?? issue.statusNote,
    listNote: en?.listNote ?? issue.listNote,
    limitations: en?.limitations ?? issue.limitations,
  };
}

export function pickEntryCopy(entry: IssueEntry, locale: Locale) {
  const en = locale === 'en' ? entry.i18n?.en : undefined;
  return {
    oneLineReason: en?.oneLineReason ?? entry.oneLineReason,
    benefitNote: en?.benefitNote ?? entry.scoreNotes?.benefitNote ?? null,
    consistencyNote: en?.consistencyNote ?? entry.scoreNotes?.consistencyNote ?? null,
  };
}

export function pickEvidenceCopy(ev: Evidence, locale: Locale) {
  const en = locale === 'en' ? ev.i18n?.en : undefined;
  return {
    title: en?.title ?? ev.title,
    summary: en?.summary ?? ev.summary,
    metricsNote: en?.metricsNote !== undefined ? en.metricsNote : ev.metricsNote,
    communitySuccessNote: en?.communitySuccessNote !== undefined ? en.communitySuccessNote : ev.communitySuccessNote,
    metricLabel: en?.metricLabel ?? (locale === 'en' ? 'Bookmarks' : (ev.metricLabel ?? '收藏')),
    reproArtifacts: en?.reproArtifacts ?? ev.reproArtifacts,
  };
}

export function pickReproductionCopy(rep: Reproduction, locale: Locale) {
  const en = locale === 'en' ? rep.i18n?.en : undefined;
  return {
    title: en?.title ?? rep.title,
  };
}

export function pickSnippetCopy(snip: PromptSnippet, locale: Locale) {
  const en = locale === 'en' ? snip.i18n?.en : undefined;
  return {
    title: en?.title ?? snip.title,
  };
}

export function pickOliverNoteCopy(note: OliverNote, locale: Locale) {
  const en = locale === 'en' ? note.i18n?.en : undefined;
  return {
    projectContext: en?.projectContext ?? note.projectContext,
    verdict: en?.verdict ?? note.verdict,
    notes: en?.notes ?? note.notes,
  };
}

export function pickWatchlistCopy(wl: WeeklyWatchlist, locale: Locale) {
  const en = locale === 'en' ? wl.i18n?.en : undefined;
  return {
    weekLabel: en?.weekLabel ?? wl.weekLabel,
    editorialNote: en?.editorialNote ?? wl.editorialNote,
  };
}

export function pickCandidateCopy(c: WatchlistCandidate, locale: Locale) {
  const en = locale === 'en' ? c.i18n?.en : undefined;
  return {
    name: en?.name ?? c.name,
    focusAreas: en?.focusAreas ?? c.focusAreas,
    reason: en?.reason ?? c.reason,
    recentEvidenceTitle: en?.recentEvidenceTitle ?? c.recentEvidence.title,
    recentEvidenceMetricLabel: en?.recentEvidenceMetricLabel ?? c.recentEvidence.metricLabel,
  };
}

export function pickTopicCopy(topic: TopicDef, locale: Locale) {
  return {
    name: locale === 'en' ? topic.nameEn : topic.name,
    description: locale === 'en' ? topic.descriptionEn : topic.description,
  };
}
