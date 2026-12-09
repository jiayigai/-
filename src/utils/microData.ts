export interface WikiArticle {
  title: string;
  extract: string;
  thumb?: string;
  url: string;
  offline?: boolean;
}

export interface TravelSpot {
  name: string;
  lat: number;
  lng: number;
  tip: string;
}

export interface IeltsPrompt {
  type: 'speaking' | 'writing';
  part: string;
  q: string;
  hints: string;
  answer: string;
  exprs: string[];
}

export interface FinCompany {
  name: string;
  code: string;
  chapters: string[];
  focus: string;
}

export interface MicroKnowledgeItem {
  title: string;
  category: string;
  body: string;
  takeaway: string;
}

export interface MicroPainting {
  title: string;
  artist: string;
  year: string;
  museum: string;
  palette: [string, string, string, string];
  story: string;
  url: string;
}

export interface MicroJoke {
  title: string;
  setup: string;
  punchline: string;
}

export interface MicroPoem {
  title: string;
  author: string;
  era: string;
  lines: string[];
  note: string;
}

export interface MicroSpecies {
  name: string;
  latin: string;
  group: string;
  habitat: string;
  superpower: string;
  fact: string;
  url: string;
}

export const MICRO_WIKI_FALLBACK: WikiArticle[] = [
  {
    title: '费米悖论',
    extract: '费米悖论阐述的是对地外文明存在性的过高估计和缺少相关证据之间的矛盾。银河系拥有数千亿颗恒星，按概率推算应存在大量外星文明，但人类至今尚未观测到确凿信号。',
    url: 'https://zh.wikipedia.org/wiki/%E8%B4%B9%E7%B1%B3%E6%82%96%E8%AE%BA',
  },
  {
    title: '复利效应',
    extract: '复利是指利息不仅按本金计算，还把前期累积的利息并入本金继续计息。在投资、习惯养成与知识积累中均呈指数级放大。',
    url: 'https://zh.wikipedia.org/wiki/%E5%A4%8D%E5%88%A9',
  },
  {
    title: '睡眠周期',
    extract: '人类夜间睡眠由约 90 分钟的周期循环组成，包含非快速眼动睡眠（浅睡与深睡）和快速眼动睡眠（REM，主要做梦与记忆巩固阶段）。在周期末醒来通常更清醒。',
    url: 'https://zh.wikipedia.org/wiki/%E7%9D%A1%E7%9C%A0',
  },
  {
    title: '都江堰',
    extract: '都江堰建于公元前 256 年，由秦国蜀郡太守李冰父子主持修建，是世界上迄今为止年代最久、唯一留存、仍在一直使用的无坝引水宏大水利工程。',
    url: 'https://zh.wikipedia.org/wiki/%E9%83%BD%E6%B1%9F%E5%A0%B0',
  },
];

export const MICRO_TRAVEL_SPOTS: TravelSpot[] = [
  { name: '重庆 · 洪崖洞与千厮门大桥', lat: 29.563, lng: 106.5794, tip: '8D 魔幻立体山城，俯瞰嘉陵江夜景与穿楼轻轨。' },
  { name: '成都 · 宽窄巷子与人民公园', lat: 30.6634, lng: 104.0533, tip: '川西院落慢生活，喝盖碗茶感受成都烟火气。' },
  { name: '四川 · 稻城亚丁', lat: 28.4633, lng: 100.3458, tip: '三座雪山与牛奶海，高原极致的蓝与白。' },
  { name: '日本 · 京都岚山渡月桥', lat: 35.0129, lng: 135.6777, tip: '竹林小径、桂川与山色，适合眼酸时静静放空。' },
  { name: '瑞士 · 劳特布龙嫩瀑布镇', lat: 46.5935, lng: 7.9091, tip: '阿尔卑斯 U 型冰川山谷，72 条瀑布从悬崖倾泻而下。' },
  { name: '冰岛 · 雷克雅未克与黄金圈', lat: 64.1466, lng: -21.9426, tip: '极光、间歇泉与火山地貌，地球最像外星的角落。' },
  { name: '挪威 · 盖朗厄尔峡湾', lat: 62.1008, lng: 7.2059, tip: '深邃碧蓝的北欧峡湾与盘山公路。' },
  { name: '新西兰 · 皇后镇瓦卡蒂普湖', lat: -45.0312, lng: 168.6626, tip: '南阿尔卑斯雪山倒映在清澈湖面。' },
  { name: '意大利 · 罗马斗兽场周边街景', lat: 41.8902, lng: 12.4922, tip: '两千年前的古罗马露天广场与石板街道。' },
  { name: '泰国 · 清迈古城', lat: 18.7883, lng: 98.9853, tip: '慢节奏寺庙、咖啡馆与素贴山日落。' },
];

