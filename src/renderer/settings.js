const main = document.querySelector('main');
const node = (tag, parent, text = '') => {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
};
let items = [];
let group = null;
let updateButton = null;
function render() {
  if (!items.length) return;
  const focus = document.activeElement.id;
  const fragment = document.createDocumentFragment();
  function entry(item, i) {
    if (item.type === 'separator') return node('hr', fragment);
    const b = node('button', fragment, item.label);
    b.id = 'action-' + group + '-' + i;
    if (item.type === 'radio' || item.type === 'checkbox') b.setAttribute('aria-pressed', !!item.checked);
    if (item.children) b.className = 'more';
    b.onclick = () => {
      if (item.children) {
        group = i;
        render();
      } else if (group === null) window.settings.choose(i, null);
      else window.settings.choose(group, i);
    };
  }
  if (group === null) {
    if (updateButton) {
      const {label, action} = updateButton;
      const button = node('button', fragment, label);
      button.id = 'update';
      button.disabled = !action;
      button.onclick = () => window.settings.updateAction(action);
    }
    items.forEach(entry);
  } else {
    const back = node('button', fragment, '‹  ' + items[group].label);
    back.className = 'back';
    back.onclick = () => { group = null; render(); };
    node('hr', fragment);
    items[group].children.forEach(entry);
  }
  main.replaceChildren(fragment);
  window.settings.fit(main.lastElementChild.offsetTop + main.lastElementChild.offsetHeight + 5);
  if (focus) document.getElementById(focus)?.focus({preventScroll:true});
}
window.settings.update((data, button) => {
  items = data;
  const appeared = !updateButton && button;
  updateButton = button;
  render();
  if (appeared && group === null) main.scrollTop = 0;
});
window.addEventListener('blur', () => { group = null; main.scrollTop = 0; render(); });
window.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft' || e.key === 'Escape') { group = null; render(); }
});
