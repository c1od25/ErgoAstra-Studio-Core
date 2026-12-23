// SPDX-License-Identifier: Apache-2.0
// ErgoAstra Studio+ Web adaptation; see NOTICE.
import UI from './ui.js';

/*  EA3 · ZMK Studio prototype — dialog helpers.
 *
 *  Confirmations are real M3 basic dialogs: they block, they name the
 *  destructive action from the user's point of view ("删除图层"), and the
 *  destructive action never takes the default focus.
 */
  /**
   * @param {{title:string, body:string|Node, icon?:string, compactTitle?:boolean, confirmLabel:string,
   *          cancelLabel?:string|false, destructive?:boolean, onClose?:function, onConfirm:function}} opts
   */
  export function confirm(opts) {
    var content = UI.el('div', { class: 'dialog__content dialog__copy' }, [
      typeof opts.body === 'string'
        ? UI.el('p', { class: 'dialog__text', text: opts.body })
        : opts.body
    ]);
    var handle = UI.openSurface({
      title: opts.title,
      icon: opts.icon,
      compactTitle: opts.compactTitle,
      onClose: opts.onClose,
      content: content,
      actions: [
        opts.cancelLabel === false ? null : UI.el('button', {
          class: 'pill dialog__cancel',
          onclick: function () { handle.close(); }
        }, [opts.cancelLabel || '取消']),
        UI.el('button', {
          class: 'pill pill--primary' + (opts.destructive ? ' dialog__destructive' : ''),
          onclick: function () { handle.close(); opts.onConfirm(); }
        }, [opts.confirmLabel])
      ].filter(Boolean)
    });
    return handle;
  }
