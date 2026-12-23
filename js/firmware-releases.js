// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import UI from './ui.js';

const { el } = UI;
const channels = { stable: '正式版', dev: '开发版' };
const filters = { scheme: '无线方案', receiver: '接收器芯片', hardware: '硬件版本', version: '固件版本', date: '发布日期' };
const orders = { newest: '日期从新到旧', oldest: '日期从旧到新', version: '版本从高到低' };
const base = new URL('/firmware/', document.baseURI);
const icon = (name, extra = '') => el('span', { class: `mi ${extra}`, 'data-i': name, 'aria-hidden': 'true' });
const text = value => el('span', { text: value });

function fileSize(bytes) {
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(2)} MiB` : `${(bytes / 1024).toFixed(1)} KiB`;
}

// Validate the bytes before handing the file to the browser. A static host
// may return index.html with status 200 for a missing asset.
async function download(button, batch, file, status) {
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.firstElementChild.replaceWith(icon('progress_activity'));
  UI.hydrateIcons(button);
  status.textContent = '';
  try {
    if (!globalThis.crypto?.subtle) throw new Error('无法校验固件，请使用 HTTPS 或 localhost');
    const url = new URL(`${encodeURIComponent(batch.id)}/${encodeURIComponent(file.name)}`, base);
    const response = await fetch(url);
    if (!response.ok) throw new Error('无法读取文件');
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength !== file.bytes) throw new Error('文件大小不符');
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
    if (hash !== file.sha256) throw new Error('SHA256 校验失败');
    const href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const link = el('a', { href, download: file.name });
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
  } catch (error) {
    status.textContent = `${file.name} · ${error.message}，请重试。`;
  } finally {
    button.disabled = false;
    button.setAttribute('aria-busy', 'false');
    button.firstElementChild.replaceWith(icon('download'));
    UI.hydrateIcons(button);
  }
}

function releaseCard(batch) {
  const status = el('p', { class: 'release-error', role: 'alert' });
  function downloadButton(file, bundle = false) {
    const label = bundle ? '下载整套' : `下载${file.target}`;
    return el('button', {
      class: bundle ? 'pill pill--primary' : 'iconbtn',
      'aria-label': `${label} · ${batch.version} · ${file.name}`,
      'data-tip': `${file.name} · ${fileSize(file.bytes)}`,
      onclick: event => download(event.currentTarget, batch, file, status)
    }, [icon('download'), bundle ? text(label) : null]);
  }
  function fileRow(file) {
    return el('li', { class: 'release-file' }, [
      text(file.target), text(file.chip), el('code', { text: file.name }),
      text(fileSize(file.bytes)), downloadButton(file)
    ]);
  }
  const apps = batch.files.filter(file => !file.maintenance);
  const maintenance = batch.files.filter(file => file.maintenance);
  return el('article', { class: 'card release-card' }, [
    el('header', {}, [
      el('h2', { class: 'workspace-title', text: `${batch.model} · ${batch.version}` }),
      el('span', { class: 'release-badge', text: channels[batch.channel] }),
      text(batch.scheme),
      el('time', { datetime: batch.date, text: batch.date, title: batch.channel === 'stable' ? '发布日期' : '构建日期（UTC）' }),
      downloadButton(batch.bundle, true)
    ]),
    el('p', { text: batch.notes }),
    el('ul', { 'aria-label': '配套固件' }, apps.map(fileRow)),
    status,
    maintenance.length ? el('details', {}, [
      el('summary', { text: '设置清除固件' }),
      el('ul', { 'aria-label': '设置清除固件' }, maintenance.map(fileRow))
    ]) : null
  ]);
}

export function releasePage(back) {
  const list = el('section', { class: 'release-list', 'aria-label': '固件列表' });
  const toolbar = el('aside', { class: 'card release-filters', 'aria-label': '固件筛选' });
  const page = el('main', { class: 'release-page', 'aria-label': '固件下载' }, [
    el('div', { class: 'release-content' }, [
      el('header', {}, [
        el('button', { class: 'iconbtn', 'aria-label': '返回 Studio+', 'data-tip': '返回 Studio+', onclick: back }, [icon('arrow_back')]),
        el('h1', { class: 'workspace-title', tabindex: '-1', text: '固件下载' })
      ]),
      el('div', { class: 'release-workspace' }, [toolbar, list])
    ])
  ]);
  let batches = [];
  const search = el('input', {
    type: 'search', class: 'parameter-input', placeholder: '搜索固件', 'aria-label': '搜索固件', oninput: render
  });
  const facets = Object.keys(filters);
  let selected = { order: 'newest' };
  function matches(row, keys) {
    return keys.every(key => !selected[key] || row[key] === selected[key]);
  }
  function options(key) {
    if (key === 'order') return Object.entries(orders);
    const other = ['channel', 'model', ...facets].filter(field => field !== key);
    const values = new Set(batches.filter(row => matches(row, other)).map(row => row[key]));
    return [['', '全部'], ...Array.from(values, value => [value, value])];
  }
  function select(key, value) {
    selected[key] = value;
    // Model and channel take precedence over any incompatible details.
    if (key === 'model' || key === 'channel') {
      let candidates = batches.filter(row => matches(row, ['model', 'channel']));
      for (const field of facets) {
        if (!selected[field]) continue;
        const remaining = candidates.filter(row => row[field] === selected[field]);
        if (remaining.length) candidates = remaining;
        else delete selected[field];
      }
    }
    render();
  }
  function render() {
    const words = search.value.trim().toLowerCase().split(/\s+/);
    const visible = batches.filter(row => matches(row, ['channel', 'model', ...facets]) &&
      words.every(word => row.searchText.includes(word)));
    if (selected.order === 'oldest') visible.reverse();
    if (selected.order === 'version') {
      visible.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }));
    }
    for (const item of toolbar.querySelectorAll('[data-choice]')) {
      item.setAttribute('aria-pressed', String((selected[item.dataset.choice] || '') === item.value));
    }
    for (const button of toolbar.querySelectorAll('[data-filter]')) {
      const key = button.dataset.filter;
      button.querySelector('.release-value').textContent = key === 'order' ? orders[selected.order] : selected[key] || '全部';
      button.disabled = key !== 'order' && options(key).length === 1;
    }
    list.replaceChildren(...visible.map(row => row.card ??= releaseCard(row)));
    list.scrollTop = 0;
    if (!visible.length) {
      const empty = !batches.length ? '公开版不提供预编译固件' :
        selected.channel && !batches.some(row => row.channel === selected.channel)
        ? `暂无${channels[selected.channel]}固件` : '没有符合筛选条件的批次';
      list.append(el('p', { class: 'card release-empty', role: 'status', text: empty }));
    }
    UI.hydrateIcons(page);
  }
  function choices(key, title, entries) {
    return el('div', { class: 'release-choices', role: 'group', 'aria-label': title }, [
      el('h2', { class: 'workspace-title', text: title }),
      ...[['', '全部'], ...entries].map(([value, label]) => el('button', {
        class: 'pill', 'data-choice': key, value, text: label, onclick: () => select(key, value)
      }))
    ]);
  }
  function filterButton(key, title) {
    const button = el('button', {
      class: 'pill', 'data-filter': key, 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      onclick: () => UI.menu({
        anchor: button, label: title,
        items: options(key).map(([value, label]) => ({
          label, checked: (selected[key] || '') === value, onPick: () => select(key, value)
        }))
      })
    }, [text(title), el('span', { class: 'release-value' }), icon('expand_more', 'pill__chevron')]);
    return button;
  }
  async function load() {
    list.replaceChildren(el('p', { class: 'release-empty', text: '正在读取发布清单…' }));
    try {
      const response = await fetch(new URL('releases.json', base), { cache: 'no-cache' });
      if (!response.ok) throw new Error();
      const catalog = await response.json();
      batches = catalog.map(row => ({
        ...row, card: null,
        receiver: row.files.find(file => file.target === '接收器').chip,
        searchText: [row.model, row.scheme, row.hardware, row.version, row.date, row.notes,
          channels[row.channel], ...row.files.flatMap(file => [file.target, file.chip, file.name])].join(' ').toLowerCase()
      }));
      batches.sort((a, b) => b.date.localeCompare(a.date) || b.batch.localeCompare(a.batch));
      const models = [...new Set(batches.map(row => row.model))].sort();
      toolbar.replaceChildren(
        search,
        el('div', { class: 'release-fields' }, [
          choices('channel', '发布渠道', Object.entries(channels)),
          choices('model', '键盘型号', models.map(model => [model, model.replace(/^ErgoAstra /, '')])),
          el('div', { class: 'release-selects' }, [
            ...Object.entries(filters).map(([key, title]) => filterButton(key, title)),
            filterButton('order', '排序')
          ])
        ]),
        el('button', { class: 'pill', onclick() {
          selected = { order: 'newest' };
          search.value = '';
          render();
          toolbar.querySelector('.release-fields').scrollTop = 0;
        } }, [icon('refresh'), text('重置筛选')])
      );
      render();
    } catch {
      toolbar.replaceChildren();
      list.replaceChildren(el('div', { class: 'release-empty' }, [
        text('无法读取固件发布清单'), el('button', { class: 'pill', text: '重试', onclick: load })
      ]));
    }
  }
  page.addEventListener('scroll', () => {
    UI.closeMenu();
    UI.hideTip();
  }, { passive: true, capture: true });
  UI.hydrateIcons(page);
  load();
  return page;
}
