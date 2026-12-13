// 下载页与站内搜索共用平台名称、支持范围和页面锚点。
export const desktopPackages = [
  ['Windows', 'windows-x64'],
  ['Mac · Apple芯片', 'macos-arm64'],
  ['Mac · Intel芯片', 'macos-x64'],
];

export const downloads = [
  {
    id: 'desktop', icon: 'workspace', app: 'HiveDesktop', platform: 'Windows · macOS',
    description: '在电脑上管理文件、打开业务面板，切换已保存的工作台。',
    packageHint: desktopPackages.map(([system, name]) => system + '选' + name).join('，') + '。',
    action: '获取桌面版', href: 'https://github.com/xiiiblue/hive-desktop/releases/latest',
    help: '电脑工作台指南', guide: '/docs/employee/01-start/',
    keywords: ['桌面版', '桌面客户端', '电脑端', '电脑版', 'Windows', 'Windows版', 'Mac', 'Mac版', 'macOS', '苹果电脑', 'HiveDesktop'],
  },
  {
    id: 'android', icon: 'phone', app: 'HiveMobile', platform: 'Android',
    description: '在手机上查看任务、继续对话。首次添加环境时，请填写工作台的HTTPS地址。',
    packageHint: '需要Android 9及以上版本。请选择以.apk结尾的文件。',
    action: '获取Android版', href: 'https://github.com/xiiiblue/hive-android/releases/latest',
    help: '手机工作台指南', guide: '/docs/employee/01-start/#在手机上使用工作台',
    keywords: ['手机', '手机版', '手机端', '手机客户端', '安卓', '安卓版', 'Android', 'Android版', 'APK', 'HiveMobile'],
  },
  {
    id: 'ios', icon: 'phone', app: 'HiveMobile', platform: 'iPhone · iPad',
    description: 'iOS暂无公开安装包',
    packageHint: '如果企业已开通手机网页版，请向管理员索取手机工作台地址，在浏览器中登录。',
    action: '查看手机网页版指南', href: '/docs/employee/01-start/#在手机上使用工作台',
    help: '查看iOS项目', guide: 'https://github.com/xiiiblue/hive-ios',
    keywords: ['手机', '苹果手机', 'iPhone', 'iPad', 'iPadOS', 'iOS', 'iOS版', '手机端', '手机版', '手机客户端'],
  },
  {
    id: 'bridge', icon: 'tools', app: 'HiveBridge', platform: '开发者工具',
    description: '发布业务面板、企业技能，批量管理知识库文档。',
    packageHint: 'Windows x64选windows.zip，Mac选macos.zip。',
    action: '获取HiveBridge', href: 'https://github.com/xiiiblue/hive-bridge/releases/latest',
    help: '查看使用指南', guide: '/docs/developers/hive-bridge/',
    keywords: ['HiveBridge', '开发工具', '开发者工具'],
  },
];