export const MICRO_IELTS_PROMPTS: IeltsPrompt[] = [
  {
    type: 'speaking',
    part: '口语 · Part 1',
    q: 'Do you prefer to spend your free time alone or with other people? Why?',
    hints: '结构：直接表态（偏向独处/两者结合）→ 举 1 个具体日常场景 → 补一句社交补充。',
    answer: 'I generally lean toward spending my downtime alone, especially after a packed workday. Having quiet hours lets me recharge by reading, working out, or practicing music at my own pace. That said, I still enjoy catching up with close friends over hotpot on weekends—it strikes a healthy balance between solitude and connection.',
    exprs: ['lean toward + 动名词（倾向于）', 'recharge my batteries（充电恢复精力）', 'strike a healthy balance between A and B（在两者间取得平衡）'],
  },
  {
    type: 'speaking',
    part: '口语 · Part 1',
    q: 'What kind of daily routine helps you stay productive?',
    hints: '提到早起锚点、核心三件事、5 分钟碎片微休，突出可持续性。',
    answer: 'Sticking to a simple morning anchor works wonders for me. I avoid scrolling on my phone for the first 30 minutes after waking up and jot down three non-negotiable tasks for the day. During work, I also take short five-minute micro-breaks to stretch and rest my eyes, which keeps my focus sharp without burning out.',
    exprs: ['work wonders for me（对我非常管用）', 'non-negotiable tasks（必须完成的核心任务）', 'without burning out（不会精疲力竭）'],
  },
  {
    type: 'speaking',
    part: '口语 · Part 2',
    q: 'Describe a place in your country that you would like to visit in the future.',
    hints: '可直接套用「川渝旅游」：位置 → 吸引你的点（美食+山城夜景）→ 打算怎么玩。',
    answer: 'One destination high on my bucket list is the Sichuan–Chongqing region in southwestern China. I have been fascinated by Chongqing’s dramatic cyberpunk skyline and multi-layered bridges, as well as Chengdu’s laid-back teahouse culture. When I go, I want to spend a week wandering through old alleys, sampling authentic spicy hotpot, and taking a side trip to the snow-capped mountains nearby. It feels like the ideal blend of vibrant city life and stunning nature.',
    exprs: ['high on my bucket list（在我的必去清单前列）', 'laid-back teahouse culture（悠闲的茶馆文化）', 'the ideal blend of A and B（A 与 B 的理想融合）'],
  },
  {
    type: 'speaking',
    part: '口语 · Part 2',
    q: 'Describe a positive habit you recently developed.',
    hints: '讲清楚：是什么习惯 → 怎么降低启动阻力 → 带来的具体变化。',
    answer: 'Over the past few months, I have built the habit of tracking my daily routines with a point-and-reward system. Instead of aiming for perfection, I set realistic caps and give myself grace on busy duty days. Surprisingly, turning self-discipline into a light game removed a lot of guilt and made exercising, reading, and sleeping on time feel genuinely rewarding.',
    exprs: ['give myself grace（给自己留出宽容余地）', 'turn A into a light game（把 A 变成轻松的游戏）', 'genuinely rewarding（真正有正反馈/值得的）'],
  },
  {
    type: 'writing',
    part: '写作 · Task 2 议论文',
    q: 'Some people believe that remote work improves work-life balance, while others argue it blurs the boundary between work and personal life. Discuss both views and give your own opinion.',
    hints: '四段式：引言改写+立场 → 正方（省通勤、弹性安排）→ 反方（随时在线、孤独感）→ 结论（关键在个人边界与异步规范）。',
    answer: 'Working from home has reshaped modern employment, sparking debate over whether it enhances or undermines personal well-being. Proponents rightly point out that eliminating daily commutes frees up valuable hours for exercise, family, and rest, allowing employees to tailor schedules to their peak energy periods. Conversely, critics warn that when the living room doubles as an office, workers often feel pressured to answer messages after hours, leading to chronic fatigue. In my view, remote work is a net positive, provided organizations establish clear offline hours and individuals maintain dedicated workspaces to mentally switch off.',
    exprs: ['spark debate over whether...（引发关于……的争论）', 'eliminate daily commutes（省去日常通勤）', 'double as an office（兼作办公室）', 'a net positive, provided...（总体利大于弊，前提是……）'],
  },
  {
    type: 'writing',
    part: '写作 · Task 2 议论文',
    q: 'In many cities, people are spending more time on short-form videos than reading books. What are the causes of this trend, and what measures can encourage deeper reading?',
    hints: '原因：算法即时多巴胺 + 碎片时间疲惫；对策：把阅读拆成 5 分钟微模块 + 减少手机干扰。',
    answer: 'The surge in short-form video consumption at the expense of reading stems largely from algorithmic design and modern mental fatigue. Platforms deliver instant dopamine hits with zero cognitive friction, making them irresistible to exhausted commuters and workers. To reverse this shift, individuals can lower the barrier to reading by breaking books into ten-page daily micro-sessions and keeping phones out of reach before bedtime. At a broader level, libraries and publishers can promote curated summaries and audio companions that bridge the gap between bite-sized content and deep reading.',
    exprs: ['at the expense of...（以牺牲……为代价）', 'instant dopamine hits（即时多巴胺刺激）', 'lower the barrier to...（降低……的门槛）', 'bridge the gap between A and B（弥合 A 与 B 之间的鸿沟）'],
  },
];

