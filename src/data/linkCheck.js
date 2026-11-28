export const PLATFORMS = [
  { id: 'xiaohongshu', name: '小红书', domains: ['xiaohongshu.com', 'xhslink.com'], color: '#ff2442' },
  { id: 'weibo', name: '微博', domains: ['weibo.com', 'weibo.cn', 'weibo.intl'], color: '#e6162d' },
  { id: 'zhihu', name: '知乎', domains: ['zhihu.com'], color: '#0084ff' },
  { id: 'bilibili', name: '哔哩哔哩', domains: ['bilibili.com', 'b23.tv'], color: '#fb7299' },
  { id: 'netease', name: '网易云音乐', domains: ['music.163.com', '163cn.tv'], color: '#c20c0c' },
  { id: 'qqmusic', name: 'QQ音乐', domains: ['y.qq.com'], color: '#31c27c' },
  { id: 'qkg', name: '全民K歌', domains: ['kg.qq.com'], color: '#ffc300' },
  { id: 'ximalaya', name: '喜马拉雅', domains: ['ximalaya.com'], color: '#d33a31' },
  { id: 'xueqiu', name: '雪球', domains: ['xueqiu.com'], color: '#3aa436' },
  { id: 'keep', name: 'Keep', domains: ['gotokeep.com'], color: '#00cc88' },
  { id: 'weread', name: '微信读书', domains: ['weread.qq.com'], color: '#2b2b2b' },
  { id: 'qishui', name: '汽水音乐', domains: ['music.douyin.com'], color: '#ff5000' },
  { id: 'baidu', name: '百度', domains: ['baidu.com'], color: '#2932e1' },
  { id: 'coolapk', name: '酷安', domains: ['coolapk.com'], color: '#3dc050' },
  { id: 'xyzfm', name: '小宇宙', domains: ['xiaoyuzhoufm.com'], color: '#ff5c00' },
  { id: 'zsxq', name: '知识星球', domains: ['zsxq.com', 'wx.zsxq.com'], color: '#ffb300' },
  { id: 'jike', name: '即刻', domains: ['okjike.com', 'm.okjike.com'], color: '#ffe411' },
  { id: 'douyin', name: '抖音', domains: ['douyin.com', 'iesdouyin.com'], color: '#161823' },
  { id: 'kuaishou', name: '快手', domains: ['kuaishou.com', 'chenzhongtech.com'], color: '#ff4906' },
  { id: 'tieba', name: '百度贴吧', domains: ['tieba.baidu.com'], color: '#4e6ef2' },
  { id: 'douban', name: '豆瓣', domains: ['douban.com'], color: '#007722' },
];

