import path from 'node:path';
import {
  validateAllData,
  hasCompletePersonEn,
  hasCompleteIssueEn,
  hasCompleteWatchlistEn,
  hasCompleteDigestItemEn,
  resolvePersonTopicSlugs,
  type SiteConfig,
  type TopicDef,
  type Person,
  type PromptSnippet,
  type MonthlyIssue,
  type IssueEntry,
  type WeeklyWatchlist,
  type ModelEntry,
  type ModelsLeaderboard,
  type DailyDigest,
  type DigestItem,
} from './schema';
import { computeRankDelta, type RankDelta } from './format';
import {
  buildFeaturedComparePresets,
  buildModelRelationsMap,
  computeParetoFrontier,
  type ComparePreset,
  type ModelRelations,
} from './models';

export interface EnrichedIssueEntry extends IssueEntry {
  person: Person;
  previousRank: number | null;
  delta: RankDelta;
  evidenceCount: number;
  reproductionCount: number;
  promptSnippetCount: number;
  hasFieldTest: boolean;
}

export interface EnrichedIssue extends Omit<MonthlyIssue, 'entries'> {
  entries: EnrichedIssueEntry[];
  previousIssueId: string | null;
  nextIssueId: string | null;
  stats: {
    totalPeople: number;
    testedCount: number;
    newEntriesCount: number;
    totalEvidences: number;
    totalReproductions: number;
  };
}

export interface PersonHistoryPoint {
  issueId: string;
  issueNumber: number;
  issueTitle: string;
  issueTitleEn: string | null;
  issueStatus: 'draft' | 'published';
  publishedAt: string;
  rank: number;
  total: number;
  oliverTested: boolean;
  scores: IssueEntry['scores'];
  oneLineReason: string;
}

export interface PersonProfile {
  person: Person;
  latestEntry: EnrichedIssueEntry | null;
  latestIssueId: string | null;
  latestIssueTitle: string | null;
  latestIssueTitleEn: string | null;
  latestIssueStatus: 'draft' | 'published' | null;
  history: PersonHistoryPoint[];
  reproductionCount: number;
}

export interface EnrichedTopic extends TopicDef {
  minPeople: number;
  members: PersonProfile[];
  isIndexable: boolean;
  enIndexable: boolean;
}

export interface PersonRelations {
  prevRank: PersonProfile | null;
  nextRank: PersonProfile | null;
  related: PersonProfile[];
}

export interface EnReadiness {
  people: Map<string, boolean>;
  issues: Map<string, boolean>;
  watchlists: Map<string, boolean>;
  models: boolean;
  digest: boolean;
}

export interface PromptLibraryEntry {
  anchorId: string;
  snippetIndex: number;
  snippet: PromptSnippet;
  profile: PersonProfile;
  topicSlugs: string[];
  hasFieldTest: boolean;
  enReady: boolean;
}

export interface SiteDataset {
  site: SiteConfig;
  people: Person[];
  peopleMap: Map<string, Person>;
  personProfiles: Map<string, PersonProfile>;
  issues: EnrichedIssue[];
  issuesDesc: EnrichedIssue[];
  latestIssue: EnrichedIssue;
  watchlists: WeeklyWatchlist[];
  watchlistsDesc: WeeklyWatchlist[];
  latestWatchlist: WeeklyWatchlist | null;
  models: ModelsLeaderboard | null;
  modelsMap: Map<string, ModelEntry>;
  modelRelationsMap: Map<string, ModelRelations<ModelEntry>>;
  paretoModelIds: Set<string>;
  comparePresets: ComparePreset[];
  promptLibrary: PromptLibraryEntry[];
  digest: DailyDigest | null;
  enDigestItems: DigestItem[];
  topics: EnrichedTopic[];
  topicsMap: Map<string, EnrichedTopic>;
  personTopicsMap: Map<string, EnrichedTopic[]>;
  personRelationsMap: Map<string, PersonRelations>;
  enReadiness: EnReadiness;
}

let cachedDataset: SiteDataset | null = null;

