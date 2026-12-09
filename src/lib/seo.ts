import type { DailyDigest, DigestItem, ModelsLeaderboard, SiteConfig, WeeklyWatchlist } from './schema';
import type { EnrichedIssue, EnrichedTopic, PersonProfile } from './data';
import {
  localizedPath,
  pickIssueCopy,
  pickPersonCopy,
  pickSiteName,
  pickSiteTagline,
  pickTopicCopy,
  pickWatchlistCopy,
  type Locale,
} from './i18n';

export interface AlternateUrls {
  zh: string;
  en: string;
  xDefault: string;
}

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export interface FaqItem {
  question: string;
  answer: string;
}

export const HOME_FAQS: Record<Locale, FaqItem[]> = {
  zh: [
    {
      question: 'AI实践榜是怎么给 AI 实践者排名的？',
      answer: '采用 100 分封顶公开评分制：可复现性最高 40 分（含可直接复制提示词/代码 15、真实截图数据 10、第三方公开复现反馈 15）、受益规模 30 分（X 实践帖收藏 Top 3 或个人主导仓库 Star 取高）、近 90 天持续性 20 分，以及引用主理人认可的全网/X 可信博主公开实测加成 +10 分。',
    },
    {
      question: '为什么受益规模只看收藏数和开源 Star，不看粉丝数或点赞数？',
      answer: '粉丝数和点赞容易被热点情绪与流量放大，而收藏代表读者「存下来打算照做」，个人主导的实践仓库 Star 代表真实复用价值。本榜单拒绝搬运、纯观点与引流卖课账号，只按可核验实践成果排名。',
    },
    {
      question: '什么是「精选实测」认证标记？',
      answer: 'AI实践榜采用两级认证：公开证据齐全且过基础分门槛即可获「证据认证」上榜；当主理人从 X 或全网筛选并核验了可信博主在真实场景跑通其提示词或工作流的公开实测记录（附博主署名与原帖链接），实践者将获得「精选实测」标记与最高 +10 分加成。',
    },
    {
      question: 'AI实践榜多久更新一次？如何提交线索或纠错？',
      answer: '正式月榜每月 1 日发布并永久归档，周度新晋观察名单每周追踪高潜力实战者。每条指标均标注原始链接与抓取日期；如发现搬运、数据偏差或新复现反馈，可通过关于页联系主理人核实修正。',
    },
  ],
  en: [
    {
      question: 'How does the AI Practitioners Index rank hands-on AI builders?',
      answer: 'Every ranked practitioner is scored out of 100 points: Reproducibility up to 40 pts (copyable prompts/code 15, real screenshots/metrics 10, independent third-party reproductions 15), Bookmark or solo-led GitHub Star impact up to 30 pts, 90-day consistency up to 20 pts, and up to +10 pts for a curated, publicly linked real-world field test from a trusted X or web creator.',
    },
    {
      question: 'Why do you measure bookmarks and solo GitHub stars instead of followers or likes?',
      answer: 'Follower counts and likes reward hype and commentary, whereas X bookmarks signal "saved to reuse" and solo-led repo stars reflect durable engineering adoption. Aggregators, pure opinion threads, and course-promo accounts are excluded.',
    },
    {
      question: 'What is the "Creator Tested" certification seal?',
      answer: 'The index uses two tiers: practitioners with verified public evidence earn Evidence Verified status, while those backed by a curator-selected, publicly linked real-world field test from a trusted creator on X or across the web earn the Creator Tested seal, attributed test notes, and up to +10 bonus points.',
    },
    {
      question: 'How often is the index updated and how can I submit corrections?',
      answer: 'Monthly editions publish on the 1st of each month and remain archived permanently, alongside weekly watchlists for rising builders. Every metric links to its primary source with a capture date; corrections and leads can be sent via the About page.',
    },
  ],
};