export const MICRO_FIN_COMPANIES: FinCompany[] = [
  {
    name: '海天味业',
    code: '603288',
    chapters: ['第三节 管理层讨论与分析（分品类酱油/蚝油/调味酱营收与毛利率）', '主营业务分析 · 经销商数量净增减变动表', '合并现金流量表 · 经营活动现金流净额 vs 净利润比值'],
    focus: '看品类增速恢复、经销商渠道库存与大豆/包材成本对毛利率的影响。',
  },
  {
    name: '福耀玻璃',
    code: '600660',
    chapters: ['第三节 管理层讨论与分析（高附加值天幕/HUD玻璃占比）', '分地区营业收入表（海外市场增速与毛利率）', '资本开支与在建工程附注（北美/安徽扩产进度）'],
    focus: '看全球单一细分龙头毛利率韧性与高附加值产品单车价值量提升。',
  },
  {
    name: '中国神华',
    code: '601088',
    chapters: ['经营情况讨论 · 煤炭/发电/铁路/港口分部利润贡献', '现金流与分红方案（自由现金流与股息率覆盖度）', '煤炭长协比例与单位自产煤生产成本表'],
    focus: '看煤电运一体化盈利稳定性、高股息安全垫与资本开支节奏。',
  },
  {
    name: '中国移动',
    code: '600941',
    chapters: ['董事长报告书（资本开支 CapEx 指引与派息率承诺）', '业务概览 · 政企市场与移动云/AI 收入增速', '自由现金流（经营现金流 − 资本开支）趋势'],
    focus: '看 CapEx 见顶回落转自由现金流的逻辑，以及云业务增速。',
  },
  {
    name: '阳光电源',
    code: '300274',
    chapters: ['分产品营收与毛利率（光伏逆变器 vs 储能系统）', '分地区营收（海外高毛利市场占比）', '资产负债表 · 应收账款、存货跌价准备与合同负债'],
    focus: '看逆变器与大储出海高毛利结构，核查应收账款与存货健康度。',
  },
  {
    name: '比亚迪',
    code: '002594',
    chapters: ['产销量快报与单车收入/单车净利润拆解', '研发费用（费用化 vs 资本化比例）与海外销量占比', '应付账款/应付票据与经营现金流质量'],
    focus: '看垂直整合单车净利韧性、海外出口放量与高端车型结构。',
  },
  {
    name: '阿里巴巴',
    code: '09988',
    chapters: ['分部业绩 · 淘天集团 CMR 增速与 EBITA 利润率', '云智能集团 · AI 相关产品收入增速与利润率', '股份回购进展与自由现金流变动'],
    focus: '看淘天商业化率企稳、阿里云 AI 盈利拐点与股东回报力度。',
  },
  {
    name: '紫金矿业',
    code: '601899',
    chapters: ['矿产品产量与单位销售成本表（矿产铜/矿产金）', '重大并购与重点在建矿山投产时间表', '资产负债率与财务费用变动'],
    focus: '看铜金产量成长性、单位开采成本优势与逆周期并购兑现。',
  },
];

// 6 NEW CURATED MICRO-BREAK POOLS
export const MICRO_LIFE_TIPS: MicroKnowledgeItem[] = [
  {
    title: '白鞋网面发黄怎么还原',
    category: '衣物鞋履护理',
    body: '白鞋洗完发黄多半是洗衣液碱性残留遇阳光氧化所致。刷洗后用清水彻底漂净，再用干净卫生纸严密包裹鞋面阴干，纸巾的毛细作用会把残留色素吸出来。',
    takeaway: '记住：洗白鞋用中性清洁剂，最后贴一层白纸巾阴干。',
  },
  {
    title: '眼镜片防起雾与去油膜',
    category: '日常护理',
    body: '干布直接擦镜片会把微尘当砂纸刮花镀膜。正确步骤是先用常温清水冲掉浮尘，滴一滴稀释中性洗洁精轻揉，再用流动水冲净，用柔软纸巾按压吸干水珠。',
    takeaway: '先冲水再擦拭，镜片寿命能延长两倍以上。',
  },
  {
    title: '手机充电线不折断的小习惯',
    category: '数码保养',
    body: '90% 的数据线破皮发生在插头根部弯折处。插拔时捏住硬质插头外壳而非拉扯线身；在床头充电时不要一边卧躺一边把接口顶在胸口弯成 90°。',
    takeaway: '捏插头不拉线，且不躺着边充边玩手机。',
  },
  {
    title: '枕头高度与颈椎曲度',
    category: '睡眠环境',
    body: '仰睡时枕头压实后的高度约等于自己一拳高（8–10cm），重点承托颈后空隙而不是只垫后脑勺；侧睡时高度应约等于一侧肩宽，保持颈椎与胸椎呈一条直线。',
    takeaway: '枕头其实是用来「垫脖子」而不是只垫头的。',
  },
  {
    title: '不锈钢锅防粘的「水珠测试」',
    category: '厨房技巧',
    body: '开中火干烧不锈钢锅 1–2 分钟，滴几滴水进去：如果水珠瞬间散开滋滋冒烟说明温度不够；如果水珠像水银一样滚圆滑动（莱顿弗罗斯特效应），转小火倒油即可物理不粘。',
    takeaway: '水珠滚圆再倒油，煎蛋煎鸡胸都不会糊底。',
  },
  {
    title: '晚上换上专属睡衣的心理锚点',
    category: '节律仪式',
    body: '大脑极度依赖环境线索切换状态。回到家洗漱后换上松软干净的专属睡衣，就是在向神经系统发出明确信号：「外出战斗模式结束，准备进入休息修复态」。',
    takeaway: '睡衣和外出服严格分开，卫生且更容易准时入睡。',
  },
];

