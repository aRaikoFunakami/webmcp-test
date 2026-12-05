// 実行: node --test kanban/board.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import * as b from './board.js';

test('検索・移動・更新・削除', () => {
  const { found, notFound } = b.pick(['T-1', 'T-999']);
  assert.deepEqual(notFound, ['T-999']);
  b.moveCards(found, 'Done');
  b.updateCards(found, { assignee: '佐藤', addTags: ['docs', 'bug'], removeTags: ['frontend'] });
  assert.deepEqual(found[0].tags, ['bug', 'docs']);
  assert.ok(b.findCards({ column: 'Done', assignee: '佐藤', query: 'ログイン' }).includes(found[0]));
  b.deleteCards(found);
  assert.equal(b.byId('T-1'), undefined);
});

test('不正な入力は拒否し、何も追加しない', () => {
  const n = b.cards.length;
  assert.throws(() => b.createCards([{ title: 'ok' }, { title: ' ' }]), /title/);
  assert.throws(() => b.createCards([{ title: 'x', tags: ['nope'] }]), /tag/);
  assert.throws(() => b.checkFields({ column: 'Nowhere' }), /column/);
  assert.throws(() => b.pick([]), /ids/);
  assert.equal(b.cards.length, n);
});