export const METHODOLOGY_FAQS: Record<Locale, FaqItem[]> = {
  zh: [
    {
      question: '自家产品发布帖或翻译搬运帖能计入 AI实践榜得分吗？',
      answer: '不能。自家产品公告不计入实践帖（但本人使用自家产品完成的真实工程实战仍计入）；以二次翻译、搬运解读或纯观点转述为主的账号一律按淘汰红线处理。',
    },
    {
      question: '只复现别人提示词的人可以作为独立实践者上榜吗？',
      answer: '不可以。仅复现他人提示词或流程的账号不会单独上榜，其公开复现数据会归入原作者的「第三方复现（R3）」公开证据栏。',
    },
    {
      question: '接口未抓取到收藏数时会填 0 吗？',
      answer: '不会。所有未获取指标统一如实标注为「未获取」（数据层为 null），严禁使用 0 或估计值冒充真实数据。',
    },
  ],
  en: [
    {
      question: 'Do own-product launch posts or translated summaries count toward a score?',
      answer: 'No. Own-product launch announcements are excluded from practice counts (though hands-on engineering workflows built with one\'s own product still count), and accounts centered on translations, repackaged summaries, or pure commentary are disqualified.',
    },
    {
      question: 'Can someone who only reproduces another builder\'s prompt be ranked independently?',
      answer: 'No. Accounts that only replicate another practitioner\'s workflow are not ranked separately; instead, their public reproduction results count toward the original author\'s third-party reproduction (R3) evidence.',
    },
    {
      question: 'How do you handle missing or unfetched bookmark metrics?',
      answer: 'Unfetched metrics are always stored as null and displayed explicitly as N/A—never substituted with zero or estimated numbers.',
    },
  ],
};

export function buildPageTitle(rawTitle: string, locale: Locale, site: SiteConfig): string {
  const clean = rawTitle.trim();
  if (locale === 'zh') {
    if (clean.includes(site.siteName)) return clean;
    return `${clean} | ${site.siteName}`;
  }
  if (clean.includes(site.siteEnglishName) || clean.toLowerCase().includes('allin2088')) return clean;
  const full = `${clean} | ${site.siteEnglishName}`;
  if (full.length <= 64) return full;
  return `${clean} | allin2088`;
}

export function trimTitleCore(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function trimMetaDescription(text: string, maxLen = 180): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, Math.max(1, maxLen - 1));
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.65 ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[,;:.，；：、\s]+$/, '')}…`;
}

export function buildAlternateUrls(
  zhPath: string,
  origin: string,
  zhIndexable: boolean,
  enIndexable: boolean
): AlternateUrls | null {
  if (!zhIndexable || !enIndexable) return null;
  const zh = new URL(localizedPath(zhPath, 'zh'), origin).toString();
  const en = new URL(localizedPath(zhPath, 'en'), origin).toString();
  return { zh, en, xDefault: en };
}

export function organizationNode(site: SiteConfig) {
  return {
    '@type': 'Organization',
    '@id': `${site.domain}/#organization`,
    name: site.siteName,
    alternateName: site.siteEnglishName,
    url: `${site.domain}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${site.domain}/og/default.png`,
      width: 1200,
      height: 630,
    },
    sameAs: [site.curator.xUrl, site.curator.websiteUrl],
    founder: {
      '@type': 'Person',
      name: site.curator.name,
      url: site.curator.websiteUrl,
      sameAs: [site.curator.xUrl, site.curator.websiteUrl],
    },
  };
}

export function webSiteNode(site: SiteConfig, locale: Locale) {
  return {
    '@type': 'WebSite',
    '@id': `${site.domain}/#website-${locale}`,
    url: new URL(localizedPath('/', locale), site.domain).toString(),
    name: pickSiteName(site, locale),
    alternateName: locale === 'en' ? site.siteName : site.siteEnglishName,
    description: pickSiteTagline(site, locale),
    inLanguage: locale === 'en' ? 'en' : 'zh-CN',
    publisher: { '@id': `${site.domain}/#organization` },
  };
}

