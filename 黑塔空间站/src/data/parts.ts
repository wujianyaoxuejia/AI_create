export type PartId = 'ring' | 'command' | 'solar' | 'sensor' | 'spine' | 'claw'

export type LabelSide = 'left' | 'right' | 'top' | 'bottom'

export interface PartInfo {
  id: PartId
  index: string
  name: string
  en: string
  code: string
  role: string
  description: string
  functions: string[]
  specs: Array<{ label: string; value: string; unit?: string }>
  status: string
  accent: string
  focus: [number, number, number]
  focusDistance: number
}

export const PART_LIST: PartInfo[] = [
  {
    id: 'ring',
    index: '01',
    name: '尾部环舱',
    en: 'HABITATION RING',
    code: 'HR—00',
    role: '生态循环 / 重力居住',
    description:
      '直径一千二百四十米的旋转居住环，通过磁悬浮轴承与主控舱柔性连接。外环由一百九十二块可更换式白色复合装甲拼接，内侧为分层生态农场、居住单元与全景观测廊道。',
    functions: [
      '以 0.8 rpm 自转产生 0.38 g 离心重力',
      '闭合式生态农场与十二座水培舱',
      '环形观景廊道与舰外维修通道',
      '紧急状态下可独立脱离并维持 90 日生存',
    ],
    specs: [
      { label: '环径', value: '1,240', unit: 'm' },
      { label: '转速', value: '0.8', unit: 'rpm' },
      { label: '额定乘员', value: '12,000', unit: '人' },
      { label: '结构层', value: '48', unit: '层' },
    ],
    status: '生态环 · 稳定',
    accent: '#dcefff',
    focus: [0, 0, -9.5],
    focusDistance: 26,
  },
  {
    id: 'command',
    index: '02',
    name: '主控舱段',
    en: 'COMMAND NEXUS',
    code: 'CN—01',
    role: '指挥中枢 / 导航控制',
    description:
      '空间站最高的白色塔状舱群。八面体复合装甲内部包裹主控舰桥、量子通讯阵列与全站姿态解算核心。塔顶三组超长天线持续与空间站外部的中继信标保持联络。',
    functions: [
      '全站导航、姿态解算与轨道维持',
      '量子通讯阵列及深空信号中继',
      '紧急指挥与全站权限统一调度',
      '冷却核心、数据机房与舰桥装甲保护',
    ],
    specs: [
      { label: '塔高', value: '286', unit: 'm' },
      { label: '数据吞吐', value: '8.4', unit: 'PB/s' },
      { label: '装甲级', value: 'CL—IV', unit: '' },
      { label: '指挥席位', value: '48', unit: '席' },
    ],
    status: '指挥链路 · 在线',
    accent: '#79e1ff',
    focus: [0, 0.5, -4.2],
    focusDistance: 26,
  },
  {
    id: 'solar',
    index: '03',
    name: '支援舱段',
    en: 'SUPPORT ARRAY',
    code: 'SA—02',
    role: '能源供给 / 散热阵列',
    description:
      '向舷外伸出的白色悬臂能源模块。金色薄膜太阳能阵列沿翼面展开，为环舱生命维持和前端基座提供冗余电力；模块背部集成多级热交换鳍片与备用推进剂储罐。',
    functions: [
      '展开式金箔太阳能阵列',
      '主动式液氨热交换回路',
      '紧急备用电容与跨舱输能',
      '可脱离式维修与补给接口',
    ],
    specs: [
      { label: '翼展', value: '216', unit: 'm' },
      { label: '峰值输出', value: '42.6', unit: 'GW' },
      { label: '散热功率', value: '17.3', unit: 'TW' },
      { label: '储能冗余', value: '36', unit: '%' },
    ],
    status: '能源阵列 · 展开',
    accent: '#d9b574',
    focus: [-4.6, -0.8, 1.6],
    focusDistance: 27,
  },
  {
    id: 'sensor',
    index: '04',
    name: '侦测平台',
    en: 'SENSOR BASTION',
    code: 'SB—03',
    role: '边境警戒 / 深空侦察',
    description:
      '由三层不对称平台堆叠而成的复合侦测模块，向主舱体右舷伸出。平台间布置相位阵列雷达、光学舷窗与近防速射单元，是空间站对深空异常的第一道感知屏障。',
    functions: [
      '宽频段被动信号监听',
      '多层相控阵雷达与光学追踪',
      '近程点防御火控校射',
      '外部威胁分级与预警广播',
    ],
    specs: [
      { label: '侦测半径', value: '0.8', unit: 'AU' },
      { label: '阵列单元', value: '6,144', unit: '组' },
      { label: '平台层数', value: '03', unit: '层' },
      { label: '反应延迟', value: '12', unit: 'ms' },
    ],
    status: '深空扫描 · 运行',
    accent: '#94aaff',
    focus: [4.2, 0.2, -0.2],
    focusDistance: 26,
  },
  {
    id: 'spine',
    index: '05',
    name: '收容舱段',
    en: 'CONTAINMENT SPINE',
    code: 'CS—04',
    role: '样品封存 / 核心输送',
    description:
      '深色长轴复合装甲舱段，是全站结构承力脊柱与异常样本收容区。外壳采用低反射吸波材料，中轴内部贯穿高能粒子管线、缄默舱室和多级隔离闸门。',
    functions: [
      '多层异常样品收容与隔离',
      '主能源与冷却管线纵向贯穿',
      '装甲分割式泄压与损管分区',
      '连接主控舱与前端基座的结构梁',
    ],
    specs: [
      { label: '长度', value: '680', unit: 'm' },
      { label: '收容单元', value: '26', unit: '间' },
      { label: '隔离等级', value: 'Ω—3', unit: '' },
      { label: '承力极限', value: '4.2×10⁹', unit: 'N' },
    ],
    status: '收容核心 · 密封',
    accent: '#7fe4ff',
    focus: [0, 0, 3.1],
    focusDistance: 30,
  },
  {
    id: 'claw',
    index: '06',
    name: '基座舱段',
    en: 'THRUSTER CRADLE',
    code: 'TC—05',
    role: '矢量推进 / 等离子束流',
    description:
      '空间站前端最厚重的深色基座。四片爪式装甲负责保护主推进器与束流稳定器，发射时向外展开，中央孔洞向深空投射多束冷蓝色校准光束，用于轨道微调与远程信标校准。',
    functions: [
      '四片液压爪式偏导装甲',
      '五束平行冷蓝离子校准光束',
      '矢量推进与姿态微调喷口',
      '前端对接环与外部作业锚点',
    ],
    specs: [
      { label: '主喷口', value: '04', unit: '组' },
      { label: '束流功率', value: '7.8', unit: 'EW' },
      { label: '最大推力', value: '326', unit: 'MN' },
      { label: '展开角度', value: '28.5', unit: '°' },
    ],
    status: '推进基座 · 待命',
    accent: '#66d8ff',
    focus: [0, 0.1, 9.8],
    focusDistance: 23,
  },
]

export const PART_MAP = Object.fromEntries(
  PART_LIST.map((part) => [part.id, part]),
) as Record<PartId, PartInfo>

export const TELEMETRY = [
  { label: '全长', value: '2,080', unit: 'M' },
  { label: '环径', value: '1,240', unit: 'M' },
  { label: '额定乘员', value: '12,000', unit: 'CREW' },
  { label: '轨道', value: 'L1', unit: 'LAGRANGE' },
]