export const MICRO_SCIENCE_FACTS: MicroKnowledgeItem[] = [
  {
    title: '为什么 20-20-20 法则真的能护眼',
    category: '生理光学',
    body: '近距离盯屏幕时，眼内睫状肌持续处于紧张收缩状态以把晶状体拉厚。每 20 分钟眺望 20 英尺（约 6 米）外物体 20 秒，就能让睫状肌彻底松弛，预防假性近视与眼胀头痛。',
    takeaway: '现在正好抬眼看看窗外最远处的建筑 20 秒。',
  },
  {
    title: '多巴胺不是「快乐分子」，而是「渴望分子」',
    category: '神经科学',
    body: '神经科学研究发现，多巴胺峰值出现在「期待奖励」的瞬间，而不是获得奖励之后。刷短视频之所以停不下来，正是因为「下一条可能更好看」的不确定性不断拉高渴望曲线。',
    takeaway: '识破「下一条更好看」的陷阱，主动给大脑设定结束点。',
  },
  {
    title: '地球自转其实正在非常缓慢地变慢',
    category: '天体物理',
    body: '受月球引力引发的潮汐摩擦消耗角动量影响，地球自转周期每百年大约增加 1.7 毫秒。在 4 亿年前的泥盆纪，地球一年大约有 400 天，每天只有不到 22 小时。',
    takeaway: '潮汐摩擦正以每年约 3.8 厘米的速度把月球推离地球。',
  },
  {
    title: '深呼吸延长呼气为什么能瞬间降温焦虑',
    category: '自主神经',
    body: '吸气时交感神经略微活跃、心率轻微上升；呼气时迷走神经释放乙酰胆碱、心率立刻放缓。采用「吸 4 秒 → 慢呼 6–8 秒」的节奏，只需 3 个循环就能切回副交感放松态。',
    takeaway: '关键不在吸得多深，而在呼气比吸气更慢、更长。',
  },
  {
    title: '为什么午睡超过 30 分钟反而更困',
    category: '睡眠医学',
    body: '入睡 20–25 分钟左右主要停留在浅睡期（N1/N2），醒来后大脑清爽灵敏；一旦超过 30 分钟进入慢波深睡期（N3），强行唤醒会触发「睡眠惯性」，昏沉感可能持续 1 小时。',
    takeaway: '高效午睡卡在 15–25 分钟刚刚好。',
  },
  {
    title: '蔡格尼克效应：未完成的事为什么一直占脑子',
    category: '认知心理学',
    body: '大脑对「尚未收尾的任务」会保持后台激活提醒，持续消耗工作记忆导致莫名焦虑。但只要把它们写进可信的待办清单并写明下一步，大脑的后台警报就会自动解除。',
    takeaway: '把脑中盘旋的琐事立刻写下来，就是给大脑清内存。',
  },
];

export const MICRO_DIET_TIPS: MicroKnowledgeItem[] = [
  {
    title: '进食顺序微调：先菜 → 再肉蛋 → 最后主食',
    category: '血糖平稳',
    body: '同样一顿饭，先吃富含膳食纤维的深色蔬菜，再吃优质蛋白和健康脂肪，最后吃米面碳水，餐后血糖峰值可以下降 20%–40%，下午犯困和餐后暴食冲动会明显减少。',
    takeaway: '不用节食，仅仅换一下下筷顺序就能稳住下午精力。',
  },
  {
    title: '为什么黑咖啡建议在起床 60 分钟后再喝',
    category: '精力管理',
    body: '刚醒来时体内皮质醇本身处于自然高峰帮你开机；此时立刻灌咖啡会钝化自身觉醒节律。把第一杯黑咖啡延后到起床 60–90 分钟后，且下午 14:30 后不摄入，提神最稳且不扰夜眠。',
    takeaway: '上午 9:30–11:00 是黑咖啡性价比最高的窗口期。',
  },
  {
    title: '十字花科蔬菜为什么被称为「抗炎主力」',
    category: '微量营养',
    body: '西兰花、羽衣甘蓝、紫甘蓝、油菜等十字花科富含萝卜硫素与维 C。切开后静置 5 分钟再快炒或清蒸（避免长时间高温水煮），能最大程度保留活性酶与抗氧化力。',
    takeaway: '每天保证一拳深绿或十字花科蔬菜，搭配少量好油吸收更好。',
  },
  {
    title: '蛋白质分配：早餐补足 20g 蛋白防全天嘴馋',
    category: '蛋白代谢',
    body: '很多人早餐全是碳水（包子/面条），导致上午 10 点血糖骤降、渴望零食。把 2 个鸡蛋 + 一杯高蛋白牛奶/无糖豆浆放进早餐，饱腹感强且全天肌肉合成效率更高。',
    takeaway: '三餐均衡分配蛋白，比晚上一顿猛吃吸收率高得多。',
  },
  {
    title: '隐形脱水也会伪装成「嘴馋想吃零食」',
    category: '补水科学',
    body: '大脑下丘脑管理口渴与饥饿的区域高度相邻，轻度脱水常被误判为「想吃点甜的或咸的」。下午嘴馋想点奶茶时，先慢慢喝完 300ml 温水等 10 分钟，一大半冲动会自然消退。',
    takeaway: '嘴馋先喝一杯水，区分真饿还是缺水。',
  },
  {
    title: '优质 Omega-3：每周 2 次深海鱼或罐头',
    category: '大脑营养',
    body: '鲭鱼、沙丁鱼、三文鱼富含 EPA 与 DHA，是神经细胞膜与抗炎修复的关键原料。平时没空做鲜鱼时，原味水浸或橄榄油浸鲭鱼/沙丁鱼罐头是非常高性价比的快手选择。',
    takeaway: '好脂肪不是敌人，精制糖与反式脂肪才是真正的能量小偷。',
  },
];

