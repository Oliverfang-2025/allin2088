import {
  siteSchema,
  personSchema,
  issueSchema,
  watchlistSchema,
} from './lib/validate-core.mjs';

function describeSchema(schema) {
  const def = schema._def;
  switch (def.typeName) {
    case 'ZodOptional':
      return { ...describeSchema(def.innerType), optional: true };
    case 'ZodNullable':
      return { ...describeSchema(def.innerType), nullable: true };
    case 'ZodLiteral':
      return { const: def.value };
    case 'ZodEnum':
      return { enum: def.values };
    case 'ZodBoolean':
      return { type: 'boolean' };
    case 'ZodString': {
      const out = { type: 'string' };
      for (const c of def.checks || []) {
        if (c.kind === 'min') out.minLength = c.value;
        if (c.kind === 'max') out.maxLength = c.value;
        if (c.kind === 'regex') out.pattern = c.regex.source;
        if (c.kind === 'url') out.format = 'uri';
        if (c.kind === 'email') out.format = 'email';
      }
      return out;
    }
    case 'ZodNumber': {
      const out = { type: 'number' };
      for (const c of def.checks || []) {
        if (c.kind === 'int') out.type = 'integer';
        if (c.kind === 'min') out.minimum = c.value;
        if (c.kind === 'max') out.maximum = c.value;
      }
      return out;
    }
    case 'ZodArray': {
      const out = { type: 'array', items: describeSchema(def.type) };
      if (def.minLength) out.minItems = def.minLength.value;
      if (def.maxLength) out.maxItems = def.maxLength.value;
      return out;
    }
    case 'ZodObject': {
      const shape = def.shape();
      const properties = {};
      const required = [];
      for (const [k, v] of Object.entries(shape)) {
        const desc = describeSchema(v);
        if (!desc.optional) required.push(k);
        delete desc.optional;
        properties[k] = desc;
      }
      return {
        type: 'object',
        additionalProperties: def.unknownKeys !== 'strict',
        required,
        properties,
      };
    }
    case 'ZodEffects':
      return describeSchema(def.schema);
    default:
      return { type: def.typeName };
  }
}

export function buildSchemaSnapshot() {
  return {
    sourceOfTruth: 'scripts/lib/validate-core.mjs',
    files: {
      'data/site.json': describeSchema(siteSchema),
      'data/people/<id>.json': describeSchema(personSchema),
      'data/issues/YYYY-MM.json': describeSchema(issueSchema),
      'data/watchlist/YYYY-wWW.json': describeSchema(watchlistSchema),
    },
    crossFileInvariants: [
      'Filename stem must equal internal id for people/<id>.json, issues/YYYY-MM.json, and watchlist/YYYY-wWW.json',
      'issue.entries[].rank must be contiguous 1..N with non-increasing scores.total and unique existing personId',
      'If any of r1Copyable/r2Data/r3ThirdParty is set, all three must be set and sum to scores.reproducibility',
      'scores.total must equal round1(reproducibility + impact + consistency + oliverBonus)',
      'oliverTested=false => oliverBonus=0; oliverTested=true => oliverBonus in [1, 10] and person.oliverNote required',
      'issueNumber must strictly increase across issues sorted by YYYY-MM',
      'Non-demo issue/watchlist cannot reference a person with isDemo=true',
      'Published non-demo latest issue cannot keep site.statusBanner enabled with tone draft/demo',
      'Unfetched bookmarks/stars must be null (not 0 when metricsNote states unfetched)',
      'watchlist estimatedScore.total must equal round1(reproducibility + impact + consistency)',
    ],
  };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('print-schema.mjs')) {
  const target = process.argv[2];
  const snapshot = buildSchemaSnapshot();
  if (target) {
    const matchKey = Object.keys(snapshot.files).find((k) => k.includes(target));
    if (!matchKey) {
      console.error(`Unknown schema target "${target}". Available: site, people, issues, watchlist`);
      process.exit(1);
    }
    console.log(JSON.stringify({ file: matchKey, schema: snapshot.files[matchKey] }, null, 2));
  } else {
    console.log(JSON.stringify(snapshot, null, 2));
  }
}
