// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import image from '../assets/project-intro-details.svg?url&no-inline';
import UI from './ui.js';

// Text bounds in the original SVG viewBox (24 93 676 147).
// A null href leaves the label readable but outside the keyboard tab order.
const topics = [
  { id: 'hardware', label: 'PCB HARDWARE', width: 112, href: null },
  { id: 'firmware', label: 'ZMK FORK FIRMWARE', width: 159, href: '#releases' },
  { id: 'studio', label: 'ZMK STUDIO FORK SOFTWARE', width: 225, href: null },
  { id: 'enclosure', label: 'ENCLOSURE', width: 84, href: null },
  { id: 'visual', label: 'VISUAL', width: 56, href: null }
];

export function projectDetails(studioPath = '') {
  return UI.el('div', { class: 'project-details' }, [
    UI.el('img', { src: image, alt: 'Designed by God Pool' }),
    ...topics.map(({ id, label, width, href }, index) => {
      const link = href && href.startsWith('#') ? studioPath + href : href;
      return UI.el(link ? 'a' : 'span', {
        'data-topic': id, href: link, role: link ? null : 'img',
        'aria-label': id === 'firmware' ? `${label} · 下载固件` : label,
        style: `top:${index * 32 / 147 * 100}%;width:${width / 676 * 100}%`
      });
    })
  ]);
}