export const MICRO_PAINTINGS: MicroPainting[] = [
  {
    title: '星月夜（The Starry Night）',
    artist: '文森特·梵高',
    year: '1889',
    museum: '纽约现代艺术博物馆（MoMA）',
    palette: ['#1d3557', '#457b9d', '#e9c46a', '#264653'],
    story: '画作诞生于梵高在圣雷米疗养院的窗口记忆。旋转流动的钴蓝夜空、炽烈的星团与前景静默直指苍穹的柏树形成动静对比——即便身处低谷，依然把夜空看成了充满能量的流动星河。',
    url: 'https://zh.wikipedia.org/wiki/%E6%98%9F%E5%A4%9C',
  },
  {
    title: '戴珍珠耳环的少女',
    artist: '约翰内斯·维米尔',
    year: '约 1665',
    museum: '荷兰海牙莫瑞泰斯皇家美术馆',
    palette: ['#1b263b', '#2b59c3', '#d4a373', '#f4ede1'],
    story: '被称为「北方蒙娜丽莎」。维米尔用极简的深暗背景与柔和侧光，在女孩回眸的刹那定格了群青头巾、柠檬黄丝巾与耳畔仅由两笔高光勾勒出的珍珠——克制，却拥有穿越三百年的鲜活生命力。',
    url: 'https://zh.wikipedia.org/wiki/%E6%88%B4%E7%8F%8D%E7%8F%A0%E8%80%B3%E7%92%B0%E7%9A%84%E5%B0%91%E5%A5%B3',
  },
  {
    title: '千里江山图（局部赏析）',
    artist: '王希孟（北宋）',
    year: '1113',
    museum: '北京故宫博物院',
    palette: ['#2a6f68', '#3c8d7b', '#c9a66b', '#d9c5a0'],
    story: '十八岁天才少年王希孟以石青、石绿矿物颜料在近十二米绢本长卷上绘就青绿山水巅峰。远山层峦叠嶂、渔村野渡隐现其间，既壮阔又清雅，看一眼便觉心胸开阔。',
    url: 'https://zh.wikipedia.org/wiki/%E5%8D%83%E9%87%8C%E6%B1%9F%E5%B1%B1%E5%9B%BE',
  },
  {
    title: '睡莲（Water Lilies）',
    artist: '克劳德·莫奈',
    year: '1906–1926',
    museum: '巴黎橘园美术馆',
    palette: ['#5f7a8a', '#7c9a82', '#c798a3', '#d8d4c8'],
    story: '晚年莫奈在吉维尼花园反复描绘同一方池塘：去掉了地平线，只留下水面、云影、倒映的柳枝与浮动莲叶。光影随晨昏流转，提醒我们专注观察当下微小变化本身就是治愈。',
    url: 'https://zh.wikipedia.org/wiki/%E7%9D%A1%E8%93%AE_(%E8%8E%AB%E5%A5%88)',
  },
  {
    title: '夜游者（Nighthawks）',
    artist: '爱德华·霍珀',
    year: '1942',
    museum: '芝加哥艺术学院',
    palette: ['#1b3b36', '#d8b468', '#9e473b', '#232b2b'],
    story: '寂静午夜的街头转角，玻璃窗内日光灯洒下温黄微光，四位互不交谈的身影各自沉浸思绪。没有画出一扇可见的门，却营造出都市孤独中难得的平静庇护感。',
    url: 'https://zh.wikipedia.org/wiki/%E5%A4%9C%E6%B8%B8%E8%80%85',
  },
  {
    title: '神奈川冲浪里',
    artist: '葛饰北斋',
    year: '约 1831',
    museum: '大英博物馆 / 东京国立博物馆',
    palette: ['#1d3f6e', '#4c7ba0', '#e5dec9', '#c2a878'],
    story: '汹涌巨浪如鹰爪扑面而来，三叶扁舟顺势穿行，而远方白雪皑皑的富士山静默伫立在浪谷正中。极致动荡与恒常安稳同框，恰如在喧嚣日常里守住内心锚点。',
    url: 'https://zh.wikipedia.org/wiki/%E7%A5%9E%E5%A5%88%E5%B7%9D%E6%B2%96%E6%B5%AA%E8%A3%8F',
  },
];

