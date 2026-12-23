// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import './icons.js';
import './material-svg.js';

/*  EA3 · ZMK Studio prototype — small DOM + interaction helpers.
 *
 *  Everything the prototype needs to feel like an app without a framework:
 *  icon spans, hover tooltips (M3 plain tooltips), a bottom sheet, an anchored
 *  menu, focus trapping, and keyboard shortcuts.
 */
const UI = (function (root) {
  'use strict';

  var doc = root.document;

  // Web Animations and timers take milliseconds; CSS tokens may use ms or s.
  function durationMs(name) {
    var time = getComputedStyle(doc.documentElement).getPropertyValue(name).trim();
    return parseFloat(time) * (time.endsWith('ms') ? 1 : 1000);
  }

  /* ---------------- icons ---------------- */

  /**
   * `<span class="mi" data-i="undo"></span>` is turned into the right code
   * point once icons.js is loaded. Keeping the *name* in the markup is what
   * makes tooling/icons.py able to collect the subset.
   */
  function hydrateIcons(scope) {
    scope = scope || doc;
    var map = root.StudioIcons || {};
    (scope || doc).querySelectorAll('.mi[data-i]:not([data-cp])').forEach(function (el) {
      var name = el.getAttribute('data-i');
      var stateIcon = root.StudioStateIcon && root.StudioStateIcon(name);
      if (stateIcon) {
        el.replaceChildren(stateIcon);
        el.setAttribute('data-cp', 'svg');
        return;
      }
      var cp = map[name];
      if (!cp) {
        el.textContent = '?';
        el.title = '缺少图标：' + name;
        return;
      }
      el.setAttribute('data-cp', cp);
      el.textContent = String.fromCodePoint(parseInt(cp, 16));
    });
  }

  function icon(name, opts) {
    opts = opts || {};
    var el = doc.createElement('span');
    el.className = 'mi' + (opts.className ? ' ' + opts.className : '');
    el.setAttribute('data-i', name);
    el.setAttribute('aria-hidden', 'true');
    return el;
  }

  /* ---------------- tooltips ---------------- */

  /* M3 plain tooltip: appears after ~500 ms of hover, or immediately on focus.
   * All triggers share a single viewport-positioned node. */
  var tip = null;
  var tipTimer = null;
  var tipFrame = null;

  function ensureTip() {
    if (!tip) {
      tip = doc.createElement('div');
      tip.className = 'tooltip';
      tip.setAttribute('role', 'tooltip');
    }
    if (tip.parentNode !== doc.body) doc.body.appendChild(tip);
    return tip;
  }

  function showTip(target) {
    var text = target.getAttribute('data-tip');
    if (!text || !target.isConnected) return;
    cancelAnimationFrame(tipFrame);
    var el = ensureTip();
    el.textContent = text;
    var previousTransform;
    var style = getComputedStyle(el);
    var inset = parseFloat(style.getPropertyValue('--sys-float-viewport-inset'));
    var gap = parseFloat(style.getPropertyValue('--sys-tooltip-gap'));

    function position() {
      var r = target.getBoundingClientRect();
      var width = doc.documentElement.clientWidth;
      var height = doc.documentElement.clientHeight;
      if (!target.isConnected || target.closest('[inert]') || !r.width || !r.height ||
          r.right <= 0 || r.left >= width || r.bottom <= 0 || r.top >= height) {
        hideTip();
        return;
      }
      var t = el.getBoundingClientRect();
      var top = r.top - t.height - gap;
      if (top < inset) top = Math.max(inset, Math.min(r.bottom + gap, height - t.height - inset));
      var left = Math.max(inset, Math.min(r.left + (r.width - t.width) / 2, width - t.width - inset));
      var transform = 'translate(' + left + 'px, ' + top + 'px)';
      if (transform !== previousTransform) {
        el.style.transform = transform;
        previousTransform = transform;
      }
      if (el.dataset.show !== 'true') el.dataset.show = 'true';
      // A scaled board or opening dialog can move beneath a stationary pointer.
      tipFrame = requestAnimationFrame(position);
    }
    position();
  }

  function hideTip() {
    clearTimeout(tipTimer);
    cancelAnimationFrame(tipFrame);
    if (tip) tip.dataset.show = 'false';
  }

  var tooltipsInstalled = false;

  /* A re-render replaces the focused/hovered node and the browser may never
   * fire pointerout for it, so the tooltip also hides on any pointer press,
   * scroll or Escape instead of sticking to a dead element. */
  function installTooltips() {
    if (tooltipsInstalled) return;
    tooltipsInstalled = true;
    doc.addEventListener('pointerover', function (e) {
      var t = e.target.closest && e.target.closest('[data-tip]');
      if (!t || t.contains(e.relatedTarget)) return;
      clearTimeout(tipTimer);
      tipTimer = setTimeout(function () { showTip(t); }, e.pointerType === 'mouse' ? durationMs('--sys-tooltip-delay') : 0);
    });
    doc.addEventListener('pointerout', function (e) {
      var t = e.target.closest && e.target.closest('[data-tip]');
      if (t && !t.contains(e.relatedTarget)) hideTip();
    });
    doc.addEventListener('focusin', function (e) {
      var t = e.target.closest && e.target.closest('[data-tip]');
      hideTip();
      if (t) showTip(t);
    });
    doc.addEventListener('focusout', hideTip);
    doc.addEventListener('pointerdown', hideTip, true);
    doc.addEventListener('scroll', hideTip, true);
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') hideTip();
    }, true);
    doc.addEventListener('render', hideTip);
  }

  /* ---------------- small builders ---------------- */

  function el(tag, attrs, children) {
    var node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v == null || v === false) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === 'style') node.style.cssText = v;
        else node.setAttribute(k, v === true ? '' : v);
      });
    }
    /* `class` also accepts an array so a recipe can spell its flags out; one
     * stray string in the array must not reach className (the browser then
     * drops the class list together with the element's type). */
    (Array.isArray(children) ? children : [children]).forEach(function (c) {
      if (c == null || c === false) return;
      node.appendChild(typeof c === 'string' ? doc.createTextNode(c) : c);
    });
    return node;
  }

  /* ---------------- anchored menu ----------------
   * A menu is not modal: it floats above the page, the page behind stays
   * live, and a pointer press outside (or Escape) closes it. That difference
   * is why it is not built on openSurface(): a scrim would dim the board the
   * menu is acting on. */

  var openMenu = null;

  /**
   * @param {{anchor:Element, items:Array<{icon?:string,label:string,sub?:string,
   *          checked?:boolean,disabled?:boolean,onPick?:function()}|'sep'|{head:string}>,
   *        label?:string, align?:'start'|'center'|'end', variant?:'canvas'|'connection'}} opts
   */
  function menu(opts) {
    if (openMenu && openMenu.anchor === opts.anchor) {
      closeMenu();
      return { panel: null, close: closeMenu };
    }
    closeMenu();
    var anchor = opts.anchor;
    var panel = el('div', { class: 'menu-panel' + (opts.variant ? ' menu-panel--' + opts.variant : ''),
      role: 'menu', 'aria-label': opts.label || '菜单' });

    var submenu = null;
    var submenuAnchor = null;
    function closeSubmenu() {
      if (submenu) submenu.remove();
      if (submenuAnchor) submenuAnchor.setAttribute('aria-expanded', 'false');
      if (openMenu) openMenu.submenu = null;
      submenu = null; submenuAnchor = null;
    }
    function showSubmenu(button, item, focus) {
      closeSubmenu();
      submenuAnchor = button;
      button.setAttribute('aria-expanded', 'true');
      submenu = el('div', { class: 'menu-panel menu-panel--nested', role: 'menu', 'aria-label': item.label });
      item.items.forEach(function (child) {
        submenu.appendChild(el('button', { class: 'menu__item', role: 'menuitemradio',
          'aria-checked': String(!!child.checked), disabled: !!child.disabled,
          onclick: function () { closeMenu(); if (child.onPick) child.onPick(); }
        }, [icon(child.icon || 'layers'), el('span', { class: 'menu__label', text: child.label })]));
      });
      doc.body.appendChild(submenu);
      openMenu.submenu = submenu;
      hydrateIcons(submenu);
      panel.getAnimations().forEach(function (animation) { animation.finish(); });
      var r = panel.getBoundingClientRect();
      var row = button.getBoundingClientRect();
      var bounds = submenu.getBoundingClientRect();
      var gap = parseFloat(getComputedStyle(submenu).getPropertyValue('--sys-menu-submenu-gap'));
      var left = r.right + gap;
      if (left + bounds.width > root.innerWidth - inset) left = r.left - bounds.width - gap;
      submenu.style.left = Math.max(inset, left) + 'px';
      submenu.style.top = Math.max(inset, Math.min(row.top, root.innerHeight - bounds.height - inset)) + 'px';
      submenu.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); event.stopPropagation();
          var items = Array.prototype.slice.call(submenu.querySelectorAll('button:not([disabled])'));
          var index = items.indexOf(doc.activeElement);
          items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length].focus();
        }
        if (event.key === 'ArrowLeft' || event.key === 'Escape') {
          event.preventDefault(); event.stopPropagation(); closeSubmenu(); button.focus();
        }
      });
      if (focus) submenu.querySelector('button:not([disabled])').focus();
    }

    opts.items.forEach(function (it) {
      if (it === 'sep') { panel.appendChild(el('div', { class: 'menu__sep', role: 'separator' })); return; }
      if (it.head) { panel.appendChild(el('div', { class: 'menu__head', text: it.head })); return; }
      panel.appendChild(el('button', {
        class: 'menu__item',
        role: it.checked === undefined ? 'menuitem' : 'menuitemradio',
        'aria-checked': it.checked === undefined ? null : String(!!it.checked),
        disabled: !!it.disabled,
        'aria-haspopup': it.items ? 'menu' : null,
        'aria-expanded': it.items ? 'false' : null,
        onpointerenter: function (event) { if (it.items && !it.disabled) showSubmenu(event.currentTarget, it, false); else closeSubmenu(); },
        onkeydown: function (event) {
          if (it.items && event.key === 'ArrowRight') { event.preventDefault(); event.stopPropagation(); showSubmenu(event.currentTarget, it, true); }
        },
        onclick: function (event) {
          if (it.items) { showSubmenu(event.currentTarget, it, true); return; }
          closeMenu();
          anchor.focus({ preventScroll: true });
          if (it.onPick) it.onPick();
        }
      }, [
        it.icon ? icon(it.icon) : el('span', { class: 'mi menu__icon-spacer', 'aria-hidden': 'true' }),
        el('div', { class: 'menu__text' }, [
          el('div', { class: 'menu__label', text: it.label }),
          it.sub ? el('div', { class: 'menu__sub', text: it.sub }) : null,
          it.text ? el('div', { class: 'menu__sub', text: it.text }) : null
        ]),
        it.items ? icon('chevron_right', { className: 'menu__arrow' }) : null
      ]));
    });

    doc.body.appendChild(panel);
    hydrateIcons(panel);

    /* place under the anchor (centred on it), flip up when there is no room,
     * and clamp to the viewport on both axes so a menu on the right edge never
     * leaves screen */
    var r = anchor.getBoundingClientRect();
    // offsetWidth/Height ignore the opening scale animation; a transformed
    // rect would be ~4% narrower and the menu would settle off-centre.
    var prWidth = panel.offsetWidth;
    var prHeight = panel.offsetHeight;
    var style = getComputedStyle(panel);
    var inset = parseFloat(style.getPropertyValue('--sys-float-viewport-inset'));
    var gap = parseFloat(style.getPropertyValue('--sys-menu-anchor-gap'));
    var align = opts.align || 'center';
    var left;
    if (align === 'end') left = r.right - prWidth;
    else if (align === 'start') left = r.left;
    else left = r.left + r.width / 2 - prWidth / 2;
    left = Math.max(inset, Math.min(left, root.innerWidth - prWidth - inset));
    var top = r.bottom + gap;
    if (top + prHeight > root.innerHeight - inset) top = Math.max(inset, r.top - prHeight - gap);
    panel.style.left = Math.round(left) + 'px';
    panel.style.top = Math.round(top) + 'px';

    openMenu = { panel: panel, anchor: anchor, closeSubmenu: closeSubmenu };
    if (anchor.setAttribute) {
      rotateMenuArrow(anchor);
      anchor.setAttribute('aria-expanded', 'true');
    }

    panel.addEventListener('keydown', function (e) {
      var items = Array.prototype.slice.call((e.target.closest('[role="menu"]') || panel).querySelectorAll(':scope > .menu__item:not([disabled])'));
      var at = items.indexOf(doc.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!items.length) return;
        var step = e.key === 'ArrowDown' ? 1 : -1;
        items[(at + step + items.length) % items.length].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        anchor.focus();
      }
    });
    /* deferred so the press that opened the menu does not close it again */
    setTimeout(function () {
      if (!openMenu || openMenu.panel !== panel) return;
      doc.addEventListener('pointerdown', onOutside, true);
      var first = panel.querySelector('.menu__item:not([disabled])');
      if (first) first.focus();
    }, 0);
    return { panel: panel, close: closeMenu };
  }

  function onOutside(e) {
    if (!openMenu) return;
    if (openMenu.panel.contains(e.target) || openMenu.anchor.contains(e.target) ||
        (openMenu.submenu && openMenu.submenu.contains(e.target))) return;
    closeMenu();
  }

  function rotateMenuArrow(anchor) {
    var angle = Number(anchor.dataset.arrowAngle || 0) + 180;
    anchor.dataset.arrowAngle = String(angle);
    anchor.style.setProperty('--menu-arrow-angle', angle + 'deg');
  }

  function closeMenu() {
    if (!openMenu) return;
    doc.removeEventListener('pointerdown', onOutside, true);
    openMenu.closeSubmenu();
    openMenu.panel.remove();
    if (openMenu.anchor.getAttribute) {
      rotateMenuArrow(openMenu.anchor);
      openMenu.anchor.setAttribute('aria-expanded', 'false');
    }
    openMenu = null;
  }

  function anyMenuOpen() { return !!openMenu; }

  /* ---------------- bottom sheet / dialog ---------------- */

  var openStack = [];
  var surfaceId = 0;

  function focusables(node) {
    return Array.prototype.slice.call(node.querySelectorAll(
      'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'
    )).filter(function (n) { return n.offsetParent !== null; });
  }

  /**
   * Open a modal dialog. Everything is an overlay — nothing navigates.
   * @param {{title:string, icon?:string, compactTitle?:boolean, content:Node, actions?:Node[], onClose?:function}} opts
   */
  function openSurface(opts) {
    var titleId = 'surface-title-' + (++surfaceId);
    var scrim = el('div', { class: 'scrim', 'data-surface-scrim': 'true' });
    var panel = el('div', {
      class: opts.compactTitle ? 'dialog dialog--compact-title' : 'dialog',
      role: 'dialog',
      tabindex: '-1',
      'aria-modal': 'true',
      'aria-labelledby': titleId
    });

    var header = el('div', { class: 'dialog__head' }, [
      el('div', { class: 'surface__titles' }, [
        opts.icon ? icon(opts.icon, { className: 'dialog__icon' }) : null,
        el('h2', { id: titleId, class: 'dialog__title', text: opts.title })
      ]),
      el('button', {
        class: 'iconbtn dialog__close', 'aria-label': '关闭', 'data-tip': '关闭 (Esc)',
        onclick: function () { close(); }
      }, [icon('close')])
    ]);

    panel.appendChild(header);
    var body = el('div', { class: 'dialog__body-wrap' });
    if (opts.content) body.appendChild(opts.content);
    panel.appendChild(body);
    if (opts.actions && opts.actions.length) {
      panel.appendChild(el('div', { class: 'surface__actions' }, opts.actions));
    }

    var closed = false;
    var previous = doc.activeElement;
    var stage = doc.querySelector('.stage');
    if (stage) stage.inert = true;
    openStack.forEach(function (s) { s.panel.inert = true; });
    scrim.appendChild(panel);
    doc.body.appendChild(scrim);
    doc.body.dataset.surface = 'open';

    function onKey(e) {
      if (openStack[openStack.length - 1] !== handle) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var f = focusables(panel);
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (doc.activeElement === first || doc.activeElement === panel)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    function close() {
      if (closed) return;
      closed = true;
      doc.removeEventListener('keydown', onKey, true);
      scrim.remove();
      hideTip();
      openStack = openStack.filter(function (s) { return s !== handle; });
      if (!openStack.length) {
        delete doc.body.dataset.surface;
        var current = doc.querySelector('.stage');
        if (current) current.inert = false;
      } else openStack[openStack.length - 1].panel.inert = false;
      if (previous && previous.isConnected && previous.focus) previous.focus();
      if (opts.onClose) opts.onClose();
    }

    scrim.addEventListener('mousedown', function (e) {
      if (e.target === scrim) close();
    });
    doc.addEventListener('keydown', onKey, true);

    var handle = { close: close, panel: panel, body: body };
    openStack.push(handle);
    hydrateIcons(panel);
    requestAnimationFrame(function () { scrim.dataset.open = 'true'; });
    (panel.querySelector('[autofocus]') || panel).focus();
    return handle;
  }

  function anySurfaceOpen() { return openStack.length > 0; }
  function closeTopSurface() { if (openStack.length) openStack[openStack.length - 1].close(); }

  /* Keep edge fades tied to scroll distance instead of restarting a timed fade
   * at the boundary. Batch resize, scroll and list updates into one frame. */
  function scrollEdgeFade(viewport, scroller) {
    var frame = null;

    function update() {
      frame = null;
      if (!scroller.isConnected) return;
      var height = scroller.clientHeight;
      var depth = Math.min(height / 2, parseFloat(getComputedStyle(viewport).getPropertyValue('--sys-scroll-edge-depth')));
      var maxScroll = Math.max(0, scroller.scrollHeight - height);
      var position = Math.max(0, Math.min(maxScroll, scroller.scrollTop));
      function opacity(distance) {
        // Layout heights are rounded; leave the edge clear at rest.
        var progress = depth > 1 ? Math.max(0, Math.min(1, (distance - 1) / (depth - 1))) : 0;
        return progress * progress * (3 - 2 * progress);
      }
      viewport.style.setProperty('--scroll-edge-start', opacity(position));
      viewport.style.setProperty('--scroll-edge-end', opacity(maxScroll - position));
      viewport.style.setProperty('--scroll-edge-gutter', (scroller.offsetWidth - scroller.clientWidth) + 'px');
    }

    function refresh() {
      if (frame === null) frame = requestAnimationFrame(update);
    }

    var observer = new ResizeObserver(refresh);
    observer.observe(scroller);
    scroller.addEventListener('scroll', refresh, { passive: true });
    refresh();
    return {
      refresh: refresh,
      disconnect: function () {
        observer.disconnect();
        scroller.removeEventListener('scroll', refresh);
        if (frame !== null) cancelAnimationFrame(frame);
      }
    };
  }

  /* ---------------- pointer / keyboard plumbing ---------------- */

  /* Shift-click multi-select for the board; capture phase because the keys are
   * created by design-keyboards.js and would otherwise need their own listeners. */
  function installBoardSelection(host, selectFn) {
    host.addEventListener('click', function (e) {
      var key = e.target.closest('.key');
      if (!key) return;
      e.preventDefault();
      selectFn(Number(key.dataset.pos), e.shiftKey || e.metaKey || e.ctrlKey);
    }, true);
  }


  return {
    el: el,
    durationMs: durationMs,
    hydrateIcons: hydrateIcons,
    installTooltips: installTooltips,
    installBoardSelection: installBoardSelection,
    hideTip: hideTip,
    scrollEdgeFade: scrollEdgeFade,
    menu: menu,
    closeMenu: closeMenu,
    anyMenuOpen: anyMenuOpen,
    openSurface: openSurface,
    closeTopSurface: closeTopSurface,
    anySurfaceOpen: anySurfaceOpen
  };
})(window);

export default UI;
