// WebMCP のツール定義と登録。データ操作は board.js、演出は effects.js
import { COLUMNS, PEOPLE, TAGS, PRIORITIES, checkFields, pick, findCards, moveCards, updateCards, createCards, deleteCards } from './board.js';
import { $, esc, render, flash } from './ui.js';
import { lock, unlock, busy, select, highlight, scrollToCards, fadeOut, flyTo } from './effects.js';

const view = ({ id, title, column, assignee, priority, tags }) => ({ id, title, column, assignee, priority, tags });
const ids = { type: 'array', items: { type: 'string' }, minItems: 1, description: 'カード ID（例: T-3）の配列' };

const tools = [
  {
    name: 'list_cards',
    description: 'カンバンのカードを検索する。条件を省略すると全件。カードの移動や更新の前に ID を調べるのに使う。',
    inputSchema: {
      type: 'object',
      properties: {
        column: { type: 'string', enum: COLUMNS },
        assignee: { type: 'string', enum: PEOPLE },
        tag: { type: 'string', enum: TAGS },
        priority: { type: 'string', enum: PRIORITIES },
        query: { type: 'string', description: 'タイトルの部分一致' },
      },
    },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: ({ column, assignee, tag, priority, query } = {}) => {
      checkFields({ column, assignee, priority, tags: tag === undefined ? [] : [tag] });
      const cond = Object.entries({ column, assignee, tag, priority, query }).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`);
      const hit = findCards({ column, assignee, tag, priority, query });
      render();
      busy(`カードを検索（${cond.join(', ') || '全件'}）→ ${hit.length} 件`, hit);
      select(hit); // 見つかったカードを選択状態で見せる（AI は待たせない）
      return { count: hit.length, cards: hit.map(view) };
    },
  },
  {
    name: 'move_cards',
    description: '複数のカードをまとめて別の列に移動する。',
    inputSchema: {
      type: 'object',
      properties: { ids, column: { type: 'string', enum: COLUMNS } },
      required: ['ids', 'column'],
    },
    execute: async ({ ids, column }) => {
      checkFields({ column });
      const { found, notFound } = pick(ids);
      render();
      busy(`${found.length} 枚を「${column}」へ移動中…`, found);
      await flyTo(found, column, () => { moveCards(found, column); render(); });
      return { moved: found.map((c) => c.id), notFound };
    },
  },
  {
    name: 'update_cards',
    description: '複数のカードの担当・優先度・タグをまとめて変更する。指定した項目だけ変わる。',
    inputSchema: {
      type: 'object',
      properties: {
        ids,
        assignee: { type: 'string', enum: PEOPLE },
        priority: { type: 'string', enum: PRIORITIES },
        addTags: { type: 'array', items: { type: 'string', enum: TAGS } },
        removeTags: { type: 'array', items: { type: 'string', enum: TAGS } },
      },
      required: ['ids'],
    },
    execute: async ({ ids, assignee, priority, addTags = [], removeTags = [] }) => {
      checkFields({ assignee, priority, tags: [...addTags, ...removeTags] });
      const { found, notFound } = pick(ids);
      render();
      const changes = [assignee && `担当 → ${assignee}`, priority && `優先度 → ${priority}`,
        addTags.length && `タグ追加 ${addTags.join(', ')}`, removeTags.length && `タグ削除 ${removeTags.join(', ')}`].filter(Boolean);
      busy(`${found.length} 枚を更新中…（${changes.join('、') || '変更なし'}）`, found);
      await highlight(found);
      updateCards(found, { assignee, priority, addTags, removeTags });
      flash(found);
      render();
      return { updated: found.map(view), notFound };
    },
  },
  {
    name: 'create_cards',
    description: 'カードをまとめて作成する。column 省略時は Backlog、priority は P3、assignee は 未割当。',
    inputSchema: {
      type: 'object',
      properties: {
        cards: {
          type: 'array', minItems: 1, maxItems: 50,
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', maxLength: 100 },
              column: { type: 'string', enum: COLUMNS },
              assignee: { type: 'string', enum: PEOPLE },
              priority: { type: 'string', enum: PRIORITIES },
              tags: { type: 'array', items: { type: 'string', enum: TAGS } },
            },
            required: ['title'],
          },
        },
      },
      required: ['cards'],
    },
    execute: ({ cards }) => {
      const made = createCards(cards);
      busy(`${made.length} 枚を作成`, made);
      flash(made);
      render();
      scrollToCards(made);
      return { created: made.map(view) };
    },
  },
  {
    name: 'delete_cards',
    description: 'カードを削除する。元に戻せないので、利用者が削除を明示的に頼んだときだけ使う。',
    inputSchema: { type: 'object', properties: { ids }, required: ['ids'] },
    annotations: { consequentialHint: true },
    execute: async ({ ids }) => {
      const { found, notFound } = pick(ids);
      render();
      busy(`${found.length} 枚を削除中…`, found);
      await fadeOut(found);
      deleteCards(found);
      render();
      return { deleted: found.map((c) => c.id), notFound };
    },
  },
];

const log = (name, input, text, isErr) => {
  const li = document.createElement('li');
  li.innerHTML = `<b>${name}</b> ${new Date().toLocaleTimeString()}<br><code>${esc(JSON.stringify(input))}</code><br>
    <span class="${isErr ? 'err' : ''}">→ ${esc(text.length > 160 ? text.slice(0, 160) + '…' : text)}</span>`;
  $('#log').prepend(li);
};

render();

if (!document.modelContext) {
  $('#status').textContent = 'WebMCP が無効です（フラグを確認）';
} else {
  // 全ツール共通: ロック → 実行 → ログ → ロック解除
  for (const t of tools) {
    await document.modelContext.registerTool({
      ...t,
      execute: async (input) => {
        lock();
        busy(`${t.name} を実行中…`);
        try {
          const out = JSON.stringify(await t.execute(input));
          log(t.name, input, out);
          return out;
        } catch (e) {
          log(t.name, input, e.message, true);
          throw e;
        } finally {
          unlock();
        }
      },
    });
  }
  $('#status').textContent = `WebMCP: ${tools.length} ツールを登録済み`;
}