export const MICRO_JOKES: MicroJoke[] = [
  {
    title: '早睡计划',
    setup: '我昨晚郑重发誓 11 点前一定睡觉，于是提前躺好并定好了明早 6:30 的闹钟。',
    punchline: '闹钟响起的那一刻，我看着屏幕提示「距闹钟响起还有 4 小时 12 分钟」，陷入了深深的哲学反思。',
  },
  {
    title: '健身房的经济学',
    setup: '朋友问我办的健身年卡有没有回本。',
    punchline: '我说何止回本，我每周去三次只洗澡和吹头发，顺便帮跑步机保持了出厂九九新的品相。',
  },
  {
    title: '程序员与买菜',
    setup: '妻子对程序员说：「下班去买一个西瓜，如果看到卖番茄的，就买两个。」',
    punchline: '结果程序员提着两个西瓜回家了，理直气壮地说：「因为我真的看到卖番茄的了。」',
  },
  {
    title: '断舍离的真相',
    setup: '周末我花三小时认真践行断舍离，把衣柜里两年没穿的衣服全装进了大纸箱。',
    punchline: '现在那些衣服依然在家里，只是从「衣柜区」光荣晋升为「客厅走廊常驻雕塑」。',
  },
  {
    title: '咖啡因的悖论',
    setup: '医生问我每天喝几杯咖啡，我说早上一杯提神，下午一杯防困。',
    punchline: '医生点点头：「那你晚上为什么睡不着？」我：「因为睡前得复盘一下明天早上喝哪款豆子。」',
  },
  {
    title: '猫的量子力学',
    setup: '薛定谔当年如果真的养过猫，根本不会提出那个思想实验。',
    punchline: '因为任何猫在盒子盖上的一秒后就会挠门要出来，打开门它又会站在门槛上思考人生坚决不迈步。',
  },
];

export const MICRO_POEMS: MicroPoem[] = [
  {
    title: '定风波 · 莫听穿林打叶声',
    author: '苏轼',
    era: '宋',
    lines: [
      '莫听穿林打叶声，何妨吟啸且徐行。',
      '竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。',
      '料峭春风吹酒醒，微冷，山头斜照却相迎。',
      '回首向来萧瑟处，归去，也无风雨也无晴。',
    ],
    note: '遇骤雨不慌乱、见斜照不狂喜。把心情从外界起伏里解绑出来，节奏自然稳。',
  },
  {
    title: '终南别业',
    author: '王维',
    era: '唐',
    lines: [
      '中岁颇好道，晚家南山陲。',
      '兴来每独往，胜事空自知。',
      '行到水穷处，坐看云起时。',
      '偶然值林叟，谈笑无还期。',
    ],
    note: '「行到水穷处，坐看云起时」——卡壳或疲惫的时候停下来歇五分钟，云气自会生起。',
  },
  {
    title: '饮酒 · 其五',
    author: '陶渊明',
    era: '晋',
    lines: [
      '结庐在人境，而无车马喧。',
      '问君何能尔？心远地自偏。',
      '采菊东篱下，悠然见南山。',
      '山气日夕佳，飞鸟相与还。',
      '此中有真意，欲辨已忘言。',
    ],
    note: '不必逃离尘世，只要在喧闹里留出属于自己的安静秩序，日常便有南山。',
  },
  {
    title: '临江仙 · 夜归临皋',
    author: '苏轼',
    era: '宋',
    lines: [
      '夜饮东坡醒复醉，归来仿佛三更。',
      '家童鼻息已雷鸣。敲门都不应，倚杖听江声。',
      '长恨此身非我有，何时忘却营营。',
      '夜阑风静縠纹平。小舟从此逝，江海寄余生。',
    ],
    note: '偶有计划被打乱也无妨，倚杖听一会儿江声，反而生出通透和松弛。',
  },
  {
    title: '晚春',
    author: '韩愈',
    era: '唐',
    lines: [
      '草树知春不久归，百般红紫斗芳菲。',
      '杨花榆荚无才思，惟解漫天作雪飞。',
    ],
    note: '哪怕只是平凡如杨花榆荚的日子，认真做好眼前的每一件小事，也有属于自己的漫天飞雪。',
  },
  {
    title: '观书有感',
    author: '朱熹',
    era: '宋',
    lines: [
      '半亩方塘一鉴开，天光云影共徘徊。',
      '问渠那得清如许？为有源头活水来。',
    ],
    note: '每天 5 分钟高质量轻输入，就是保持头脑清澈的源头活水。',
  },
];

