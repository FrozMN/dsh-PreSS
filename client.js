window.__ModuleLoader__.load({
  id: 'dsh-press',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const NS = 'dsh-press';
    const PANEL_ID = 'dsh-press';
    const API = '/dsh-press/api';

    const zh = {
      'nav.label': '插件同步',
      'page.title': '插件同步',
      'page.subtitle': '用同一把同步密钥，让多台 DSH 设备的插件清单保持一致：同步码手动搬运，或经由加密中转自动同步。',
      'common.refresh': '刷新',
      'exit.label': '退出',
      'exit.hint': '退出插件同步，返回 DSH 主页',
      'exit.failed': '无法返回主页：布局服务不可用',
      'common.copy': '复制',
      'common.copied': '已复制',
      'common.save': '保存',
      'common.cancel': '取消',
      'common.close': '关闭',
      'common.none': '无',
      'common.items': '项',
      'common.unknown': '未知',
      'common.loading': '加载中…',
      'common.error': '出错了',
      'state.ready': '就绪',
      'state.unconfigured': '未配置密钥',
      'key.title': '同步密钥',
      'key.desc': '同一把密钥 = 同一个同步组。密钥只保存在本机凭据存储，不会上传；它用于派生加密密钥与中转鉴权。',
      'key.placeholder': '输入至少 8 个字符的同步密钥',
      'key.set': '设置密钥',
      'key.change': '更换密钥',
      'key.clear': '清除密钥',
      'key.group': '同步组',
      'key.groupHint': '把这把密钥告诉另一台设备即可加入同一组；密钥遗忘后无法解密已上传的快照。',
      'key.saved': '同步密钥已设置',
      'account.signedIn': '已登录 DeepSeek 账号',
      'account.hint': '账号云同步接口尚未开放，当前用同步密钥在设备间同步；接口就绪后会作为可选通道加入。',
      'key.cleared': '已清除本机密钥',
      'key.mismatch': '密钥不匹配',
      'relay.title': '加密中转',
      'relay.desc': '可选。把加密后的清单推送到一个 HTTPS 中转（自带 Cloudflare Worker），其它设备拉取即可；不配置也能用同步码。',
      'relay.placeholder': 'https://dsh-press.<你的子域>.workers.dev',
      'relay.test': '测试连接',
      'relay.testing': '测试中…',
      'relay.ok': '连接正常',
      'relay.bad': '连接失败',
      'relay.notConfigured': '未配置中转',
      'relay.save': '保存地址',
      'relay.clear': '移除中转',
      'relay.deploy': '自动部署到 Cloudflare',
      'relay.deploying': '部署中…',
      'relay.deployHint': '需要一个具备 Workers Scripts 与 Workers KV 编辑权限的 API Token；部署成功会自动填好地址。没有 Token 也可以手动部署。',
      'relay.token': 'Cloudflare API Token',
      'relay.account': 'Account ID（可留空）',
      'relay.manual': '手动部署说明',
      'relay.manualCopy': '复制 Worker 脚本',
      'relay.manualSteps': 'Cloudflare 控制台 → Workers & Pages → 创建 Worker → 粘贴脚本 → 绑定 KV 命名空间（变量名 SYNC）→ 部署，然后把 workers.dev 地址填到上面。',
      'relay.workerCopied': 'Worker 脚本已复制',
      'sync.title': '同步',
      'sync.local': '本机插件',
      'sync.localRows': '插件行',
      'sync.disabled': '已停用',
      'sync.digest': '快照指纹',
      'sync.snapshotAt': '快照时间',
      'sync.push': '推送本机清单',
      'sync.pushing': '推送中…',
      'sync.pull': '拉取远端清单',
      'sync.pulling': '拉取中…',
      'sync.code': '生成同步码',
      'sync.import': '导入同步码',
      'sync.auto': '自动拉取并应用（新插件需手动确认）',
      'sync.autoEvery': '检查间隔',
      'sync.minutes': '分钟',
      'sync.pushed': '已推送',
      'sync.noKey': '请先设置同步密钥',
      'sync.noRelay': '请先配置中转地址，或改用同步码',
      'code.title': '同步码',
      'code.desc': '在另一台设备粘贴这段同步码即可导入；内容已用同步密钥加密，可以走聊天、备忘录或 U 盘。',
      'code.generate': '生成',
      'code.placeholder': '把 DSHSYNC1: 开头的同步码粘贴到这里',
      'code.importAction': '导入',
      'code.importing': '导入中…',
      'code.generated': '同步码已生成',
      'code.imported': '同步码已导入',
      'plan.title': '差异预览',
      'plan.none': '还没有待应用的变更。拉取或导入同步码后，这里会列出将要发生的改动。',
      'plan.from': '来源',
      'plan.at': '生成于',
      'plan.install': '待安装',
      'plan.enable': '待选中',
      'plan.disable': '待取消选中',
      'plan.rowsOn': '待启用',
      'plan.rowsOff': '待停用',
      'plan.skipped': '跳过',
      'plan.versionNotes': '版本不同（不会自动升降级）',
      'plan.apply': '应用变更',
      'plan.applying': '应用中…',
      'plan.discard': '丢弃',
      'plan.clean': '本机已与远端一致，无需改动。',
      'plan.applied': '变更已应用',
      'plan.partial': '部分变更失败',
      'local.title': '本机插件清单',
      'local.show': '展开',
      'local.hide': '收起',
      'local.localOnly': '本地链接',
      'local.on': '启用',
      'local.off': '停用',
      'history.title': '最近记录',
      'history.empty': '还没有同步记录。',
      'history.clear': '清空记录',
      'kind.push': '推送',
      'kind.pull': '拉取',
      'kind.apply': '应用',
      'kind.code': '同步码',
      'kind.import': '导入',
      'kind.key': '密钥',
      'kind.deploy': '部署',
      'error.generic': '操作失败',
    };

    const en = {
      'nav.label': 'Plugin Sync',
      'page.title': 'Plugin Sync',
      'page.subtitle': 'Keep the plugin set identical across DSH devices with one sync key: carry a sync code, or sync through an encrypted relay.',
      'common.refresh': 'Refresh',
      'exit.label': 'Exit',
      'exit.hint': 'Leave plugin sync and return to the DSH home page',
      'exit.failed': 'Could not return home: the layout service is unavailable',
      'common.copy': 'Copy',
      'common.copied': 'Copied',
      'common.save': 'Save',
      'common.cancel': 'Cancel',
      'common.close': 'Close',
      'common.none': 'None',
      'common.items': 'items',
      'common.unknown': 'unknown',
      'common.loading': 'Loading…',
      'common.error': 'Error',
      'state.ready': 'Ready',
      'state.unconfigured': 'No key',
      'key.title': 'Sync key',
      'key.desc': 'One key is one sync group. The key stays in the local credential store; it derives the encryption key and the relay credential.',
      'key.placeholder': 'At least 8 characters',
      'key.set': 'Set key',
      'key.change': 'Change key',
      'key.clear': 'Clear key',
      'key.group': 'Sync group',
      'key.groupHint': 'Type the same key on another device to join this group. A forgotten key cannot decrypt uploaded snapshots.',
      'key.saved': 'Sync key saved',
      'account.signedIn': 'DeepSeek account signed in',
      'account.hint': 'Account cloud sync is not open yet; the sync key carries your plugin set. It will become an optional channel once the service exists.',
      'key.cleared': 'Local key cleared',
      'key.mismatch': 'Key mismatch',
      'relay.title': 'Encrypted relay',
      'relay.desc': 'Optional. Push the encrypted list to an HTTPS relay (Cloudflare Worker included) so other devices can pull. Without it, sync codes still work.',
      'relay.placeholder': 'https://dsh-press.<your-subdomain>.workers.dev',
      'relay.test': 'Test',
      'relay.testing': 'Testing…',
      'relay.ok': 'Connected',
      'relay.bad': 'Unreachable',
      'relay.notConfigured': 'No relay',
      'relay.save': 'Save address',
      'relay.clear': 'Remove relay',
      'relay.deploy': 'Deploy to Cloudflare',
      'relay.deploying': 'Deploying…',
      'relay.deployHint': 'Needs an API token with Workers Scripts and Workers KV edit permissions. Manual deployment works without one.',
      'relay.token': 'Cloudflare API Token',
      'relay.account': 'Account ID (optional)',
      'relay.manual': 'Manual deployment',
      'relay.manualCopy': 'Copy Worker script',
      'relay.manualSteps': 'Cloudflare dashboard → Workers & Pages → Create Worker → paste the script → bind a KV namespace as SYNC → deploy, then paste the workers.dev address above.',
      'relay.workerCopied': 'Worker script copied',
      'sync.title': 'Sync',
      'sync.local': 'Bundles',
      'sync.localRows': 'Rows',
      'sync.disabled': 'Disabled',
      'sync.digest': 'Digest',
      'sync.snapshotAt': 'Snapshot',
      'sync.push': 'Push this device',
      'sync.pushing': 'Pushing…',
      'sync.pull': 'Pull from relay',
      'sync.pulling': 'Pulling…',
      'sync.code': 'Make sync code',
      'sync.import': 'Import code',
      'sync.auto': 'Auto pull and apply (new plugins need confirmation)',
      'sync.autoEvery': 'Every',
      'sync.minutes': 'min',
      'sync.pushed': 'Pushed',
      'sync.noKey': 'Set a sync key first',
      'sync.noRelay': 'Configure a relay first, or use a sync code',
      'code.title': 'Sync code',
      'code.desc': 'Paste this code on another device. It is encrypted with the sync key and safe to send through chat or a USB stick.',
      'code.generate': 'Generate',
      'code.placeholder': 'Paste a DSHSYNC1: code here',
      'code.importAction': 'Import',
      'code.importing': 'Importing…',
      'code.generated': 'Sync code generated',
      'code.imported': 'Sync code imported',
      'plan.title': 'Pending changes',
      'plan.none': 'Nothing pending. Pull or import a sync code to see the changes it would make.',
      'plan.from': 'From',
      'plan.at': 'Created',
      'plan.install': 'Install',
      'plan.enable': 'Select',
      'plan.disable': 'Deselect',
      'plan.rowsOn': 'Enable',
      'plan.rowsOff': 'Disable',
      'plan.skipped': 'Skipped',
      'plan.versionNotes': 'Different versions (no automatic upgrade)',
      'plan.apply': 'Apply changes',
      'plan.applying': 'Applying…',
      'plan.discard': 'Discard',
      'plan.clean': 'This device already matches the remote snapshot.',
      'plan.applied': 'Changes applied',
      'plan.partial': 'Some changes failed',
      'local.title': 'Local plugin set',
      'local.show': 'Show',
      'local.hide': 'Hide',
      'local.localOnly': 'linked',
      'local.on': 'on',
      'local.off': 'off',
      'history.title': 'Recent activity',
      'history.empty': 'No sync activity yet.',
      'history.clear': 'Clear',
      'kind.push': 'Push',
      'kind.pull': 'Pull',
      'kind.apply': 'Apply',
      'kind.code': 'Code',
      'kind.import': 'Import',
      'kind.key': 'Key',
      'kind.deploy': 'Deploy',
      'error.generic': 'Action failed',
    };

    const CSS = `
.dps-page { position: absolute; inset: 0; overflow: auto; background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); }
/* Entry pages in the main panel must clear the macOS/Windows window strip. */
.dps-inner { max-width: 1080px; margin: 0 auto; padding: calc(28px + var(--dsh-frame-top-clearance, 0px)) 32px 72px; display: flex; flex-direction: column; gap: 18px; }
.dps-head { display: flex; align-items: flex-start; gap: 16px; }
.dps-head-main { flex: 1; min-width: 0; }
.dps-title { margin: 0; font-size: 24px; line-height: 1.25; font-weight: 600; letter-spacing: -0.01em; }
.dps-subtitle { margin: 6px 0 0; font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #666); max-width: 72ch; }
.dps-head-actions { display: flex; align-items: center; gap: 8px; padding-top: 4px; }
.dps-exit { font-weight: 550; margin-top: 4px; flex: none; -webkit-app-region: no-drag; }
.dps-exit svg { color: var(--dsw-alias-label-secondary, #666); }
.dps-exit:hover svg { color: var(--dsw-alias-label-primary, #111); }
.dps-pill { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 1; padding: 6px 10px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, #e5e5e5); color: var(--dsw-alias-label-secondary, #666); background: var(--dsw-alias-bg-layer-1, #fafafa); white-space: nowrap; }
.dps-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-label-tertiary, #aaa); }
.dps-dot.ok { background: var(--dsw-alias-state-success-primary, #16a34a); }
.dps-dot.warn { background: var(--dsw-alias-state-warn-primary, #d97706); }
.dps-dot.bad { background: var(--dsw-alias-state-error-primary, #dc2626); }
.dps-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 18px; align-items: start; }
.dps-card { border: 1px solid var(--dsw-alias-border-l1, #e8e8e8); border-radius: 14px; background: var(--dsw-alias-bg-layer-1, #fff); padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; }
.dps-card.wide { grid-column: 1 / -1; }
.dps-card-head { display: flex; align-items: flex-start; gap: 12px; }
.dps-card-title { margin: 0; font-size: 15px; font-weight: 600; }
.dps-card-desc { margin: 4px 0 0; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-secondary, #666); }
.dps-card-actions { margin-left: auto; display: flex; gap: 8px; flex: none; }
.dps-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dps-input { appearance: none; flex: 1; min-width: 160px; font: inherit; font-size: 13px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #ddd); background: var(--dsw-alias-bg-base, #fff); color: inherit; }
.dps-input:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4f7cff); outline-offset: 1px; border-color: transparent; }
.dps-textarea { width: 100%; box-sizing: border-box; min-height: 88px; resize: vertical; font: 12px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; padding: 10px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1, #ddd); background: var(--dsw-alias-bg-base, #fff); color: inherit; }
.dps-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l1, #ddd); background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary, #111); font: inherit; font-size: 12.5px; line-height: 1; padding: 8px 12px; border-radius: 8px; display: inline-flex; align-items: center; gap: 6px; cursor: pointer; white-space: nowrap; }
.dps-btn:hover { border-color: var(--dsw-alias-border-l2, #bbb); }
.dps-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4f7cff); outline-offset: 2px; }
.dps-btn[disabled] { opacity: 0.55; cursor: not-allowed; }
.dps-btn-primary { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4f7cff)); border-color: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary, #4f7cff)); color: var(--dsw-alias-label-primary-foreground, var(--dsw-alias-bg-base, #fff)); }
.dps-btn-ghost { background: transparent; border-color: transparent; color: var(--dsw-alias-label-secondary, #666); }
.dps-btn-ghost:hover { background: var(--dsw-alias-bg-layer-2, #f2f2f2); border-color: var(--dsw-alias-border-l1, #e5e5e5); color: var(--dsw-alias-label-primary, #111); }
.dps-btn-danger { color: var(--dsw-alias-state-error-primary, #dc2626); }
.dps-hint { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-tertiary, #888); margin: 0; }
.dps-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; padding: 3px 7px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2, #f3f4f6); letter-spacing: 0.04em; user-select: all; }
.dps-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 12px; }
.dps-stat { border: 1px solid var(--dsw-alias-border-l1, #eee); border-radius: 10px; padding: 10px 12px; background: var(--dsw-alias-bg-base, #fff); }
.dps-stat-label { font-size: 11.5px; color: var(--dsw-alias-label-tertiary, #888); }
.dps-stat-value { font-size: 18px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
.dps-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; padding: 3px 8px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1, #e5e5e5); color: var(--dsw-alias-label-secondary, #666); }
.dps-chip.install { border-color: var(--dsw-alias-brand-primary, #4f7cff); color: var(--dsw-alias-brand-primary, #4f7cff); }
.dps-chip.off { border-color: var(--dsw-alias-state-error-primary, #dc2626); color: var(--dsw-alias-state-error-primary, #dc2626); }
.dps-list { display: flex; flex-direction: column; gap: 2px; max-height: 320px; overflow: auto; }
.dps-item { display: flex; align-items: center; gap: 10px; padding: 7px 4px; border-bottom: 1px solid var(--dsw-alias-border-l1, #f0f0f0); font-size: 12.5px; }
.dps-item:last-child { border-bottom: none; }
.dps-item-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dps-item-meta { margin-left: auto; flex: none; color: var(--dsw-alias-label-tertiary, #999); font-size: 11.5px; display: flex; gap: 8px; align-items: center; }
.dps-item-source { margin-left: auto; flex: 0 1 55%; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--dsw-alias-label-tertiary, #999); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; }
.dps-section { display: flex; flex-direction: column; gap: 6px; }
.dps-section h4 { margin: 0; font-size: 12px; font-weight: 600; color: var(--dsw-alias-label-secondary, #666); }
.dps-empty { border: 1px dashed var(--dsw-alias-border-l1, #ddd); border-radius: 10px; padding: 18px; text-align: center; font-size: 12.5px; color: var(--dsw-alias-label-tertiary, #999); }
.dps-toasts { position: fixed; bottom: 22px; left: 50%; transform: translateX(-50%); display: flex; flex-direction: column; gap: 8px; z-index: 50; pointer-events: none; }
.dps-toast { pointer-events: auto; font-size: 12.5px; padding: 9px 14px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1, #ddd); background: var(--dsw-alias-bg-layer-1, #fff); box-shadow: 0 8px 24px rgba(0,0,0,0.12); color: var(--dsw-alias-label-primary, #111); }
.dps-toast.error { border-color: var(--dsw-alias-state-error-primary, #dc2626); color: var(--dsw-alias-state-error-primary, #dc2626); }
.dps-toast.success { border-color: var(--dsw-alias-state-success-primary, #16a34a); }
.dps-history { display: flex; flex-direction: column; gap: 4px; }
.dps-history-row { display: flex; gap: 10px; font-size: 12px; color: var(--dsw-alias-label-secondary, #666); padding: 4px 0; }
.dps-history-time { flex: none; color: var(--dsw-alias-label-tertiary, #999); font-variant-numeric: tabular-nums; }
@media (max-width: 720px) { .dps-inner { padding: calc(18px + var(--dsh-frame-top-clearance, 0px)) 16px 56px; } .dps-head { flex-direction: column; } }
`;

    function GlyphSync({ size = 20 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.9,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M6.5 10.2A5.8 5.8 0 0 1 15.9 7.9' }),
        h('path', { d: 'M16.1 4.9v3.2h-3.2' }),
        h('path', { d: 'M17.5 13.8A5.8 5.8 0 0 1 8.1 16.1' }),
        h('path', { d: 'M7.9 19.1v-3.2h3.2' }),
        h('circle', { cx: 12, cy: 12, r: 1.6, fill: 'currentColor', stroke: 'none' }),
      );
    }

    function GlyphBack({ size = 15 }) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M15 5l-7 7 7 7' }),
      );
    }

    function PanelIcon(props) {
      return h(
        'span',
        { style: { display: 'inline-flex', opacity: props?.active ? 1 : 0.82 } },
        h(GlyphSync, { size: props?.size ?? 20 }),
      );
    }

    function Btn({ children, onClick, kind = '', disabled, title, className = '' }) {
      return h(
        'button',
        {
          type: 'button',
          className: `dps-btn ${kind === 'primary' ? 'dps-btn-primary' : kind === 'ghost' ? 'dps-btn-ghost' : ''} ${className}`,
          onClick,
          disabled,
          title,
        },
        children,
      );
    }

    function Card({ title, desc, actions, wide, children }) {
      return h(
        'section',
        { className: `dps-card${wide ? ' wide' : ''}` },
        h(
          'div',
          { className: 'dps-card-head' },
          h('div', { style: { minWidth: 0 } }, h('h3', { className: 'dps-card-title' }, title), desc ? h('p', { className: 'dps-card-desc' }, desc) : null),
          actions ? h('div', { className: 'dps-card-actions' }, actions) : null,
        ),
        children,
      );
    }

    function formatTime(at) {
      if (typeof at !== 'number' || at <= 0) return '—';
      try {
        return new Date(at).toLocaleString(undefined, {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        return '—';
      }
    }

    function maskName(name) {
      return typeof name === 'string' && name !== '' ? name : 'DSH';
    }

    function SectionList({ title, items, render }) {
      if (!items || items.length === 0) return null;
      return h(
        'div',
        { className: 'dps-section' },
        h('h4', null, title),
        h('div', { className: 'dps-list' }, items.map((item, index) => h('div', { className: 'dps-item', key: `${title}-${index}` }, render(item, index)))),
      );
    }

    function Page({ t, ctx }) {
      const [state, setState] = useState({ status: 'loading', data: undefined, error: undefined });
      const [toasts, setToasts] = useState([]);
      const [busy, setBusy] = useState('');
      const [keyInput, setKeyInput] = useState('');
      const [editingKey, setEditingKey] = useState(false);
      const [relayInput, setRelayInput] = useState('');
      const [tokenInput, setTokenInput] = useState('');
      const [accountInput, setAccountInput] = useState('');
      const [showDeploy, setShowDeploy] = useState(false);
      const [showManual, setShowManual] = useState(false);
      const [workerScript, setWorkerScript] = useState('');
      const [deploySteps, setDeploySteps] = useState([]);
      const [showImport, setShowImport] = useState(false);
      const [codeInput, setCodeInput] = useState('');
      const [generatedCode, setGeneratedCode] = useState('');
      const [showLocal, setShowLocal] = useState(false);
      const mounted = useRef(true);
      const toastSeq = useRef(0);

      const pushToast = useCallback((message, tone) => {
        toastSeq.current += 1;
        const id = toastSeq.current;
        setToasts((current) => [...current, { id, message, tone }]);
        setTimeout(() => {
          if (!mounted.current) return;
          setToasts((current) => current.filter((toast) => toast.id !== id));
        }, 4200);
      }, []);

      useEffect(() => {
        mounted.current = true;
        return () => {
          mounted.current = false;
        };
      }, []);

      const exitToHome = useCallback(() => {
        try {
          const resolved = ctx.layout ?? (typeof ctx.get === 'function' ? ctx.get('layout') : undefined);
          if (resolved === undefined || resolved === null || typeof resolved.selectPanel !== 'function') {
            pushToast(t('exit.failed'), 'error');
            return;
          }
          resolved.selectPanel(null);
        } catch (error) {
          pushToast(error instanceof Error ? error.message : String(error), 'error');
        }
      }, [ctx, pushToast, t]);

      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Escape' || event.defaultPrevented) return;
          const target = event.target;
          const tag = target !== null && target !== undefined && typeof target.tagName === 'string' ? target.tagName.toLowerCase() : '';
          if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable === true) return;
          exitToHome();
        };
        document.addEventListener('keydown', onKeyDown, true);
        return () => document.removeEventListener('keydown', onKeyDown, true);
      }, [exitToHome]);

      const load = useCallback(async (markLoading) => {
        if (markLoading) setState((current) => (current.data === undefined ? { ...current, status: 'loading' } : current));
        try {
          const response = await fetch(`${API}/state`, { credentials: 'same-origin', cache: 'no-store' });
          const value = await response.json().catch(() => undefined);
          if (!mounted.current) return;
          if (!response.ok || value?.ok !== true) {
            setState((current) => ({ status: 'error', data: current.data, error: value?.error?.message ?? `HTTP ${response.status}` }));
            return;
          }
          setState({ status: 'ready', data: value, error: undefined });
        } catch (error) {
          if (!mounted.current) return;
          setState((current) => ({ status: 'error', data: current.data, error: error instanceof Error ? error.message : String(error) }));
        }
      }, []);

      useEffect(() => {
        void load(true);
      }, [load]);

      useEffect(() => {
        const timer = setInterval(() => {
          if (document.visibilityState === 'visible') void load(false);
        }, 20_000);
        return () => clearInterval(timer);
      }, [load]);

      const run = useCallback(
        async (action, payload, options = {}) => {
          const label = options.label ?? action;
          setBusy(label);
          try {
            const response = await fetch(`${API}/action`, {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action, ...(payload ?? {}) }),
            });
            const value = await response.json().catch(() => undefined);
            if (!response.ok || value?.ok !== true) {
              pushToast(value?.error?.message ?? `HTTP ${response.status}`, 'error');
              return { ok: false, error: value?.error };
            }
            if (value.state !== undefined && mounted.current) setState({ status: 'ready', data: value.state, error: undefined });
            if (options.success) pushToast(options.success, 'success');
            return { ok: true, value };
          } catch (error) {
            pushToast(error instanceof Error ? error.message : String(error), 'error');
            return { ok: false, error };
          } finally {
            if (mounted.current) setBusy('');
          }
        },
        [pushToast],
      );

      const copy = useCallback(
        async (text, message) => {
          try {
            await navigator.clipboard.writeText(text);
            pushToast(message ?? t('common.copied'), 'success');
          } catch {
            pushToast('复制失败，请手动选择文本', 'error');
          }
        },
        [pushToast, t],
      );

      const data = state.data;
      const key = data?.key;
      const relay = data?.relay;
      const local = data?.local;
      const pending = data?.pending;
      const auto = data?.auto ?? { pull: false, minutes: 5 };

      const relayState = relay?.status?.state ?? 'unknown';
      const relayTone = relayState === 'ok' ? 'ok' : relayState === 'error' ? 'bad' : relay?.configured ? 'warn' : '';

      const totalChanges = pending?.counts?.total ?? 0;

      const planSections = useMemo(() => {
        if (!pending?.plan) return [];
        const plan = pending.plan;
        return [
          {
            title: t('plan.install'),
            items: plan.install,
            render: (item) =>
              h(
                React.Fragment,
                null,
                h('span', { className: 'dps-chip install' }, t('plan.install')),
                h('span', { className: 'dps-item-name', title: item.name }, item.name),
                h('span', { className: 'dps-item-source', title: item.spec ?? item.version ?? '' }, item.spec ?? item.version ?? ''),
              ),
          },
          {
            title: t('plan.enable'),
            items: plan.enableBundles,
            render: (item) => h(React.Fragment, null, h('span', { className: 'dps-item-name' }, item.name)),
          },
          {
            title: t('plan.disable'),
            items: plan.disableBundles,
            render: (item) => h(React.Fragment, null, h('span', { className: 'dps-chip off' }, t('plan.disable')), h('span', { className: 'dps-item-name' }, item.name)),
          },
          {
            title: t('plan.rowsOn'),
            items: plan.enableRows,
            render: (item) => h('span', { className: 'dps-item-name' }, item.title ?? item.moduleName ?? item.patchId),
          },
          {
            title: t('plan.rowsOff'),
            items: plan.disableRows,
            render: (item) =>
              h(
                React.Fragment,
                null,
                h('span', { className: 'dps-chip off' }, t('plan.rowsOff')),
                h('span', { className: 'dps-item-name' }, item.title ?? item.moduleName ?? item.patchId),
              ),
          },
          {
            title: t('plan.skipped'),
            items: plan.skipped,
            render: (item) =>
              h(
                React.Fragment,
                null,
                h('span', { className: 'dps-item-name', title: item.message }, item.name),
                h('span', { className: 'dps-item-meta' }, item.message),
              ),
          },
        ];
      }, [pending, t]);

      const localBundles = local?.list ?? [];

      return h(
        'div',
        { className: 'dps-page' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'dps-inner' },
          h(
            'header',
            { className: 'dps-head' },
            Btn({
              children: [h(GlyphBack, { key: 'glyph' }), t('exit.label')],
              kind: 'ghost',
              className: 'dps-exit',
              title: t('exit.hint'),
              onClick: exitToHome,
            }),
            h(
              'div',
              { className: 'dps-head-main' },
              h('h2', { className: 'dps-title' }, t('page.title')),
              h('p', { className: 'dps-subtitle' }, t('page.subtitle')),
            ),
            h(
              'div',
              { className: 'dps-head-actions' },
              h(
                'span',
                { className: 'dps-pill' },
                h('span', { className: `dps-dot ${key?.configured ? 'ok' : ''}` }),
                key?.configured ? key.label : t('state.unconfigured'),
              ),
              Btn({ children: t('common.refresh'), kind: 'ghost', onClick: () => void load(false), disabled: state.status === 'loading' }),
            ),
          ),

          state.status === 'error'
            ? h('div', { className: 'dps-empty' }, `${t('common.error')}：${state.error ?? ''}`)
            : null,

          h(
            'div',
            { className: 'dps-grid' },

            h(
              Card,
              {
                title: t('key.title'),
                desc: t('key.desc'),
                actions: key?.configured
                  ? Btn({ children: t('key.clear'), kind: 'ghost', className: 'dps-btn-danger', disabled: busy !== '', onClick: () => void run('clear-key', {}, { success: t('key.cleared') }) })
                  : null,
              },
              key?.configured
                ? h(
                    React.Fragment,
                    null,
                    h(
                      'div',
                      { className: 'dps-row' },
                      h('span', { className: 'dps-hint' }, t('key.group')),
                      h('span', { className: 'dps-code' }, key.label),
                      Btn({ children: t('common.copy'), kind: 'ghost', onClick: () => void copy(key.label) }),
                    ),
                    h('p', { className: 'dps-hint' }, t('key.groupHint')),
                    editingKey
                      ? h(
                          'div',
                          { className: 'dps-row' },
                          h('input', {
                            className: 'dps-input',
                            type: 'password',
                            placeholder: t('key.placeholder'),
                            value: keyInput,
                            onChange: (event) => setKeyInput(event.target.value),
                            autoComplete: 'new-password',
                          }),
                          Btn({
                            children: t('common.save'),
                            kind: 'primary',
                            disabled: busy !== '' || keyInput.trim().length < 8,
                            onClick: async () => {
                              const result = await run('set-key', { key: keyInput }, { success: t('key.saved') });
                              if (result.ok) {
                                setKeyInput('');
                                setEditingKey(false);
                              }
                            },
                          }),
                          Btn({ children: t('common.cancel'), kind: 'ghost', onClick: () => { setEditingKey(false); setKeyInput(''); } }),
                        )
                      : Btn({ children: t('key.change'), onClick: () => setEditingKey(true) }),
                  )
                : h(
                    'div',
                    { className: 'dps-row' },
                    h('input', {
                      className: 'dps-input',
                      type: 'password',
                      placeholder: t('key.placeholder'),
                      value: keyInput,
                      onChange: (event) => setKeyInput(event.target.value),
                      autoComplete: 'new-password',
                    }),
                    Btn({
                      children: t('key.set'),
                      kind: 'primary',
                      disabled: busy !== '' || keyInput.trim().length < 8,
                      onClick: async () => {
                        const result = await run('set-key', { key: keyInput }, { success: t('key.saved') });
                        if (result.ok) setKeyInput('');
                      },
                    }),
                  ),
              data?.account?.signedIn
                ? h('p', { className: 'dps-hint' }, `${t('account.signedIn')}${data.account.userId ? ` · ${String(data.account.userId).slice(0, 8)}…` : ''} — ${t('account.hint')}`)
                : null,
            ),

            h(
              Card,
              {
                title: t('relay.title'),
                desc: t('relay.desc'),
                actions: h(
                  'span',
                  { className: 'dps-pill' },
                  h('span', { className: `dps-dot ${relayTone}` }),
                  relay?.configured ? (relayState === 'ok' ? t('relay.ok') : relayState === 'error' ? t('relay.bad') : t('common.unknown')) : t('relay.notConfigured'),
                ),
              },
              h(
                'div',
                { className: 'dps-row' },
                h('input', {
                  className: 'dps-input',
                  type: 'url',
                  placeholder: t('relay.placeholder'),
                  value: relayInput !== '' ? relayInput : relay?.url ?? '',
                  onChange: (event) => setRelayInput(event.target.value),
                }),
                Btn({
                  children: busy === 'save-relay' ? t('common.loading') : t('relay.save'),
                  disabled: busy !== '',
                  onClick: async () => {
                    const url = relayInput !== '' ? relayInput : relay?.url ?? '';
                    await run('save-relay', { url }, { label: 'save-relay', success: t('common.save') });
                    setRelayInput('');
                  },
                }),
                Btn({
                  children: busy === 'test-relay' ? t('relay.testing') : t('relay.test'),
                  disabled: busy !== '' || !(relayInput || relay?.url),
                  onClick: () => void run('test-relay', { url: relayInput || relay?.url }, { label: 'test-relay' }),
                }),
              ),
              relay?.configured && relay?.status?.message
                ? h('p', { className: 'dps-hint' }, `${relay.status.message}`)
                : null,

              h(
                'div',
                { className: 'dps-row' },
                Btn({ children: showDeploy ? t('common.close') : t('relay.deploy'), kind: 'ghost', onClick: () => setShowDeploy((value) => !value) }),
                Btn({
                  children: t('relay.manualCopy'),
                  kind: 'ghost',
                  disabled: busy !== '',
                  onClick: async () => {
                    const result = await run('worker-script', {});
                    const source = result?.value?.source ?? '';
                    if (source !== '') {
                      setWorkerScript(source);
                      void copy(source, t('relay.workerCopied'));
                    }
                  },
                }),
              ),

              showDeploy
                ? h(
                    'div',
                    { className: 'dps-section' },
                    h('p', { className: 'dps-hint' }, t('relay.deployHint')),
                    h('input', {
                      className: 'dps-input',
                      type: 'password',
                      placeholder: t('relay.token'),
                      value: tokenInput,
                      onChange: (event) => setTokenInput(event.target.value),
                      autoComplete: 'off',
                    }),
                    h(
                      'div',
                      { className: 'dps-row' },
                      h('input', {
                        className: 'dps-input',
                        type: 'text',
                        placeholder: t('relay.account'),
                        value: accountInput,
                        onChange: (event) => setAccountInput(event.target.value),
                      }),
                      Btn({
                        children: busy === 'deploy-worker' ? t('relay.deploying') : t('relay.deploy'),
                        kind: 'primary',
                        disabled: busy !== '' || tokenInput.trim() === '',
                        onClick: async () => {
                          const result = await run('deploy-worker', { token: tokenInput, accountId: accountInput }, { label: 'deploy-worker' });
                          if (result.ok) {
                            setTokenInput('');
                            setDeploySteps(result.value?.deployed?.steps ?? []);
                            const url = result.value?.deployed?.url;
                            pushToast(url ? `部署成功：${url}` : 'Worker 已部署，请手动填写地址', url ? 'success' : 'error');
                          }
                        },
                      }),
                    ),
                    deploySteps.length > 0
                      ? h(
                          'div',
                          { className: 'dps-list' },
                          deploySteps.map((step, index) =>
                            h(
                              'div',
                              { className: 'dps-item', key: `deploy-${index}` },
                              h('span', { className: 'dps-item-name' }, step.name),
                              h('span', { className: 'dps-item-meta' }, step.message),
                              h(
                                'span',
                                { style: { color: step.ok ? 'var(--dsw-alias-state-success-primary, #16a34a)' : 'var(--dsw-alias-state-error-primary, #dc2626)' } },
                                step.ok ? 'ok' : '!',
                              ),
                            ),
                          ),
                        )
                      : null,
                  )
                : null,

              showManual
                ? h(
                    'div',
                    { className: 'dps-section' },
                    h('p', { className: 'dps-hint' }, t('relay.manualSteps')),
                    workerScript !== ''
                      ? h('textarea', { className: 'dps-textarea', readOnly: true, value: workerScript })
                      : null,
                  )
                : null,
              h(
                'div',
                { className: 'dps-row' },
                Btn({
                  children: showManual ? t('common.close') : t('relay.manual'),
                  kind: 'ghost',
                  onClick: async () => {
                    const next = !showManual;
                    setShowManual(next);
                    if (next && workerScript === '') {
                      const result = await run('worker-script', {});
                      const source = result?.value?.source ?? '';
                      if (source !== '') setWorkerScript(source);
                    }
                  },
                }),
              ),
            ),
          ),

          h(
            Card,
            {
              title: t('sync.title'),
              wide: true,
              desc: null,
              actions: h(
                'label',
                { className: 'dps-row', style: { fontSize: '12.5px', color: 'var(--dsw-alias-label-secondary)' } },
                h('input', {
                  type: 'checkbox',
                  checked: auto.pull === true,
                  onChange: (event) => void run('set-auto', { pull: event.target.checked, minutes: auto.minutes }, { label: 'set-auto' }),
                }),
                t('sync.auto'),
                h(
                  'select',
                  {
                    className: 'dps-input',
                    style: { flex: 'none', width: '76px' },
                    value: String(auto.minutes ?? 5),
                    onChange: (event) => void run('set-auto', { pull: auto.pull === true, minutes: Number(event.target.value) }, { label: 'set-auto' }),
                  },
                  [1, 5, 15, 30, 60].map((minutes) => h('option', { key: minutes, value: String(minutes) }, `${minutes}`)),
                ),
                t('sync.minutes'),
              ),
            },
            h(
              'div',
              { className: 'dps-stats' },
              h('div', { className: 'dps-stat' }, h('div', { className: 'dps-stat-label' }, t('sync.local')), h('div', { className: 'dps-stat-value' }, local?.bundles ?? '—')),
              h('div', { className: 'dps-stat' }, h('div', { className: 'dps-stat-label' }, t('sync.localRows')), h('div', { className: 'dps-stat-value' }, local?.rows ?? '—')),
              h('div', { className: 'dps-stat' }, h('div', { className: 'dps-stat-label' }, t('sync.disabled')), h('div', { className: 'dps-stat-value' }, local?.disabledRows ?? '—')),
              h('div', { className: 'dps-stat' }, h('div', { className: 'dps-stat-label' }, t('sync.snapshotAt')), h('div', { className: 'dps-stat-value', style: { fontSize: '13px' } }, formatTime(local?.at))),
              h('div', { className: 'dps-stat' }, h('div', { className: 'dps-stat-label' }, t('sync.digest')), h('div', { className: 'dps-stat-value', style: { fontSize: '12px', fontFamily: 'ui-monospace, monospace' } }, local?.digest ?? '—')),
            ),
            h(
              'div',
              { className: 'dps-row' },
              Btn({
                children: busy === 'push' ? t('sync.pushing') : t('sync.push'),
                kind: 'primary',
                disabled: busy !== '' || !key?.configured || !relay?.configured,
                onClick: async () => {
                  const result = await run('push', {}, { label: 'push' });
                  if (result.ok) pushToast(`${t('sync.pushed')} · ${result.value?.result?.bundles ?? 0} ${t('common.items')}`, 'success');
                },
              }),
              Btn({
                children: busy === 'pull' ? t('sync.pulling') : t('sync.pull'),
                disabled: busy !== '' || !key?.configured || !relay?.configured,
                onClick: () => void run('pull', {}, { label: 'pull' }),
              }),
              Btn({
                children: busy === 'make-code' ? t('common.loading') : t('sync.code'),
                disabled: busy !== '' || !key?.configured,
                onClick: async () => {
                  const result = await run('make-code', {}, { label: 'make-code' });
                  if (result.ok) {
                    setGeneratedCode(result.value?.code ?? '');
                    pushToast(t('code.generated'), 'success');
                  }
                },
              }),
              Btn({ children: showImport ? t('common.close') : t('sync.import'), kind: 'ghost', onClick: () => setShowImport((value) => !value) }),
            ),
            h(
              'p',
              { className: 'dps-hint' },
              !key?.configured ? t('sync.noKey') : !relay?.configured ? t('sync.noRelay') : relay?.status?.state === 'error' ? relay.status.message : '',
            ),

            generatedCode !== ''
              ? h(
                  'div',
                  { className: 'dps-section' },
                  h('h4', null, t('code.title')),
                  h('p', { className: 'dps-hint' }, t('code.desc')),
                  h('textarea', { className: 'dps-textarea', readOnly: true, value: generatedCode, onFocus: (event) => event.target.select() }),
                  h(
                    'div',
                    { className: 'dps-row' },
                    Btn({ children: t('common.copy'), onClick: () => void copy(generatedCode) }),
                    Btn({ children: t('common.close'), kind: 'ghost', onClick: () => setGeneratedCode('') }),
                  ),
                )
              : null,

            showImport
              ? h(
                  'div',
                  { className: 'dps-section' },
                  h('p', { className: 'dps-hint' }, t('code.desc')),
                  h('textarea', {
                    className: 'dps-textarea',
                    placeholder: t('code.placeholder'),
                    value: codeInput,
                    onChange: (event) => setCodeInput(event.target.value),
                  }),
                  h(
                    'div',
                    { className: 'dps-row' },
                    Btn({
                      children: busy === 'import-code' ? t('code.importing') : t('code.importAction'),
                      kind: 'primary',
                      disabled: busy !== '' || codeInput.trim() === '',
                      onClick: async () => {
                        const result = await run('import-code', { code: codeInput }, { label: 'import-code' });
                        if (result.ok) {
                          setCodeInput('');
                          setShowImport(false);
                          pushToast(t('code.imported'), 'success');
                        }
                      },
                    }),
                    Btn({ children: t('common.cancel'), kind: 'ghost', onClick: () => { setShowImport(false); setCodeInput(''); } }),
                  ),
                )
              : null,
          ),

          h(
            Card,
            {
              title: t('plan.title'),
              wide: true,
              actions: pending
                ? h(
                    React.Fragment,
                    null,
                    Btn({ children: t('plan.discard'), kind: 'ghost', disabled: busy !== '', onClick: () => void run('discard', {}, { label: 'discard' }) }),
                    Btn({
                      children: busy === 'apply' ? t('plan.applying') : `${t('plan.apply')}${totalChanges > 0 ? ` (${totalChanges})` : ''}`,
                      kind: 'primary',
                      disabled: busy !== '' || totalChanges === 0,
                      onClick: async () => {
                        const result = await run('apply', {}, { label: 'apply' });
                        if (result.ok) {
                          const errors = result.value?.result?.errors ?? [];
                          pushToast(errors.length === 0 ? t('plan.applied') : t('plan.partial'), errors.length === 0 ? 'success' : 'error');
                          if (errors.length > 0) errors.slice(0, 3).forEach((message) => pushToast(message, 'error'));
                        }
                      },
                    }),
                  )
                : null,
            },
            pending
              ? h(
                  React.Fragment,
                  null,
                  h(
                    'div',
                    { className: 'dps-row', style: { flexWrap: 'wrap', gap: '10px' } },
                    h('span', { className: 'dps-chip' }, `${t('plan.from')}：${maskName(pending.remote?.device?.name)}`),
                    h('span', { className: 'dps-chip' }, `${t('plan.at')}：${formatTime(pending.at)}`),
                    h('span', { className: 'dps-chip' }, `DSH ${pending.remote?.dsh ?? '—'}`),
                    h('span', { className: 'dps-chip' }, `${pending.counts?.install ?? 0} / ${pending.counts?.enable ?? 0} / ${pending.counts?.disable ?? 0}`),
                  ),
                  totalChanges === 0 && (pending.plan?.skipped?.length ?? 0) === 0
                    ? h('div', { className: 'dps-empty' }, t('plan.clean'))
                    : null,
                  planSections.map((section) => h(SectionList, { key: section.title, title: section.title, items: section.items, render: section.render })),
                  (pending.plan?.versionNotes?.length ?? 0) > 0
                    ? h(
                        'div',
                        { className: 'dps-section' },
                        h('h4', null, t('plan.versionNotes')),
                        h(
                          'div',
                          { className: 'dps-list' },
                          pending.plan.versionNotes.map((note, index) =>
                            h(
                              'div',
                              { className: 'dps-item', key: `version-${index}` },
                              h('span', { className: 'dps-item-name' }, note.name),
                              h('span', { className: 'dps-item-meta' }, `${note.local} → ${note.remote}`),
                            ),
                          ),
                        ),
                      )
                    : null,
                )
              : h('div', { className: 'dps-empty' }, t('plan.none')),
          ),

          h(
            Card,
            {
              title: t('local.title'),
              wide: true,
              actions: Btn({ children: showLocal ? t('local.hide') : t('local.show'), kind: 'ghost', onClick: () => setShowLocal((value) => !value) }),
            },
            local?.error ? h('div', { className: 'dps-empty' }, local.error) : null,
            showLocal
              ? h(
                  'div',
                  { className: 'dps-list' },
                  localBundles.map((bundle) =>
                    h(
                      'div',
                      { className: 'dps-item', key: bundle.name },
                      h('span', { className: 'dps-item-name', title: bundle.name }, bundle.name),
                      h(
                        'span',
                        { className: 'dps-item-meta' },
                        bundle.local ? h('span', { className: 'dps-chip' }, t('local.localOnly')) : null,
                        h('span', { className: 'dps-chip' }, bundle.enabled ? t('local.on') : t('local.off')),
                        bundle.version ?? '',
                      ),
                    ),
                  ),
                )
              : null,
          ),

          h(
            Card,
            {
              title: t('history.title'),
              wide: true,
              actions: (data?.history?.length ?? 0) === 0 ? null : Btn({ children: t('history.clear'), kind: 'ghost', disabled: busy !== '', onClick: () => void run('clear-history', {}, { label: 'clear-history' }) }),
            },
            (data?.history?.length ?? 0) === 0
              ? h('div', { className: 'dps-empty' }, t('history.empty'))
              : h(
                  'div',
                  { className: 'dps-history' },
                  data.history.map((entry, index) =>
                    h(
                      'div',
                      { className: 'dps-history-row', key: `${entry.at}-${index}` },
                      h('span', { className: 'dps-history-time' }, formatTime(entry.at)),
                      h('span', { className: 'dps-chip' }, t(`kind.${entry.kind}`)),
                      h('span', { style: { flex: 1, minWidth: 0 } }, entry.message),
                      h('span', { style: { color: entry.ok ? 'var(--dsw-alias-state-success-primary, #16a34a)' : 'var(--dsw-alias-state-error-primary, #dc2626)' } }, entry.ok ? 'ok' : '!'),
                    ),
                  ),
                ),
          ),
        ),

        h('div', { className: 'dps-toasts' }, toasts.map((toast) => h('div', { key: toast.id, className: `dps-toast ${toast.tone ?? ''}` }, toast.message))),
      );
    }

    return {
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        for (const [locale, dict] of [
          ['zh', zh],
          ['en', en],
        ]) {
          try {
            ctx.effect(() => ctx.locale.register(NS, locale, dict));
          } catch (error) {
            console.warn(`[dsh-press] could not register locale ${locale}`, error);
          }
        }

        const bound = ctx.locale.bind(NS);
        const translate = (key) => {
          const value = bound(key);
          return value && value !== key ? value : (zh[key] ?? en[key] ?? key);
        };

        function TranslatedPage() {
          const t = React.useCallback((key) => translate(key), []);
          return h(Page, { t, ctx });
        }

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 6,
              label: () => translate('nav.label'),
            },
            PanelIcon,
          ),
        );

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            TranslatedPage,
          ),
        );
      },
    };
  },
});
