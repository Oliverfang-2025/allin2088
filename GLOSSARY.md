# AI实践榜（AI Practitioners Index）

`allin2088.com` 的核心领域语言。本站是一份以公开可核验数据驱动的双语月度出版物，围绕亲手实战的 AI 实践者建立评分、认证与可视化索引。

## Language

### 榜单核心实体

**Practitioner（实践者）**:
因亲手实战并产出可复现公开成果而被纳入评估与排名的个体构建者，而非搬运者或纯观点输出者。
_Avoid_: Influencer, KOL, 博主, 用户, account

**Monthly Issue（月度榜单）**:
按月发布的永久排行快照，基于近 90 天公开证据窗口对上榜 **Practitioner（实践者）** 进行统一计分与排名。
_Avoid_: Report, batch, 榜单导出

**Benchmark Practitioner（一号标杆）**:
在 **Monthly Issue（月度榜单）** 中作为方法论参照标杆展示的代表性 **Practitioner（实践者）**。
_Avoid_: Featured user, 推荐位

### 评分与认证维度

**Reproducibility（可复现性）**:
满分 40 分的首要评分维度，衡量 **Practitioner（实践者）** 是否提供可直接复制的提示词或代码、量化结果及独立第三方复现证据。
_Avoid_: 质量分, 教程分

**Impact（受益规模）**:
满分 30 分的传播实用性维度，以原帖收藏数或独立开源仓库 Star 数衡量实际复用规模，不以点赞数或粉丝数计分。
_Avoid_: 热度, 流量, 影响力分, virality

**90-Day Consistency（90天持续性）**:
满分 20 分的近期活跃维度，衡量 **Practitioner（实践者）** 在近 90 天窗口内的持续实战产出密度。
_Avoid_: 活跃度, 发帖频率

**Curated Field-Test（精选实测）**:
经核验的精选创作者亲手复现某位 **Practitioner（实践者）** 的提示词或工作流并附公开证据链接后授予的二级认证与 +10 加分项。
_Avoid_: 精选徽章, 官方推荐, verified badge, Oliver 实测（旧称）

### 首页展示界面概念

**Score Space（三维评分空间）**:
嵌入双语首页报头的实时交互三维坐标视图，将当期 **Monthly Issue（月度榜单）** 中的每位 **Practitioner（实践者）** 按 **Reproducibility（可复现性）**、**Impact（受益规模）** 与 **90-Day Consistency（90天持续性）** 三轴实时映射，并突出 **Curated Field-Test（精选实测）** 状态。
_Avoid_: 3D 装饰块, 3D Hero, 装饰球, 3D 星图

**Ranking Board（榜单主表）**:
首页与月榜页中支持筛选、搜索和按维度排序的结构化 **Practitioner（实践者）** 排行列表。
_Avoid_: 表格组件, 列表区

### 月度治理与发布流程

**Watchlist（新晋观察名单）**:
收录已过亲手实战门槛但公开证据或复现反馈尚不足以进入正式 **Monthly Issue（月度榜单）** 的潜力构建者蓄水池，作为下一期月榜的候选上游。
_Avoid_: 候补名单, 推荐榜, 备份列表

**Rubric Version（评分标准版本）**:
标记在每期 **Monthly Issue（月度榜单）** 上的公开计分规章版本号（自 `1.0` 起），确保历史榜单始终可按发布当时的精确口径审计回溯。
_Avoid_: 规则草稿, 权重配置

**Tie-Breaker（同分排序规则）**:
两位 **Practitioner（实践者）** 总分相同时的确定性排位次序，依次比较 **Reproducibility（可复现性）**、**Curated Field-Test（精选实测）**、**Impact（受益规模）**、**90-Day Consistency（90天持续性）** 与第三方复现条数。
_Avoid_: 并列排名, 手动微调顺序

**Release Train（月度发布列车）**:
以北京时间（`Asia/Shanghai`）每月 1 日 09:00 为发布节点的固定 T-6 至 T-0 编审节奏（25 日冻结初评、26–28 日核验双语、29–30 日主理人终审、1 日发布）。
_Avoid_: 不定期更新, 月底补发

**Correction Entry（公开勘误记录）**:
当已冻结的往期 **Monthly Issue（月度榜单）** 发现严重事实错误时，显式追加在当期快照中的带日期勘误说明，用于替代静默篡改历史数据。
_Avoid_: 热修复, 静默改分