export function breadcrumbNode(items: BreadcrumbItem[], origin: string) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: new URL(item.path, origin).toString(),
    })),
  };
}

export function faqNode(faqs: FaqItem[]) {
  return {
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: f.answer,
      },
    })),
  };
}

export function buildHomeJsonLd(site: SiteConfig, issue: EnrichedIssue, faqs: FaqItem[], locale: Locale) {
  const issueCopy = pickIssueCopy(issue, locale);
  const homeUrl = new URL(localizedPath('/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      webSiteNode(site, locale),
      {
        '@type': 'ItemList',
        name: `${pickSiteName(site, locale)} · ${issueCopy.title}`,
        description: pickSiteTagline(site, locale),
        url: homeUrl,
        numberOfItems: issue.entries.length,
        itemListElement: issue.entries.map((entry) => {
          const pCopy = pickPersonCopy(entry.person, locale);
          return {
            '@type': 'ListItem',
            position: entry.rank,
            url: new URL(localizedPath(`/people/${entry.personId}/`, locale), site.domain).toString(),
            item: {
              '@type': 'Person',
              name: pCopy.name,
              alternateName: entry.person.handle,
              url: new URL(localizedPath(`/people/${entry.personId}/`, locale), site.domain).toString(),
            },
          };
        }),
      },
      faqNode(faqs),
    ],
  };
}

export function resolvePersonLastmod(
  person: {
    metricsCapturedAt?: string | null;
    evidences?: Array<{ metricsCapturedAt?: string | null }>;
    reproductions?: Array<{ metricsCapturedAt?: string | null }>;
    oliverNote?: { testedAt?: string | null } | null;
  },
  fallback: string
): string {
  const dates = [
    person.metricsCapturedAt,
    ...(person.evidences ?? []).map((e) => e.metricsCapturedAt),
    ...(person.reproductions ?? []).map((r) => r.metricsCapturedAt),
    person.oliverNote?.testedAt,
  ].filter((d): d is string => Boolean(d));
  return dates.sort().at(-1) ?? fallback;
}

