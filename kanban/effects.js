// AI 操作の見える化（ロック表示・選択・アニメーション）。カードのデータは変更しない
import { $ } from './ui.js';

const board = $('#board');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, reduceMotion ? 0 : ms));
const cardNode = (id) => board.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
const colNode = (col) => board.querySelector(`.col[data-col="${CSS.escape(col)}"]`);
const nodes = (list) => list.map((c) => cardNode(c.id)).filter(Boolean); // フィルタで非表示のカードは対象外

// ---------- ロック ----------
// AI はツールを連続で呼ぶので、呼び出しの合間にロックが外れてちらつかないよう、終了後 1.5 秒は待つ
let unlockTimer, step = 0;
export function lock() {
  clearTimeout(unlockTimer);
  $('header').inert = board.inert = true; // クリック・ドラッグ・キーボード操作を止める
  $('#lock').hidden = false;
  $('#lockStep').textContent = `ステップ ${++step}`;
}
export function unlock() {
  busy('次の操作を待っています…');
  unlockTimer = setTimeout(() => {
    $('header').inert = board.inert = false;
    $('#lock').hidden = true;
    step = 0;
  }, 1500);
}
// いま何をしているかと、対象カードを表示する
export function busy(text, list = []) {
  $('#lockOp').textContent = text;
  $('#lockTargets').replaceChildren(...list.map((c) => {
    const li = document.createElement('li');
    li.textContent = `${c.id} ${c.title}`;
    return li;
  }));
}

// ---------- カードの演出 ----------
export const scrollToCards = (list) => nodes(list).forEach((el) => el.scrollIntoView({ block: 'nearest' }));
// 選択枠を付ける
export function select(list) {
  nodes(list).forEach((el) => el.classList.add('selected'));
  scrollToCards(list);
}
export async function highlight(list) {
  select(list);
  await sleep(700);
}
export async function fadeOut(list) {
  const els = nodes(list);
  els.forEach((el) => el.classList.add('removing'));
  await sleep(700);
  if (!reduceMotion) {
    await Promise.all(els.map((el) => el.animate(
      [{ opacity: 1 }, { opacity: 0, transform: 'scale(.8)' }], { duration: 400, fill: 'forwards' }).finished));
  }
}

// 選択 → 移動先の列を強調 → カードが飛んでいく → 着地
// apply() はデータの移動と再描画を行う
export async function flyTo(found, column, apply) {
  select(found);
  colNode(column)?.classList.add('target');
  await sleep(900);
  const from = new Map(found.map((c) => [c.id, cardNode(c.id)?.getBoundingClientRect()]));
  apply();
  colNode(column)?.classList.add('target');
  if (reduceMotion) return;
  // .list は overflow:auto で列をまたぐ transform が切れるので、body 直下の複製（ghost）を飛ばす
  await Promise.all(found.map(async (c, i) => {
    const el = cardNode(c.id), a = from.get(c.id);
    if (!el || !a) return;
    el.scrollIntoView({ block: 'nearest' });
    const b = el.getBoundingClientRect();
    const ghost = el.cloneNode(true);
    ghost.classList.add('ghost', 'selected');
    Object.assign(ghost.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px` });
    document.body.append(ghost);
    el.style.visibility = 'hidden';
    const dx = b.left - a.left, dy = b.top - a.top;
    await ghost.animate([
      { transform: 'none' },
      { transform: `translate(${dx / 2}px, ${dy / 2 - 60}px) rotate(4deg) scale(1.08)`, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px)` },
    ], { duration: 900, delay: i * 150, easing: 'ease-in-out', fill: 'forwards' }).finished;
    ghost.remove();
    el.style.visibility = '';
    el.classList.add('landed');
  }));
  await sleep(800);
  colNode(column)?.classList.remove('target');
}
