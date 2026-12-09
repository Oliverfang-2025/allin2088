export const CN_DIRECT_HOST_SUFFIXES = [
  'qbitai.com',
  'infoq.cn',
  'oschina.net',
  'ruanyifeng.com',
  'juejin.cn',
  'zhihu.com',
  'mp.weixin.qq.com',
  'gitee.com',
  'csdn.net',
  '36kr.com',
  'modelscope.cn',
  'deepseek.com',
  'aliyun.com',
  'alibabacloud.com',
  'bigmodel.cn',
  'moonshot.cn',
  'minimaxi.com',
  'tencent.com',
  'baidu.com',
  'volcengine.com',
  'stepfun.com',
  'baichuan-ai.com',
  'lingyiwanwu.com',
  'xfyun.cn',
  'sensetime.com',
  'allin2088.com',
];

export const CN_LAB_DIRECT_LINKS = {
  qwen: {
    openUrl: 'https://modelscope.cn/organization/Qwen',
    apiUrl: 'https://tongyi.aliyun.com/',
    labelOpenZh: '魔搭开源',
    labelApiZh: '通义官网',
  },
  deepseek: {
    openUrl: 'https://modelscope.cn/organization/deepseek-ai',
    apiUrl: 'https://www.deepseek.com/',
    labelOpenZh: '魔搭开源',
    labelApiZh: 'DeepSeek 官网',
  },
  moonshot: {
    openUrl: 'https://modelscope.cn/organization/moonshotai',
    apiUrl: 'https://platform.moonshot.cn/',
    labelOpenZh: '魔搭开源',
    labelApiZh: 'Kimi 开放平台',
  },
  zhipu: {
    openUrl: 'https://modelscope.cn/organization/ZhipuAI',
    apiUrl: 'https://open.bigmodel.cn/',
    labelOpenZh: '魔搭开源',
    labelApiZh: '智谱开放平台',
  },
  minimax: {
    openUrl: 'https://modelscope.cn/organization/MiniMax',
    apiUrl: 'https://www.minimaxi.com/',
    labelOpenZh: '魔搭开源',
    labelApiZh: 'MiniMax 官网',
  },
  tencent: {
    openUrl: 'https://modelscope.cn/organization/Tencent',
    apiUrl: 'https://hunyuan.tencent.com/',
    labelOpenZh: '魔搭开源',
    labelApiZh: '腾讯混元官网',
  },
  baidu: {
    openUrl: 'https://cloud.baidu.com/product/wenxinworkshop',
    apiUrl: 'https://cloud.baidu.com/product/wenxinworkshop',
    labelOpenZh: '百度千帆官网',
    labelApiZh: '百度千帆官网',
  },
  bytedance: {
    openUrl: 'https://modelscope.cn/organization/ByteDance-Seed',
    apiUrl: 'https://www.volcengine.com/product/doubao',
    labelOpenZh: '魔搭开源',
    labelApiZh: '豆包 / 火山引擎',
  },
  inclusionai: {
    openUrl: 'https://modelscope.cn/organization/inclusionAI',
    apiUrl: 'https://modelscope.cn/organization/inclusionAI',
    labelOpenZh: '魔搭开源',
    labelApiZh: '魔搭开源',
  },
  stepfun: {
    openUrl: 'https://platform.stepfun.com/',
    apiUrl: 'https://platform.stepfun.com/',
    labelOpenZh: '阶跃星辰官网',
    labelApiZh: '阶跃星辰官网',
  },
};

const OPENROUTER_PREFIX_TO_LAB = {
  qwen: 'qwen',
  deepseek: 'deepseek',
  moonshotai: 'moonshot',
  'z-ai': 'zhipu',
  minimax: 'minimax',
  tencent: 'tencent',
  baidu: 'baidu',
  bytedance: 'bytedance',
  stepfun: 'stepfun',
};

const ORG_REGEX_TO_LAB = [
  [/alibaba|qwen|通义|千问/i, 'qwen'],
  [/deepseek|深度求索/i, 'deepseek'],
  [/moonshot|kimi|月之暗面/i, 'moonshot'],
  [/z\.ai|zhipu|glm|智谱/i, 'zhipu'],
  [/minimax/i, 'minimax'],
  [/tencent|hunyuan|腾讯|混元/i, 'tencent'],
  [/baidu|ernie|百度|文心/i, 'baidu'],
  [/bytedance|doubao|seed|字节|豆包/i, 'bytedance'],
  [/inclusionai|ant group|蚂蚁/i, 'inclusionai'],
  [/stepfun|阶跃/i, 'stepfun'],
];

const HF_AUTHOR_TO_MODELSCOPE = {
  Qwen: 'https://modelscope.cn/organization/Qwen',
  'deepseek-ai': 'https://modelscope.cn/organization/deepseek-ai',
  moonshotai: 'https://modelscope.cn/organization/moonshotai',
  'zai-org': 'https://modelscope.cn/organization/ZhipuAI',
  MiniMaxAI: 'https://modelscope.cn/organization/MiniMax',
  inclusionAI: 'https://modelscope.cn/organization/inclusionAI',
  'ByteDance-Seed': 'https://modelscope.cn/organization/ByteDance-Seed',
  tencent: 'https://modelscope.cn/organization/Tencent',
};

/**
 * @param {string | null | undefined} rawUrl
 * @returns {'cn-direct' | 'global-only'}
 */
export function classifyUrlAccess(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return 'global-only';
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return 'global-only';
    const host = parsed.hostname.toLowerCase();
    for (const suffix of CN_DIRECT_HOST_SUFFIXES) {
      if (host === suffix || host.endsWith(`.${suffix}`)) {
        return 'cn-direct';
      }
    }
    return 'global-only';
  } catch {
    return 'global-only';
  }
}

/**
 * @param {{ organization?: string; openRouterId?: string | null; isOpenWeights?: boolean }} [params]
 * @returns {{ url: string; labelZh: string } | null}
 */
export function resolveChinaModelDirectLink({ organization = '', openRouterId = null, isOpenWeights = false } = {}) {
  let labKey = null;
  if (openRouterId && typeof openRouterId === 'string') {
    const prefix = openRouterId.split('/')[0]?.toLowerCase() ?? '';
    if (OPENROUTER_PREFIX_TO_LAB[prefix]) {
      labKey = OPENROUTER_PREFIX_TO_LAB[prefix];
    }
  }
  if (!labKey && organization) {
    for (const [re, key] of ORG_REGEX_TO_LAB) {
      if (re.test(organization)) {
        labKey = key;
        break;
      }
    }
  }
  if (!labKey) return null;
  const cfg = CN_LAB_DIRECT_LINKS[labKey];
  if (!cfg) return null;
  return {
    url: isOpenWeights ? cfg.openUrl : cfg.apiUrl,
    labelZh: isOpenWeights ? cfg.labelOpenZh : cfg.labelApiZh,
  };
}

export function resolveCnHfModelMirror(author) {
  if (!author || typeof author !== 'string') return null;
  return HF_AUTHOR_TO_MODELSCOPE[author] ?? null;
}

/**
 * @param {string | null | undefined} url
 * @param {string | null | undefined} [cnDirectUrl]
 * @returns {'cn-direct' | 'global-only'}
 */
export function resolveItemAccess(url, cnDirectUrl = null) {
  if (cnDirectUrl && classifyUrlAccess(cnDirectUrl) === 'cn-direct') return 'cn-direct';
  return classifyUrlAccess(url);
}