export function buildModelsFaqs(models: ModelsLeaderboard, locale: Locale): FaqItem[] {
  const chinaOrgs = [...new Set(models.entries.filter((e) => e.country === 'China').map((e) => e.organization))];
  const budgetCount = models.entries.filter((e) => e.inputPricePerM !== null && e.inputPricePerM <= 2).length;
  const chinaLabsTextZh = chinaOrgs.length > 0 ? `（涵盖 ${chinaOrgs.join('、')} 等厂商）` : '';
  const chinaLabsTextEn = chinaOrgs.length > 0 ? ` (including ${chinaOrgs.join(', ')})` : '';

  if (locale === 'en') {
    return [
      {
        question: 'Where do the ECI scores and API pricing on the AI Model Leaderboard come from?',
        answer: `Capability scores come from Epoch AI's CC BY 4.0 Epoch Capabilities Index (ECI) with 95% confidence intervals, joined with live per-million-token pricing and context specs from the OpenRouter Models API. The dataset syncs daily at 08:30 CST (latest sync: ${models.capturedDate}, tracking ${models.stats.totalModels} models with ${models.stats.pricedCount} live API price feeds).`,
      },
      {
        question: 'How should overlapping ECI confidence intervals be interpreted when comparing models?',
        answer: 'ECI is a statistical composite across multiple public benchmarks rather than a single test score. When two models have overlapping 95% confidence intervals, their general capability is statistically close, so teams should weigh context length, latency, open-weights availability, and per-1M token cost alongside rank.',
      },
      {
        question: 'Does the leaderboard track open-weights and China-lab LLMs?',
        answer: `Yes. The current table tracks ${models.stats.openWeightsCount} open-weights models, ${models.stats.chineseLabCount} China-lab models${chinaLabsTextEn}, and ${budgetCount} budget-tier models priced at or below $2 per 1M input tokens. Use the filter bar above to isolate open weights, China labs, or low-cost models in one click.`,
      },
      {
        question: 'Why do some newly released models appear in the Recent Releases Radar instead of the main ECI table?',
        answer: 'Epoch AI only publishes an ECI score after running standardized multi-benchmark evaluations. Newly launched models listed on OpenRouter appear in the 30-day Recent Releases Radar with live API pricing and context specs until their official ECI evaluation is published.',
      },
    ];
  }

  return [
    {
      question: '大模型实测榜的 Epoch ECI 分数和 API 价格从哪里来？多久更新一次？',
      answer: `综合能力分数来自 Epoch AI 开源许可（CC BY 4.0）的 Epoch Capabilities Index（ECI）及 95% 置信区间，价格与上下文参数直连 OpenRouter 公开 Models API。榜单每日北京时间 08:30 自动同步（最新同步：${models.capturedDate}，收录 ${models.stats.totalModels} 款模型，其中 ${models.stats.pricedCount} 款含实时报价）。`,
    },
    {
      question: '两个模型的 ECI 分数只差 1–2 分，说明一定更强吗？',
      answer: '不一定。ECI 是跨多项公开基准的统计综合指数，当两款模型的 95% 置信区间明显重叠时，综合实力非常接近；工程选型时建议结合上下文窗口、输出速度、是否开源权重以及每百万 Token 成本综合判断。',
    },
    {
      question: '榜单里有哪些开源权重模型和国产大模型？支持国内直连筛选吗？',
      answer: `当前主榜收录 ${models.stats.openWeightsCount} 款开源权重模型、${models.stats.chineseLabCount} 款国产模型${chinaLabsTextZh}以及 ${budgetCount} 款输入价格 ≤ $2/1M Token 的高性价比模型。支持顶部一键筛选「开源权重」「国产模型」「高性价比」，也可开启页顶「仅国内直连」只看国内可直访官方入口的模型。`,
    },
    {
      question: '为什么部分刚发布的新模型在「近期新发雷达」而不在主榜 ECI 排名里？',
      answer: 'Epoch AI 需在完成多项公开基准评测后才会发布正式 ECI 分数。近 30 天内已在 OpenRouter 上线但尚未出 ECI 评分的新模型，会先收录在「近期新发雷达」中展示实时 API 定价与上下文规格，待正式得分公布后进入主榜。',
    },
  ];
}

export function buildPersonJsonLd(
  site: SiteConfig,
  profile: PersonProfile,
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const { person } = profile;
  const copy = pickPersonCopy(person, locale);
  const personUrl = new URL(localizedPath(`/people/${person.id}/`, locale), site.domain).toString();
  const fallbackDate = profile.history[profile.history.length - 1]?.publishedAt ?? '';
  const dateModified = resolvePersonLastmod(person, fallbackDate) || undefined;
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'ProfilePage',
        url: personUrl,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        dateModified,
        isPartOf: { '@id': `${site.domain}/#website-${locale}` },
        mainEntity: {
          '@type': 'Person',
          name: copy.name,
          alternateName: person.handle,
          description: copy.bio,
          url: personUrl,
          knowsAbout: copy.focusAreas,
          sameAs: person.links.map((l) => l.url),
        },
      },
    ],
  };
}

export function buildIssueJsonLd(
  site: SiteConfig,
  issue: EnrichedIssue,
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const copy = pickIssueCopy(issue, locale);
  const issueUrl = new URL(localizedPath(`/issues/${issue.id}/`, locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: `${pickSiteName(site, locale)} · ${copy.title}`,
        description: copy.editorialNote,
        url: issueUrl,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        datePublished: issue.publishedAt,
        temporalCoverage: `${issue.periodStart}/${issue.periodEnd}`,
        publisher: { '@id': `${site.domain}/#organization` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: issue.entries.length,
          itemListElement: issue.entries.map((entry) => ({
            '@type': 'ListItem',
            position: entry.rank,
            name: pickPersonCopy(entry.person, locale).name,
            url: new URL(localizedPath(`/people/${entry.personId}/`, locale), site.domain).toString(),
          })),
        },
      },
    ],
  };
}