export const PARAM_RULES = {
  xsec_token: { risk: 'high', desc: '小红书身份令牌，可反查发布者账号' },
  xsec_source: { risk: 'medium', desc: '小红书来源追踪参数' },
  share_session: { risk: 'high', desc: '分享会话 ID，可能关联用户身份' },
  uid: { risk: 'high', desc: '用户 UID，直接暴露账号身份' },
  userid: { risk: 'high', desc: '用户 ID，直接暴露账号身份' },
  user_id: { risk: 'high', desc: '用户 ID，直接暴露账号身份' },
  luicode: { risk: 'medium', desc: '微博来源追踪码' },
  lfid: { risk: 'medium', desc: '微博来源频道 ID' },
  uicode: { risk: 'medium', desc: '微博界面追踪码' },
  share_id: { risk: 'high', desc: '分享 ID，关联分享者账号' },
  utm_source: { risk: 'medium', desc: '通用来源追踪（UTM）' },
  utm_medium: { risk: 'medium', desc: '通用媒介追踪（UTM）' },
  utm_campaign: { risk: 'medium', desc: '通用活动追踪（UTM）' },
  share_source: { risk: 'medium', desc: '分享来源追踪' },
  share_medium: { risk: 'medium', desc: '分享媒介追踪' },
  share_plat: { risk: 'medium', desc: '分享平台追踪' },
  share_session_id: { risk: 'high', desc: '分享会话 ID，关联用户身份' },
  share_tag: { risk: 'low', desc: '分享标签参数' },
  buvid: { risk: 'medium', desc: 'B站设备指纹标识' },
  _wv: { risk: 'low', desc: 'QQ 系视图版本参数' },
  _wvx: { risk: 'low', desc: 'QQ 系扩展视图参数' },
  openid: { risk: 'high', desc: '开放平台用户 ID，直接暴露身份' },
  inviter_id: { risk: 'high', desc: '邀请者 ID，关联邀请人账号' },
  inviter_uin: { risk: 'high', desc: '邀请者 QQ 号，直接暴露身份' },
  dj_id: { risk: 'medium', desc: '网易云主播 ID' },
  user_id_: { risk: 'high', desc: '用户 ID 变体，暴露账号身份' },
  from: { risk: 'low', desc: '来源参数' },
  fromsource: { risk: 'medium', desc: '来源追踪参数' },
  ref: { risk: 'medium', desc: '推荐来源追踪' },
  referrer: { risk: 'medium', desc: '推荐来源追踪' },
  referral: { risk: 'medium', desc: '推荐来源追踪' },
  source: { risk: 'low', desc: '来源参数' },
  spm: { risk: 'medium', desc: '阿里系全链路追踪（SPM）' },
  scm: { risk: 'medium', desc: '阿里系内容追踪（SCM）' },
  pvid: { risk: 'medium', desc: '页面视图 ID' },
  session_id: { risk: 'high', desc: '会话 ID，可能关联用户身份' },
  track_id: { risk: 'high', desc: '追踪 ID，关联用户身份' },
  trace_id: { risk: 'medium', desc: '链路追踪 ID' },
  device_id: { risk: 'medium', desc: '设备标识' },
  deviceid: { risk: 'medium', desc: '设备标识' },
  timestamp: { risk: 'safe', desc: '时间戳，无隐私风险' },
  type: { risk: 'safe', desc: '类型参数，无隐私风险' },
  page: { risk: 'safe', desc: '分页参数，无隐私风险' },
  size: { risk: 'safe', desc: '数量参数，无隐私风险' },
  id: { risk: 'safe', desc: '资源 ID（内容标识，非用户身份）' },
};

export const EXAMPLES = [
  {
    platform: '小红书',
    url: 'https://www.xiaohongshu.com/discovery/item/abc123def?xsec_token=ABtoken123xyz&xsec_source=pc_feed&share_session=session456',
  },
  {
    platform: '微博',
    url: 'https://weibo.com/u/1234567890?uid=1234567890&luicode=10000011&lfid=231093_-_selffeed',
  },
  {
    platform: 'B站',
    url: 'https://www.bilibili.com/video/BV1xx411x?share_source=copy_web&share_medium=web&share_session_id=abc123&buvid=XYZ123',
  },
  {
    platform: '知乎',
    url: 'https://zhuanlan.zhihu.com/p/12345678?share_id=98765432&utm_source=wechat_session&utm_medium=social',
  },
];

export const RISK_LABELS = { high: '高风险', medium: '中风险', low: '低风险', safe: '安全' };

export function getParamRisk(name) {
  const lower = String(name).toLowerCase();
  if (PARAM_RULES[lower]) return PARAM_RULES[lower];
  if (lower.includes('uid') || lower.includes('userid') || lower.includes('user_id')) {
    return { risk: 'high', desc: '疑似用户 ID 参数，可能暴露账号身份' };
  }
  if (lower.includes('token')) {
    return { risk: 'high', desc: '疑似令牌参数，可能关联用户身份' };
  }
  if (lower.includes('session')) {
    return { risk: 'high', desc: '疑似会话参数，可能关联用户身份' };
  }
  if (lower.includes('share')) {
    return { risk: 'medium', desc: '分享追踪参数' };
  }
  if (lower.includes('utm_')) {
    return { risk: 'medium', desc: '通用追踪参数（UTM）' };
  }
  if (lower.includes('track') || lower.includes('trace')) {
    return { risk: 'medium', desc: '追踪相关参数' };
  }
  if (lower.includes('device')) {
    return { risk: 'medium', desc: '设备标识参数' };
  }
  if (lower.includes('ref') || lower.includes('source')) {
    return { risk: 'low', desc: '来源追踪参数' };
  }
  return { risk: 'safe', desc: '一般参数' };
}
