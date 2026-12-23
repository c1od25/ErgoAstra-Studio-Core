// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import UI from './ui.js';

/* Local browser keyboard preview; independent of keymap edits and device RPC. */
const createShowKey = (function () {
  'use strict';
  var held = new Map();
  var released = new Map();
  var previous = new Map();
  var maxGroups = 50;
  var bounceWindowMs = 30;
  var keyNames = { ShiftLeft: 'LShift', ShiftRight: 'RShift', ControlLeft: 'LCtrl', ControlRight: 'RCtrl',
    AltLeft: 'LAlt', AltRight: 'RAlt', MetaLeft: 'LWin', MetaRight: 'RWin', Space: 'Space' };
  var groups = [];
  var renderedGroups = new Map();
  var logFrame = null;
  var presses = [];
  var samples = [];
  var chartCeiling = 120;
  var diagnoses = [];
  var suspicious = 0;
  var renderedSuspicious = 0;
  var host;
  var log;
  var logEdges;
  var apmValue;
  var diagnosisButton;
  var clearButton;
  var line;
  var area;
  var fillCutout;
  var lastPath;

  function foreground() {
    return !!host && host.isConnected && !host.closest('#app-root[inert]') &&
      document.visibilityState === 'visible' && document.hasFocus();
  }
  function resetKeyTiming() {
    // A focus gap can hide key releases; never diagnose across that gap.
    held.clear();
    released.clear();
    previous.clear();
  }
  function currentApm(now) {
    var expired = 0;
    while (expired < presses.length && presses[expired] <= now - 5000) expired++;
    if (expired) presses.splice(0, expired);
    return presses.length * 12;
  }
  function updateChart() {
    if (!host || !host.isConnected) return;
    var now = performance.now();
    var apm = currentApm(now);
    var value = apm + ' APM';
    if (apmValue.textContent !== value) apmValue.textContent = value;
    // Keep the preceding point so the leftmost visible segment is not rebuilt abruptly.
    samples = samples.filter(function (sample, index, all) {
      return sample.time >= now - 20000 || (index + 1 < all.length && all[index + 1].time >= now - 20000);
    });
    // Seed an idle baseline so the first input grows out of zero-speed history.
    if (!samples.length) {
      for (var second = 20; second > 0; second--) samples.push({ time: now - second * 1000, value: 0 });
    }
    var sample = { time: now, value: apm };
    if (samples.length && Math.floor(samples[samples.length - 1].time / 1000) === Math.floor(now / 1000)) {
      samples[samples.length - 1] = sample;
    } else samples.push(sample);
    // Keep the session scale stable when a peak leaves the visible window.
    chartCeiling = Math.max(chartCeiling, apm);
    // SVG mask repaints compete with canvas panning. Keep sampling so the
    // first tick after release can draw the current history without a gap.
    if (document.querySelector('.canvas-stage[data-panning="true"]')) return;
    // A flat history can slide without changing the visible line. Keep the
    // same SVG geometry until there is something new for the browser to paint.
    if (samples.every(function (sample) { return sample.value === 0; })) {
      paintChart('M 0,36 L 1000,36', 0);
      return;
    }
    var ceiling = chartCeiling;
    var points = samples.map(function (sample) {
      return { x: (sample.time - now + 20000) / 20, y: 36 - sample.value / ceiling * 32 };
    });
    var path = 'M ' + points[0].x + ',' + points[0].y;
    // Horizontal handles keep each segment within its measured endpoints, without overshoot.
    points.slice(1).forEach(function (point, index) {
      var before = points[index];
      var middle = (before.x + point.x) / 2;
      path += ' C ' + middle + ',' + before.y + ' ' + middle + ',' + point.y + ' ' + point.x + ',' + point.y;
    });
    paintChart(path, points[0].x);
  }
  function paintChart(path, startX) {
    if (path === lastPath) return;
    lastPath = path;
    line.setAttribute('d', path);
    fillCutout.setAttribute('d', path);
    area.setAttribute('d', path + ' L 1000,36 L ' + startX + ',36 Z');
  }
  function eventRow(entry) {
    var date = new Date(performance.timeOrigin + entry.at);
    var time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(function (value) {
      return String(value).padStart(2, '0');
    }).join(':') + '.' + String(date.getMilliseconds()).padStart(3, '0');
    return UI.el('div', { class: 'showkey__event', 'data-action': entry.action }, [
      UI.el('time', { class: 'showkey__time', text: time }),
      UI.el('kbd', { class: 'showkey__chip', text: entry.key, title: entry.code }),
      UI.el('span', { class: 'showkey__action', text: entry.action === 'KeyDown' ? 'Key DOWN' : 'Key UP' })
    ]);
  }
  function renderLog() {
    logFrame = null;
    // A new press returns to the latest entry; releases alone respect scrollback.
    var hasNewPress = !renderedGroups.has(groups.at(-1));
    var followLatest = hasNewPress || log.scrollHeight - log.clientHeight - log.scrollTop < 8;
    var visibleGroups = new Set(groups);
    for (var [group, row] of renderedGroups) {
      if (visibleGroups.has(group)) continue;
      row.remove();
      renderedGroups.delete(group);
    }
    var added = document.createDocumentFragment();
    for (var group of groups) {
      var row = renderedGroups.get(group);
      if (!row) {
        row = UI.el('div', { class: 'showkey__group' }, [eventRow(group.down)]);
        renderedGroups.set(group, row);
        added.append(row);
      }
      if (group.up && row.childElementCount === 1) row.append(eventRow(group.up));
    }
    if (added.firstChild) log.append(added);
    if (followLatest) log.scrollTop = log.scrollHeight;
    logEdges.refresh();
    clearButton.disabled = false;
    if (renderedSuspicious !== suspicious) {
      renderedSuspicious = suspicious;
      diagnosisButton.dataset.suspicious = 'true';
      diagnosisButton.setAttribute('aria-label', '按键诊断：疑似抖动 ' + suspicious + ' 次');
    }
  }
  function capture(event) {
    if (!foreground() || UI.anySurfaceOpen()) { resetKeyTiming(); return; }
    var down = event.type === 'keydown';
    var group = held.get(event.code);
    // Releases and repeats from a press outside Studio can arrive after refocusing.
    if (!group && (!down || event.repeat)) return;
    if (group && down) return;
    var at = event.timeStamp;
    var label = group ? group.down.key : keyNames[event.code] || (event.code.startsWith('Key') ? event.code.slice(3) : event.key);
    var entry = { at: at, key: label, code: event.code, action: down ? 'KeyDown' : 'KeyUp' };
    if (down) {
      var gap = released.has(event.code) ? at - released.get(event.code) : null;
      if (gap != null && gap >= 0 && gap < bounceWindowMs) {
        suspicious++;
        diagnoses = [{ ...entry, interval: Math.round(at - previous.get(event.code)) }]
          .concat(diagnoses.slice(0, 1));
      }
      var now = performance.now();
      presses.push(now);
      chartCeiling = Math.max(chartCeiling, currentApm(now));
      previous.set(event.code, at);
      released.delete(event.code);
      group = { down: entry, up: null };
      held.set(event.code, group);
      groups.push(group);
      if (groups.length > maxGroups) groups.shift();
    } else {
      released.set(event.code, at);
      held.delete(event.code);
      // A late release completes only its original group, even when other keys were pressed in between.
      if (!groups.includes(group)) return;
      group.up = entry;
    }
    // Collect every accepted event; only coalesce the DOM updates.
    if (logFrame === null) logFrame = requestAnimationFrame(renderLog);
  }
  function svgElement(tag, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (name) { node.setAttribute(name, attrs[name]); });
    return node;
  }
  function clearLog() {
    var restoreFocus = document.activeElement === clearButton;
    if (logFrame !== null) cancelAnimationFrame(logFrame);
    logFrame = null;
    groups.length = 0;
    renderedGroups.clear();
    presses = []; samples = []; chartCeiling = 120; diagnoses = []; suspicious = 0; renderedSuspicious = 0;
    log.replaceChildren();
    logEdges.refresh();
    clearButton.disabled = true;
    delete diagnosisButton.dataset.suspicious;
    diagnosisButton.setAttribute('aria-label', '按键诊断');
    resetKeyTiming(); updateChart();
    if (restoreFocus) diagnosisButton.focus({ preventScroll: true });
  }
  function openDiagnosis() {
    var content = UI.el('div', { class: 'dialog__content' }, [
      UI.el('p', { class: 'dialog__text showkey__diagnosis-summary',
        text: '疑似抖动 ' + suspicious + ' 次 （同键抬起后 ' + bounceWindowMs + ' ms 内再次触发）' })
    ]);
    if (diagnoses.length) {
      content.append(UI.el('ul', { class: 'showkey__diagnoses', role: 'list', 'aria-label': '最近的疑似抖动记录' },
        diagnoses.map(function (entry) {
          return UI.el('li', { class: 'showkey__diagnosis' }, [
            eventRow(entry), UI.el('div', { class: 'showkey__detail', text: '间隔 ' + (entry.interval / 1000).toFixed(3) + ' s' })
          ]);
        })));
    }
    UI.openSurface({ title: '按键诊断', icon: 'warning', compactTitle: true, content: content });
  }
  document.addEventListener('keydown', capture, true);
  document.addEventListener('keyup', capture, true);
  window.addEventListener('blur', resetKeyTiming);
  window.addEventListener('pagehide', resetKeyTiming);
  document.addEventListener('visibilitychange', resetKeyTiming);
  document.addEventListener('focusin', function () { if (UI.anySurfaceOpen() || !foreground()) resetKeyTiming(); });
  // Leave the log and controls untouched during timed speed updates.
  window.setInterval(function () { if (foreground()) updateChart(); }, 50);
  return function () {
    // The shell re-renders on navigation; keep the populated SVG and scroll state.
    if (host) return host;
    host = UI.el('aside', { class: 'showkey', 'aria-label': 'ShowKey 键盘测试' });
    var chart = svgElement('svg', { class: 'showkey__chart', viewBox: '0 0 1000 40', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    var defs = svgElement('defs', {});
    var gradient = svgElement('linearGradient', { id: 'showkey-speed-fill', gradientUnits: 'userSpaceOnUse', x1: '0', y1: '4', x2: '0', y2: '36' });
    gradient.append(svgElement('stop', { class: 'showkey__chart-fill-start', offset: '0%', 'stop-color': 'currentColor' }),
      svgElement('stop', { offset: '100%', 'stop-color': 'currentColor', 'stop-opacity': '0' }));
    var fade = svgElement('linearGradient', { id: 'showkey-edge-fade', x1: '0%', y1: '0%', x2: '100%', y2: '0%' });
    ['0%', '10%', '90%', '100%'].forEach(function (offset, index) {
      fade.append(svgElement('stop', { offset: offset, 'stop-color': 'white', 'stop-opacity': index === 0 || index === 3 ? '0' : '1' }));
    });
    var mask = svgElement('mask', { id: 'showkey-edges', maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: '1000', height: '40' });
    mask.append(svgElement('rect', { x: '0', y: '0', width: '1000', height: '40', fill: 'url(#showkey-edge-fade)' }));
    // Remove the stroke footprint from the fill to prevent double compositing.
    var fillMask = svgElement('mask', { id: 'showkey-fill-cutout', maskUnits: 'userSpaceOnUse', x: '0', y: '0', width: '1000', height: '40', 'mask-type': 'luminance' });
    fillCutout = svgElement('path', { d: '', fill: 'none', stroke: 'black', class: 'showkey__chart-cutout',
      'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'vector-effect': 'non-scaling-stroke' });
    fillMask.append(svgElement('rect', { x: '0', y: '0', width: '1000', height: '40', fill: 'white' }), fillCutout);
    defs.append(gradient, fade, mask, fillMask);
    area = svgElement('path', { class: 'showkey__chart-area', d: '', fill: 'url(#showkey-speed-fill)', mask: 'url(#showkey-fill-cutout)' });
    line = svgElement('path', { class: 'showkey__chart-line', d: '', 'vector-effect': 'non-scaling-stroke' });
    var plot = svgElement('g', { mask: 'url(#showkey-edges)' });
    plot.append(area, line);
    chart.append(defs, plot);
    apmValue = UI.el('span', { class: 'showkey__apm', text: '0 APM' });
    log = UI.el('div', { class: 'showkey__log', role: 'log', 'aria-label': '按键事件记录' });
    var logWindow = UI.el('div', { class: 'scroll-edge-window showkey__log-window' }, [log]);
    logEdges = UI.scrollEdgeFade(logWindow, log);
    diagnosisButton = UI.el('button', { id: 'showkey-diagnostics', class: 'iconbtn', type: 'button',
      'aria-label': '按键诊断', 'aria-haspopup': 'dialog', 'data-tip': '按键诊断', onclick: openDiagnosis }, [
      UI.el('span', { class: 'mi', 'data-i': 'warning', 'aria-hidden': 'true' })
    ]);
    clearButton = UI.el('button', { id: 'showkey-clear', class: 'iconbtn', type: 'button', disabled: true,
      'aria-label': '清空 ShowKey 记录', 'data-tip': '清空 ShowKey 记录', onclick: clearLog }, [
      UI.el('span', { class: 'mi', 'data-i': 'delete', 'aria-hidden': 'true' })
    ]);
    host.append(
      UI.el('div', { class: 'showkey__head' }, [
        UI.el('h2', { class: 'workspace-title showkey__title', text: 'ShowKey:' }),
        UI.el('div', { class: 'showkey__controls' }, [diagnosisButton, clearButton])
      ]),
      UI.el('div', { class: 'showkey__speed' }, [apmValue, chart]),
      logWindow
    );
    queueMicrotask(updateChart);
    return host;
  };
})();

export { createShowKey };