export function buildTopicsIndexJsonLd(
  site: SiteConfig,
  topics: EnrichedTopic[],
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const url = new URL(localizedPath('/topics/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: locale === 'en' ? 'AI Practice Topics Index' : 'AI 实践主题索引',
        description: pickSiteTagline(site, locale),
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: topics.length,
          itemListElement: topics.map((t, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: pickTopicCopy(t, locale).name,
            url: new URL(localizedPath(`/topics/${t.slug}/`, locale), site.domain).toString(),
          })),
        },
      },
    ],
  };
}

export function buildTopicDetailJsonLd(
  site: SiteConfig,
  topic: EnrichedTopic,
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const copy = pickTopicCopy(topic, locale);
  const url = new URL(localizedPath(`/topics/${topic.slug}/`, locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: copy.name,
        description: copy.description,
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: topic.members.length,
          itemListElement: topic.members.map((m, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: pickPersonCopy(m.person, locale).name,
            url: new URL(localizedPath(`/people/${m.person.id}/`, locale), site.domain).toString(),
          })),
        },
      },
    ],
  };
}

export function buildMethodologyJsonLd(
  site: SiteConfig,
  latestPublishedAt: string,
  faqs: FaqItem[],
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const url = new URL(localizedPath('/methodology/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'Article',
        headline: locale === 'en' ? 'Public Scoring Methodology & Eligibility Rules' : '公开评分标准与方法论',
        description: pickSiteTagline(site, locale),
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        dateModified: latestPublishedAt,
        author: {
          '@type': 'Person',
          name: site.curator.name,
          url: site.curator.websiteUrl,
        },
        publisher: { '@id': `${site.domain}/#organization` },
      },
      faqNode(faqs),
    ],
  };
}

export function buildArchiveJsonLd(
  site: SiteConfig,
  issues: EnrichedIssue[],
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const url = new URL(localizedPath('/archive/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: locale === 'en' ? 'Monthly Editions Archive' : '往期月榜存档',
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: issues.length,
          itemListElement: issues.map((iss, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: pickIssueCopy(iss, locale).title,
            url: new URL(localizedPath(`/issues/${iss.id}/`, locale), site.domain).toString(),
          })),
        },
      },
    ],
  };
}

export function buildAboutJsonLd(site: SiteConfig, breadcrumbs: BreadcrumbItem[], locale: Locale) {
  const url = new URL(localizedPath('/about/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'AboutPage',
        name: locale === 'en' ? `About ${site.siteEnglishName}` : `关于 ${site.siteName}`,
        description: pickSiteTagline(site, locale),
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        mainEntity: { '@id': `${site.domain}/#organization` },
      },
    ],
  };
}

export function buildWatchlistJsonLd(
  site: SiteConfig,
  wl: WeeklyWatchlist,
  breadcrumbs: BreadcrumbItem[],
  locale: Locale,
  pathOverride?: string
) {
  const copy = pickWatchlistCopy(wl, locale);
  const url = new URL(pathOverride ?? localizedPath(`/watchlist/${wl.id}/`, locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: locale === 'en' ? `Weekly Watchlist · ${copy.weekLabel}` : `新晋观察名单 · ${copy.weekLabel}`,
        description: copy.editorialNote,
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        datePublished: wl.publishedAt,
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: wl.candidates.length,
          itemListElement: wl.candidates.map((c, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: locale === 'en' ? (c.i18n?.en?.name ?? c.name) : c.name,
            url: c.personId
              ? new URL(localizedPath(`/people/${c.personId}/`, locale), site.domain).toString()
              : c.profileUrl,
          })),
        },
      },
    ],
  };
}

