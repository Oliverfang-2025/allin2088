import path from 'node:path';
import {
  validateAllData,
  type SiteConfig,
  type Person,
  type MonthlyIssue,
  type IssueEntry,
  type WeeklyWatchlist,
} from './schema';
import { computeRankDelta, type RankDelta } from './format';

export interface EnrichedIssueEntry extends IssueEntry {
  person: Person;
  previousRank: number | null;
  delta: RankDelta;
  evidenceCount: number;
  reproductionCount: number;
  promptSnippetCount: number;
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
  latestIssueStatus: 'draft' | 'published' | null;
  history: PersonHistoryPoint[];
  reproductionCount: number;
}

export interface SiteDataset {
  site: SiteConfig;
  people: Person[];
  peopleMap: Map<string, Person>;
  issues: EnrichedIssue[]; // ascending by id
  issuesDesc: EnrichedIssue[]; // newest first
  latestIssue: EnrichedIssue;
  watchlists: WeeklyWatchlist[]; // ascending by id
  watchlistsDesc: WeeklyWatchlist[]; // newest first
  latestWatchlist: WeeklyWatchlist | null;
}

let cachedDataset: SiteDataset | null = null;

export function getDataset(): SiteDataset {
  if (cachedDataset) return cachedDataset;

  const dataDir = path.resolve(process.cwd(), 'data');
  const result = validateAllData(dataDir);

  if (!result.ok || !result.data) {
    throw new Error(
      `数据校验失败，无法构建站点:\n${result.errors.map((e) => `  - ${e}`).join('\n')}`
    );
  }

  const raw = result.data as {
    site: SiteConfig;
    people: Person[];
    peopleMap: Map<string, Person>;
    issues: MonthlyIssue[];
    watchlists: WeeklyWatchlist[];
  };

  const enrichedIssues: EnrichedIssue[] = raw.issues.map((issue, idx) => {
    const prevIssue = idx > 0 ? raw.issues[idx - 1] : null;
    const nextIssue = idx < raw.issues.length - 1 ? raw.issues[idx + 1] : null;
    const prevRankMap = new Map<string, number>();

    if (prevIssue) {
      for (const pe of prevIssue.entries) {
        prevRankMap.set(pe.personId, pe.rank);
      }
    }

    const entries: EnrichedIssueEntry[] = issue.entries.map((entry) => {
      const person = raw.peopleMap.get(entry.personId)!;
      const previousRank = prevIssue ? (prevRankMap.get(entry.personId) ?? null) : null;
      const delta: RankDelta = prevIssue
        ? computeRankDelta(entry.rank, previousRank)
        : { kind: 'first', label: '首期', value: null };

      return {
        ...entry,
        person,
        previousRank,
        delta,
        evidenceCount: person.evidences.length,
        reproductionCount: person.reproductions?.length ?? 0,
        promptSnippetCount: person.promptSnippets?.length ?? 0,
      };
    });

    const testedCount = entries.filter((e) => e.oliverTested).length;
    const newEntriesCount = entries.filter((e) => e.delta.kind === 'new').length;
    const totalEvidences = entries.reduce((sum, e) => sum + e.evidenceCount, 0);
    const totalReproductions = entries.reduce((sum, e) => sum + e.reproductionCount, 0);

    return {
      ...issue,
      entries,
      previousIssueId: prevIssue ? prevIssue.id : null,
      nextIssueId: nextIssue ? nextIssue.id : null,
      stats: {
        totalPeople: entries.length,
        testedCount,
        newEntriesCount,
        totalEvidences,
        totalReproductions,
      },
    };
  });

  const issuesDesc = [...enrichedIssues].reverse();
  const watchlistsDesc = [...raw.watchlists].reverse();

  cachedDataset = {
    site: raw.site,
    people: raw.people,
    peopleMap: raw.peopleMap,
    issues: enrichedIssues,
    issuesDesc,
    latestIssue: enrichedIssues[enrichedIssues.length - 1],
    watchlists: raw.watchlists,
    watchlistsDesc,
    latestWatchlist: raw.watchlists.length > 0 ? raw.watchlists[raw.watchlists.length - 1] : null,
  };

  return cachedDataset;
}

export function getPersonProfile(personId: string): PersonProfile | null {
  const ds = getDataset();
  const person = ds.peopleMap.get(personId);
  if (!person) return null;

  const history: PersonHistoryPoint[] = [];
  let latestEntry: EnrichedIssueEntry | null = null;
  let latestIssueId: string | null = null;
  let latestIssueTitle: string | null = null;
  let latestIssueStatus: 'draft' | 'published' | null = null;

  for (const issue of ds.issues) {
    const found = issue.entries.find((e) => e.personId === personId);
    if (found) {
      history.push({
        issueId: issue.id,
        issueNumber: issue.issueNumber,
        issueTitle: issue.title,
        issueStatus: issue.status,
        publishedAt: issue.publishedAt,
        rank: found.rank,
        total: found.scores.total,
        oliverTested: found.oliverTested,
        scores: found.scores,
        oneLineReason: found.oneLineReason,
      });
    }
  }

  const inLatest = ds.latestIssue.entries.find((e) => e.personId === personId);
  if (inLatest) {
    latestEntry = inLatest;
    latestIssueId = ds.latestIssue.id;
    latestIssueTitle = ds.latestIssue.title;
    latestIssueStatus = ds.latestIssue.status;
  } else if (history.length > 0) {
    const lastAppear = history[history.length - 1];
    const issueObj = ds.issues.find((i) => i.id === lastAppear.issueId);
    latestEntry = issueObj?.entries.find((e) => e.personId === personId) ?? null;
    latestIssueId = lastAppear.issueId;
    latestIssueTitle = lastAppear.issueTitle;
    latestIssueStatus = lastAppear.issueStatus;
  }

  return {
    person,
    latestEntry,
    latestIssueId,
    latestIssueTitle,
    latestIssueStatus,
    history,
    reproductionCount: person.reproductions?.length ?? 0,
  };
}