export function getDataset(): SiteDataset {
  if (cachedDataset) return cachedDataset;

  const result = validateAllData(path.resolve(process.cwd(), 'data'));
  if (!result.ok || !result.data) {
    throw new Error(`数据校验失败，无法构建站点:\n${result.errors.map((e: string) => `  - ${e}`).join('\n')}`);
  }

  const raw = result.data as {
    site: SiteConfig;
    people: Person[];
    peopleMap: Map<string, Person>;
    issues: MonthlyIssue[];
    watchlists: WeeklyWatchlist[];
    models: ModelsLeaderboard | null;
    digest: DailyDigest | null;
  };

  const issues: EnrichedIssue[] = raw.issues.map((issue, idx) => {
    const prevIssue = idx > 0 ? raw.issues[idx - 1] : null;
    const nextIssue = idx < raw.issues.length - 1 ? raw.issues[idx + 1] : null;
    const prevRankMap = new Map(prevIssue?.entries.map((e) => [e.personId, e.rank]) ?? []);

    let testedCount = 0;
    let newEntriesCount = 0;
    let totalEvidences = 0;
    let totalReproductions = 0;

    const entries: EnrichedIssueEntry[] = issue.entries.map((entry) => {
      const person = raw.peopleMap.get(entry.personId)!;
      const previousRank = prevIssue ? (prevRankMap.get(entry.personId) ?? null) : null;
      const delta: RankDelta = prevIssue
        ? computeRankDelta(entry.rank, previousRank)
        : { kind: 'first', label: '首期', value: null };
      const evidenceCount = person.evidences.length;
      const reproductionCount = person.reproductions?.length ?? 0;
      const hasFieldTest = Boolean(entry.oliverTested || (person.oliverNote?.testerName && person.oliverNote?.sourceUrl));
      if (hasFieldTest) testedCount++;
      if (delta.kind === 'new') newEntriesCount++;
      totalEvidences += evidenceCount;
      totalReproductions += reproductionCount;
      return {
        ...entry,
        person,
        previousRank,
        delta,
        evidenceCount,
        reproductionCount,
        promptSnippetCount: person.promptSnippets?.length ?? 0,
        hasFieldTest,
      };
    });

    return {
      ...issue,
      entries,
      previousIssueId: prevIssue?.id ?? null,
      nextIssueId: nextIssue?.id ?? null,
      stats: { totalPeople: entries.length, testedCount, newEntriesCount, totalEvidences, totalReproductions },
    };
  });

  const personProfiles = new Map<string, PersonProfile>();
  for (const person of raw.people) {
    personProfiles.set(person.id, {
      person,
      latestEntry: null,
      latestIssueId: null,
      latestIssueTitle: null,
      latestIssueTitleEn: null,
      latestIssueStatus: null,
      history: [],
      reproductionCount: person.reproductions?.length ?? 0,
    });
  }
  for (const issue of issues) {
    for (const entry of issue.entries) {
      const profile = personProfiles.get(entry.personId);
      if (!profile) continue;
      profile.history.push({
        issueId: issue.id,
        issueNumber: issue.issueNumber,
        issueTitle: issue.title,
        issueTitleEn: issue.i18n?.en?.title ?? null,
        issueStatus: issue.status,
        publishedAt: issue.publishedAt,
        rank: entry.rank,
        total: entry.scores.total,
        oliverTested: entry.oliverTested,
        scores: entry.scores,
        oneLineReason: entry.oneLineReason,
      });
      profile.latestEntry = entry;
      profile.latestIssueId = issue.id;
      profile.latestIssueTitle = issue.title;
      profile.latestIssueTitleEn = issue.i18n?.en?.title ?? null;
      profile.latestIssueStatus = issue.status;
    }
  }

  const enDigestItems = (raw.digest?.items ?? []).filter((item) => hasCompleteDigestItemEn(item));

  const enReadiness: EnReadiness = {
    people: new Map(raw.people.map((p) => [p.id, hasCompletePersonEn(p)])),
    issues: new Map(raw.issues.map((i) => [i.id, hasCompleteIssueEn(i)])),
    watchlists: new Map(raw.watchlists.map((w) => [w.id, hasCompleteWatchlistEn(w)])),
    models: Boolean(raw.models && raw.models.entries.length >= 3),
    digest: enDigestItems.length >= 3,
  };

  const topicDefs = raw.site.topics ?? [];
  const topicMemberIds = new Map<string, string[]>(topicDefs.map((t) => [t.slug, []]));
  const personTopicSlugSet = new Map<string, Set<string>>();

  for (const person of raw.people) {
    const slugs = resolvePersonTopicSlugs(person, topicDefs);
    personTopicSlugSet.set(person.id, new Set(slugs));
    for (const slug of slugs) {
      topicMemberIds.get(slug)?.push(person.id);
    }
  }

  const compareProfiles = (a: PersonProfile, b: PersonProfile) => {
    const ar = a.latestEntry?.rank ?? Number.MAX_SAFE_INTEGER;
    const br = b.latestEntry?.rank ?? Number.MAX_SAFE_INTEGER;
    if (ar !== br) return ar - br;
    return a.person.id.localeCompare(b.person.id);
  };

  const topics: EnrichedTopic[] = topicDefs.map((def) => {
    const members = (topicMemberIds.get(def.slug) ?? [])
      .map((id) => personProfiles.get(id)!)
      .filter(Boolean)
      .sort(compareProfiles);
    const minPeople = def.minPeopleForIndex ?? 3;
    const isIndexable = members.length >= minPeople;
    const enReadyCount = members.filter((m) => enReadiness.people.get(m.person.id)).length;
    const enIndexable = isIndexable && enReadyCount >= minPeople;
    return { ...def, minPeople, members, isIndexable, enIndexable };
  });

  const topicsMap = new Map(topics.map((t) => [t.slug, t]));
  const personTopicsMap = new Map<string, EnrichedTopic[]>();
  for (const person of raw.people) {
    const slugs = [...(personTopicSlugSet.get(person.id) ?? [])];
    personTopicsMap.set(
      person.id,
      slugs.map((s) => topicsMap.get(s)!).filter(Boolean)
    );
  }

  const latestIssue = issues[issues.length - 1];
  const rankedProfiles = latestIssue.entries
    .map((e) => personProfiles.get(e.personId)!)
    .filter(Boolean);
  const rankIndexMap = new Map(rankedProfiles.map((p, idx) => [p.person.id, idx]));

  const personRelationsMap = new Map<string, PersonRelations>();
  for (const person of raw.people) {
    const profile = personProfiles.get(person.id)!;
    const idx = rankIndexMap.get(person.id);
    const prevRank = idx !== undefined && idx > 0 ? rankedProfiles[idx - 1] : null;
    const nextRank = idx !== undefined && idx < rankedProfiles.length - 1 ? rankedProfiles[idx + 1] : null;
    const mySlugs = personTopicSlugSet.get(person.id) ?? new Set<string>();
    const myScore = profile.latestEntry?.scores.total ?? 50;

    const candidates = [...personProfiles.values()]
      .filter((p) => p.person.id !== person.id)
      .map((cand) => {
        const candSlugs = personTopicSlugSet.get(cand.person.id) ?? new Set<string>();
        let sharedTopics = 0;
        for (const s of mySlugs) if (candSlugs.has(s)) sharedTopics++;
        const isNeighbor = cand.person.id === prevRank?.person.id || cand.person.id === nextRank?.person.id;
        const scoreDiff = Math.abs((cand.latestEntry?.scores.total ?? 50) - myScore);
        return { cand, sharedTopics, isNeighbor, scoreDiff, rank: cand.latestEntry?.rank ?? 999 };
      })
      .sort((a, b) => {
        if (a.isNeighbor !== b.isNeighbor) return a.isNeighbor ? 1 : -1;
        if (b.sharedTopics !== a.sharedTopics) return b.sharedTopics - a.sharedTopics;
        if (a.scoreDiff !== b.scoreDiff) return a.scoreDiff - b.scoreDiff;
        return a.rank - b.rank;
      });

    personRelationsMap.set(person.id, {
      prevRank,
      nextRank,
      related: candidates.slice(0, 3).map((x) => x.cand),
    });
  }

  const modelEntries = raw.models?.entries ?? [];
  const modelsMap = new Map(modelEntries.map((m) => [m.id, m]));
  const modelRelationsMap = buildModelRelationsMap(modelEntries);
  const { ids: paretoModelIds } = computeParetoFrontier(modelEntries);
  const comparePresets = buildFeaturedComparePresets(modelEntries);

  const orderedProfiles = [...personProfiles.values()].sort(compareProfiles);
  const promptLibrary: PromptLibraryEntry[] = [];
  for (const profile of orderedProfiles) {
    const snippets = profile.person.promptSnippets ?? [];
    if (snippets.length === 0) continue;
    const topicSlugs = [...(personTopicSlugSet.get(profile.person.id) ?? [])];
    const hasFieldTest = Boolean(
      profile.latestEntry?.hasFieldTest || (profile.person.oliverNote?.testerName && profile.person.oliverNote?.sourceUrl)
    );
    const enReady = Boolean(enReadiness.people.get(profile.person.id));
    snippets.forEach((snippet, idx) => {
      promptLibrary.push({
        anchorId: `prompt-${profile.person.id}-${idx + 1}`,
        snippetIndex: idx,
        snippet,
        profile,
        topicSlugs,
        hasFieldTest,
        enReady,
      });
    });
  }

  cachedDataset = {
    site: raw.site,
    people: raw.people,
    peopleMap: raw.peopleMap,
    personProfiles,
    issues,
    issuesDesc: [...issues].reverse(),
    latestIssue,
    watchlists: raw.watchlists,
    watchlistsDesc: [...raw.watchlists].reverse(),
    latestWatchlist: raw.watchlists.length > 0 ? raw.watchlists[raw.watchlists.length - 1] : null,
    models: raw.models,
    modelsMap,
    modelRelationsMap,
    paretoModelIds,
    comparePresets,
    promptLibrary,
    digest: raw.digest,
    enDigestItems,
    topics,
    topicsMap,
    personTopicsMap,
    personRelationsMap,
    enReadiness,
  };
  return cachedDataset;
}

export function getPersonProfile(personId: string): PersonProfile | null {
  return getDataset().personProfiles.get(personId) ?? null;
}

export function getModelEntry(modelId: string): ModelEntry | null {
  return getDataset().modelsMap.get(modelId) ?? null;
}
