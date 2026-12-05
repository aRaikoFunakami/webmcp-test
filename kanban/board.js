// カンバンのロジック。DOM には触らない（node --test で確認できる）

export const COLUMNS = ['Backlog', 'Todo', 'In Progress', 'Review', 'Done'];
export const PEOPLE = ['未割当', '佐藤', '鈴木', '高橋', '田中'];
export const TAGS = ['bug', 'feature', 'frontend', 'backend', 'infra', 'docs'];
export const PRIORITIES = ['P1', 'P2', 'P3'];

const SEED = [
  ['ログイン画面のレイアウト崩れ', 'bug frontend', 'P1'],
  ['パスワードリセットメールが届かない', 'bug backend', 'P1'],
  ['ダークモード対応', 'feature frontend', 'P3'],
  ['CSV エクスポート', 'feature backend', 'P2'],
  ['API のレート制限', 'feature backend infra', 'P2'],
  ['検索結果のページングがずれる', 'bug frontend', 'P2'],
  ['README の更新', 'docs', 'P3'],
  ['Node.js を 24 に更新', 'infra', 'P2'],
  ['通知設定画面', 'feature frontend', 'P2'],
  ['画像アップロードのサイズ制限', 'bug backend', 'P2'],
  ['E2E テストの追加', 'infra', 'P3'],
  ['決済エラー時のリトライ', 'bug backend', 'P1'],
  ['管理画面のロール権限', 'feature backend', 'P1'],
  ['モバイルでメニューが開かない', 'bug frontend', 'P1'],
  ['OpenAPI ドキュメント生成', 'docs backend', 'P3'],
  ['ステージング環境のコスト削減', 'infra', 'P3'],
  ['タイムゾーン表示の不具合', 'bug frontend', 'P2'],
  ['2 段階認証', 'feature backend', 'P1'],
  ['オンボーディングチュートリアル', 'feature frontend', 'P3'],
  ['監視アラートの閾値見直し', 'infra', 'P2'],
  ['請求書 PDF の文字化け', 'bug backend', 'P2'],
  ['アクセシビリティ監査対応', 'frontend', 'P2'],
  ['DB にインデックス追加', 'backend infra', 'P2'],
  ['利用規約ページの更新', 'docs', 'P3'],
  ['カードの並べ替え', 'feature frontend', 'P3'],
  ['Webhook の再送機能', 'feature backend', 'P2'],
  ['エラーページのデザイン刷新', 'frontend', 'P3'],
  ['ログの保存期間設定', 'infra backend', 'P3'],
  ['お気に入り機能', 'feature frontend backend', 'P2'],
  ['セッション切れで入力が消える', 'bug frontend', 'P1'],
  ['バックアップの復元手順書', 'docs infra', 'P2'],
  ['WebMCP ツールの追加', 'feature frontend', 'P1'],
];

// ponytail: in-memory only, reload resets the board; add localStorage if state must survive reloads
let seq = 0;
export let cards = SEED.map(([title, tags, priority], i) => ({
  id: `T-${++seq}`, title, tags: tags.split(' '), priority,
  column: COLUMNS[i % COLUMNS.length], assignee: PEOPLE[i % PEOPLE.length],
}));

export const byId = (id) => cards.find((c) => c.id === id);

// ---------- 入力の検証 ----------
// AI から来た入力は信用しない: スキーマに書いた値の範囲を実行時にも確認する
const check = (v, list, name) => {
  if (v !== undefined && !list.includes(v)) throw new Error(`${name} は ${list.join(' / ')} のいずれかを指定してください`);
};

export function checkFields({ column, assignee, priority, tags = [] }) {
  check(column, COLUMNS, 'column');
  check(assignee, PEOPLE, 'assignee');
  check(priority, PRIORITIES, 'priority');
  tags.forEach((t) => check(t, TAGS, 'tag'));
}

export function pick(ids) {
  if (!Array.isArray(ids) || ids.length === 0) throw new Error('ids を 1 件以上指定してください');
  return { found: ids.map(byId).filter(Boolean), notFound: ids.filter((id) => !byId(id)) };
}

// ---------- 操作 ----------
// 空の条件は無視する
export const findCards = ({ column, assignee, tag, priority, query } = {}) =>
  cards.filter((c) => (!column || c.column === column) && (!assignee || c.assignee === assignee)
    && (!tag || c.tags.includes(tag)) && (!priority || c.priority === priority) && (!query || c.title.includes(query)));

export function moveCards(list, column) {
  for (const c of list) c.column = column;
}

export function updateCards(list, { assignee, priority, addTags = [], removeTags = [] }) {
  for (const c of list) {
    if (assignee) c.assignee = assignee;
    if (priority) c.priority = priority;
    c.tags = [...new Set([...c.tags, ...addTags])].filter((t) => !removeTags.includes(t));
  }
}

export function createCards(input) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 50) throw new Error('cards は 1〜50 件で指定してください');
  const made = input.map(({ title, column = 'Backlog', assignee = '未割当', priority = 'P3', tags = [] }) => {
    if (typeof title !== 'string' || !title.trim() || title.length > 100) throw new Error('title は 1〜100 文字で指定してください');
    checkFields({ column, assignee, priority, tags });
    return { id: `T-${++seq}`, title: title.trim(), column, assignee, priority, tags: [...new Set(tags)] };
  });
  cards.push(...made); // 1 件でも不正なら上で例外になり、何も追加されない
  return made;
}

export function deleteCards(list) {
  cards = cards.filter((c) => !list.includes(c));
}
