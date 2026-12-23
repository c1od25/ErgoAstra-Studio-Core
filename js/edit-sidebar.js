// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import UI from './ui.js';

export function createEditSidebar(content) {
  return UI.el('div', {
    class: 'card edit-sidebar', role: content ? 'complementary' : null,
    'aria-label': content ? '键位绑定' : null
  }, content || []);
}

function list(title, id, items) {
  return UI.el('section', { class: 'edit-sidebar__group', 'aria-labelledby': id }, [
    UI.el('h2', { id, text: title }),
    UI.el('div', { class: 'edit-sidebar__list' }, items.map(item => UI.el('button', {
      id: item.id, class: 'pill', 'aria-pressed': String(item.selected), disabled: item.disabled, onclick: item.pick
    }, [UI.el('span', { text: item.name, title: item.name })])))
  ]);
}

export function sidebarGroups(behaviors, modifiers, layers) {
  return [
    list('Behavior:', 'behavior-heading', behaviors),
    UI.el('section', { class: 'edit-sidebar__group edit-sidebar__mods', 'aria-labelledby': 'mods-heading' }, [
      UI.el('h2', { id: 'mods-heading', text: 'Mods:' }),
      UI.el('div', { class: 'edit-sidebar__modifiers', role: modifiers.name ? 'group' : null, 'aria-label': modifiers.name },
        modifiers.items.map(item => UI.el('button', {
          id: item.id, class: 'pill', type: 'button', 'aria-pressed': String(item.selected),
          'aria-disabled': item.busy ? 'true' : null, disabled: item.disabled, onclick: item.pick
        }, [item.name])))
    ]),
    list('Layer:', 'layer-heading', layers)
  ];
}

export function sidebarScroll(sidebar) {
  return Array.from(sidebar?.querySelectorAll('.edit-sidebar__list') || [], list => list.scrollTop);
}

export function restoreSidebarScroll(sidebar, positions) {
  sidebar.querySelectorAll('.edit-sidebar__list').forEach((list, index) => { list.scrollTop = positions[index] ?? 0; });
}

export function updateEditSidebar(sidebar, content) {
  const focused = document.activeElement;
  const focusId = sidebar.contains(focused) ? focused.id : '';
  const scroll = sidebarScroll(sidebar);
  sidebar.replaceChildren(...content);
  restoreSidebarScroll(sidebar, scroll);
  if (focusId && !UI.anySurfaceOpen()) sidebar.querySelector('#' + CSS.escape(focusId))?.focus({ preventScroll: true });
}