export const MICRO_SPECIES: MicroSpecies[] = [
  {
    name: '水熊虫',
    latin: 'Tardigrada',
    group: '缓步动物门 · 微型极端生物',
    habitat: '苔藓水膜、深海沟、喜马拉雅雪线乃至南极冰层',
    superpower: '隐生休眠：脱水缩成“桶状”后可扛住 -272°C 极寒、150°C 高温与太空真空辐射。',
    fact: '体长不到 1 毫米，长着八条带小爪的胖腿，在显微镜下爬行像一只慢吞吞的透明小熊。',
    url: 'https://zh.wikipedia.org/wiki/%E7%BC%93%E6%AD%A5%E5%8A%A8%E7%89%A9%E9%97%A8',
  },
  {
    name: '灯塔水母',
    latin: 'Turritopsis dohrnii',
    group: '刺胞动物门 · 海洋浮游生物',
    habitat: '地中海及全球温带至热带海域',
    superpower: '细胞转分化“返老还童”：受伤或饥饿时能把成熟细胞逆转回幼年水螅体重新发育。',
    fact: '伞径只有约 4.5 毫米，透明身体中央透出鲜红色消化系统，像一座悬浮海中的微型灯塔。',
    url: 'https://zh.wikipedia.org/wiki/%E7%81%AF%E5%A1%94%E6%B0%B4%E6%AF%8D',
  },
  {
    name: '拟态章鱼',
    latin: 'Thaumoctopus mimicus',
    group: '软体动物门 · 头足纲',
    habitat: '印尼苏拉威西与东南亚浅海泥沙河口',
    superpower: '高阶动态拟态：不仅瞬间变色，还能模仿超过 15 种有毒海洋生物（海蛇、蓑鲉、比目鱼）的泳姿。',
    fact: '它能根据天敌种类决定扮演谁——遇到雀鲷攻击时，会把六条触手藏进洞里，只留两条摆成剧毒条纹海蛇。',
    url: 'https://zh.wikipedia.org/wiki/%E6%8B%9F%E6%80%81%E7%AB%A0%E9%B1%BC',
  },
  {
    name: '鸭嘴兽',
    latin: 'Ornithorhynchus anatinus',
    group: '哺乳纲 · 单孔目',
    habitat: '澳大利亚东部与塔斯马尼亚淡水溪流',
    superpower: '电感应捕猎：潜水闭眼闭耳时，鸭嘴状喙部能感知猎物肌肉收缩产生的微弱生物电场。',
    fact: '既下蛋又哺乳、没有胃、在紫外光下毛发会发蓝绿荧光，雄性后脚踝还藏着毒刺。',
    url: 'https://zh.wikipedia.org/wiki/%E9%B8%AD%E5%98%B4%E5%85%BD',
  },
  {
    name: '美西螈（六角恐龙）',
    latin: 'Ambystoma mexicanum',
    group: '两栖纲 · 钝口螈科',
    habitat: '墨西哥城南部的霍奇米尔科淡水湖系',
    superpower: '近乎无痕再生：不仅能完整再生断肢与尾巴，还能修复脊髓、心脏甚至部分大脑组织。',
    fact: '一生保持幼态鳃羽而不必上岸变态，头侧三对羽毛状外鳃让它看起来像永远微笑的水精灵。',
    url: 'https://zh.wikipedia.org/wiki/%E7%BE%8E%E8%A5%BF%E8%9D%BE',
  },
  {
    name: '大王具足虫',
    latin: 'Bathynomus giganteus',
    group: '节肢动物门 · 深海等足目',
    habitat: '大西洋与墨西哥湾 170–2140 米深海冷泥底',
    superpower: '超长绝食耐力：低温深海低代谢让水族馆个体曾创下连续 5 年零进食仍存活的纪录。',
    fact: '它是陆地潮虫（西瓜虫）的深海巨型亲戚，体长可达 35–50 厘米，被称为“深海清道夫”。',
    url: 'https://zh.wikipedia.org/wiki/%E5%A4%A7%E7%8E%8B%E5%85%B7%E8%B6%B3%E8%9F%B2',
  },
  {
    name: '独角鲸',
    latin: 'Monodon monoceros',
    group: '哺乳纲 · 鲸偶蹄目',
    habitat: '北极圈浮冰区与格陵兰附近冰冷海域',
    superpower: '感应长牙：那根长达 2–3 米的螺旋“独角”其实是上颌左门齿，布满上千万个神经末梢可测水温盐度。',
    fact: '中世纪欧洲人曾把冲上海岸的独角鲸长牙当成传说中的独角兽犄角高价收藏。',
    url: 'https://zh.wikipedia.org/wiki/%E7%8B%AC%E8%A7%92%E9%B2%B8',
  },
  {
    name: '裸鼹鼠',
    latin: 'Heterocephalus glaber',
    group: '哺乳纲 · 啮齿目',
    habitat: '东非干旱草原地下迷宫洞穴',
    superpower: '极低衰老与缺氧存活：寿命长达 30 年以上（普通小鼠 10 倍），几乎不患癌，在无氧环境下可切换果糖代谢撑过 18 分钟。',
    fact: '像蜜蜂和蚂蚁一样实行真社会性分工，整个地下群体由一只“蚁后”负责生育。',
    url: 'https://zh.wikipedia.org/wiki/%E8%A3%B8%E9%BC%B9%E9%BC%A0',
  },
  {
    name: '华丽琴鸟',
    latin: 'Menura novaehollandiae',
    group: '鸟纲 · 雀形目',
    habitat: '澳大利亚东南部湿润温带雨林',
    superpower: '自然界终极拟音大师：能以假乱真地复刻 20 多种鸟鸣，甚至精准模仿相机快门、电锯与汽车警报声。',
    fact: '雄鸟求偶时会展开酷似古希腊里拉琴的华丽尾羽，一边跳舞一边开个人声乐模仿秀。',
    url: 'https://zh.wikipedia.org/wiki/%E5%8D%8E%E4%B8%BD%E7%90%B4%E9%B8%9F',
  },
  {
    name: '捕蝇草',
    latin: 'Dionaea muscipula',
    group: '植物界 · 茅膏菜科',
    habitat: '美国北卡与南卡罗来纳州贫氮湿地沼泽',
    superpower: '会“数数”的植物陷阱：叶片内侧触发毛在 20 秒内被连碰两次才会在 0.1 秒内闭合，避免被雨滴误触发。',
    fact: '碰满五次后才会分泌消化酶分解昆虫补充氮元素，是自然界少有的高速机电动作植物。',
    url: 'https://zh.wikipedia.org/wiki/%E6%8D%95%E8%9D%87%E8%8D%89',
  },
];

