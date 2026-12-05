// ボードの描画と、人の操作（プルダウン・ドラッグ&ドロップ・絞り込み・カードの追加）
import { COLUMNS, PEOPLE, TAGS, PRIORITIES, cards, byId, findCards, moveCards, updateCards, createCards } from './board.js';

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const opts = (list, v) => list.map((x) => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('');

const board = $('#board');
const flashIds = new Set();
// 次の render() で光らせるカード
export const flash = (list) => list.forEach((c) => flashIds.add(c.id));

function cardEl(c) {
  const el = document.createElement('article');
  el.className = `card ${c.priority.toLowerCase()}${flashIds.has(c.id) ? ' flash' : ''}`;
  el.draggable = true;
  el.dataset.id = c.id;
  el.innerHTML = `<div class="t">${esc(c.title)}</div>
    <div class="tags">${c.tags.map((t) => `<span class="tag ${esc(t)}">${esc(t)}</span>`).join('')}</div>
    <div class="meta">
      <select data-f="assignee" aria-label="担当">${opts(PEOPLE, c.assignee)}</select>
      <select data-f="priority" aria-label="優先度">${opts(PRIORITIES, c.priority)}</select>
      <span class="id">${c.id}</span>
    </div>`;
  return el;
}

export function render() {
  const visible = new Set(findCards({ query: $('#q').value.trim(), assignee: $('#fAssignee').value, tag: $('#fTag').value }));
  board.replaceChildren(...COLUMNS.map((col) => {
    const items = cards.filter((c) => c.column === col);
    const el = document.createElement('section');
    el.className = 'col';
    el.dataset.col = col;
    el.innerHTML = `<h2><span>${col}</span><span>${items.length}</span></h2><div class="list"></div>`;
    el.querySelector('.list').append(...items.filter((c) => visible.has(c)).map(cardEl));
    return el;
  }));
  flashIds.clear();
}

$('#fAssignee').insertAdjacentHTML('beforeend', opts(PEOPLE));
$('#fTag').insertAdjacentHTML('beforeend', opts(TAGS));

board.addEventListener('change', (e) => {
  const c = byId(e.target.closest('.card').dataset.id);
  updateCards([c], { [e.target.dataset.f]: e.target.value });
  render();
});
board.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', e.target.dataset.id));
board.addEventListener('dragover', (e) => { if (e.target.closest('.col')) e.preventDefault(); });
board.addEventListener('drop', (e) => {
  const col = e.target.closest('.col');
  if (!col) return;
  e.preventDefault();
  moveCards([byId(e.dataTransfer.getData('text/plain'))], col.dataset.col);
  render();
});
for (const s of ['#q', '#fAssignee', '#fTag']) $(s).addEventListener('input', render);
$('#add').addEventListener('submit', (e) => {
  e.preventDefault();
  createCards([{ title: $('#newTitle').value }]);
  $('#newTitle').value = '';
  render();
});