export function buildModelsJsonLd(
  site: SiteConfig,
  models: ModelsLeaderboard,
  breadcrumbs: BreadcrumbItem[],
  locale: Locale,
  faqs?: FaqItem[]
) {
  const url = new URL(localizedPath('/models/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: locale === 'en' ? 'AI Model Leaderboard — Epoch ECI & Live API Pricing' : '大模型实测榜 — Epoch ECI 与实时 API 价格',
        description: locale === 'en' ? models.methodology.summaryEn : models.methodology.summary,
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        dateModified: models.capturedDate,
        publisher: { '@id': `${site.domain}/#organization` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: Math.min(30, models.entries.length),
          itemListElement: models.entries.slice(0, 30).map((m) => ({
            '@type': 'ListItem',
            position: m.rank,
            name: `${m.name} (${m.organization}) — ECI ${m.eciScore}`,
            url: m.sourceUrl,
          })),
        },
      },
      {
        '@type': 'Dataset',
        name:
          locale === 'en'
            ? 'AI Model Leaderboard — Epoch ECI & Live OpenRouter API Pricing'
            : 'AI实践榜大模型实测与实时 API 定价数据集',
        description: locale === 'en' ? models.methodology.summaryEn : models.methodology.summary,
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        dateModified: models.capturedDate,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        isAccessibleForFree: true,
        creator: { '@id': `${site.domain}/#organization` },
        distribution: [
          {
            '@type': 'DataDownload',
            encodingFormat: 'text/plain',
            contentUrl: `${site.domain}/llms.txt`,
          },
        ],
        variableMeasured: [
          'Epoch Capabilities Index (ECI)',
          'Input API Price per 1M tokens (USD)',
          'Output API Price per 1M tokens (USD)',
          'Context Window Length (tokens)',
        ],
      },
      ...(faqs && faqs.length > 0 ? [faqNode(faqs)] : []),
    ],
  };
}

export function buildDigestJsonLd(
  site: SiteConfig,
  digest: DailyDigest,
  items: DigestItem[],
  breadcrumbs: BreadcrumbItem[],
  locale: Locale
) {
  const url = new URL(localizedPath('/digest/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'CollectionPage',
        name: locale === 'en' ? 'AI Daily Digest — Primary Lab & Builder Updates' : 'AI 精选动态 — 一手官方发布与工程实践',
        description:
          locale === 'en'
            ? `Daily primary-source AI updates synced across ${digest.sources.length} official blogs, research papers, and practitioner feeds.`
            : `每日同步 ${digest.sources.length} 个官方博客、研究论文与实践者一手信源的高信噪比 AI 精选动态。`,
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        dateModified: digest.capturedDate,
        publisher: { '@id': `${site.domain}/#organization` },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: items.length,
          itemListElement: items.map((item, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: locale === 'en' ? (item.i18n?.en?.title ?? item.title) : item.title,
            url: item.url,
          })),
        },
      },
    ],
  };
}

export function buildSubscribeJsonLd(site: SiteConfig, breadcrumbs: BreadcrumbItem[], locale: Locale) {
  const url = new URL(localizedPath('/subscribe/', locale), site.domain).toString();
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organizationNode(site),
      breadcrumbNode(breadcrumbs, site.domain),
      {
        '@type': 'WebPage',
        name: locale === 'en' ? 'Subscribe to Daily AI Digest & Model Alerts' : '免费订阅每日 AI 精选与模型榜推送',
        description:
          locale === 'en'
            ? 'Free daily or weekly AI briefings via Email (Double Opt-in), Feishu / WeCom / DingTalk group bot webhooks, and RSS feeds.'
            : '免费订阅 allin2088 每日 AI 精选与模型榜推送，支持邮箱双确认、飞书/企业微信/钉钉群机器人与 RSS。',
        url,
        inLanguage: locale === 'en' ? 'en' : 'zh-CN',
        isPartOf: { '@id': `${site.domain}/#website-${locale}` },
      },
    ],
  };
}