export type MicroCardId =
  | 'species'
  | 'wiki'
  | 'travel'
  | 'finance'
  | 'ielts'
  | 'lifeTip'
  | 'science'
  | 'diet'
  | 'painting'
  | 'joke'
  | 'poem';

export interface MicroCardDef {
  id: MicroCardId;
  title: string;
  energies: Array<'clear' | 'steady' | 'tired'>;
  tip: string;
  actionLabel: string;
  extLink?: [string, string];
}

export const MICRO_CARDS: MicroCardDef[] = [
  {
    id: 'species',
    title: '抽一个物种',
    energies: ['clear', 'steady', 'tired'],
    tip: '认识神奇动植物与深海生物，看学名与演化超能力。',
    actionLabel: '抽一个物种',
  },
  {
    id: 'lifeTip',
    title: '生活小常识',
    energies: ['steady', 'tired'],
    tip: '1 分钟看懂一条高频实用居家、护理或收纳小窍门，用完即会。',
    actionLabel: '抽一条生活常识',
  },
  {
    id: 'science',
    title: '科普小知识',
    energies: ['clear', 'steady'],
    tip: '神经科学、心理学、物理与睡眠机制的精炼微科普，替代无效刷屏。',
    actionLabel: '抽一条微科普',
  },
  {
    id: 'diet',
    title: '饮食与营养',
    energies: ['steady', 'tired'],
    tip: '血糖管理、蛋白质分配、咖啡窗口与抗炎食材的循证轻知识。',
    actionLabel: '抽一条饮食知识',
  },
  {
    id: 'painting',
    title: '一幅名画',
    energies: ['tired', 'steady'],
    tip: '欣赏一幅传世名画的色彩情绪与背后故事，给大脑 3 分钟美感喘息。',
    actionLabel: '展出一幅名画',
  },
  {
    id: 'joke',
    title: '一个笑话',
    energies: ['tired'],
    tip: '来一段干净机智的小段子，松一口气再回到手头任务。',
    actionLabel: '听一个笑话',
  },
  {
    id: 'poem',
    title: '一首诗',
    energies: ['tired', 'steady'],
    tip: '默读一首经典诗词与短句赏析，让浮躁节奏静下来。',
    actionLabel: '读一首好诗',
  },
  {
    id: 'wiki',
    title: '维基百科 · WikiTok',
    energies: ['steady', 'clear'],
    tip: '一键弹出随机中/英文维基词条摘要，也可直达 WikiTok 竖滑刷词条。',
    actionLabel: '随机维基词条',
    extLink: ['https://wikitok.vercel.app/', 'WikiTok'],
  },
  {
    id: 'travel',
    title: '随机街景云旅游',
    energies: ['tired'],
    tip: '随机空降一座城市看 360° 街景或卫星俯瞰，给眼睛远眺放空。',
    actionLabel: '空降一座城市',
    extLink: ['https://www.mapcrunch.com/', 'MapCrunch'],
  },
  {
    id: 'finance',
    title: '公司财报 · 深度拆解',
    energies: ['clear'],
    tip: '定位必看财报核心章节（MD&A / 毛利率 / 现金流），一键跳转研报。',
    actionLabel: '抽 1 家看拆解',
  },
  {
    id: 'ielts',
    title: '英语口语与写作',
    energies: ['clear', 'steady'],
    tip: '内置口语 Part 1/2 与写作 Task 2 真题，自带审题思路与高分表达。',
    actionLabel: '抽题练习',
  },
];
