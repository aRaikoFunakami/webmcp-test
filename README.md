# WebMCP サンプル（Chrome 158）

Chrome の **WebMCP**（`document.modelContext`）で、Web ページの機能を AI エージェントのツールとして公開するサンプルです。Claude Code から公式の [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp) 経由でツールを呼び出します。

![AI がカンバンを操作している様子](screenshots/kanban-move.gif)

## ファイル

| ファイル | 内容 |
|---|---|
| `index.html` | 入門用。2 つの数を足す `add` ツールを 1 つだけ登録します |
| `kanban.html` | 本格サンプル。5 列のカンバンに、まとめて操作できるツールを 5 つ登録します。AI の操作中は画面をロックし、選択・移動先・移動のアニメーションで何をしているかを見せます |
| `kanban/board.js` | カードのデータと操作、入力の検証。DOM に依存しません |
| `kanban/board.test.js` | `board.js` のテスト（`node --test kanban/board.test.js`） |
| `kanban/ui.js` | ボードの描画と、人の操作 |
| `kanban/effects.js` | AI 操作中のロック表示とアニメーション |
| `kanban/webmcp.js` | WebMCP のツール定義と登録（入口） |
| `kanban/style.css` | 見た目 |
| `.mcp.json` | Claude Code 用の chrome-devtools-mcp の設定（WebMCP 有効・一時プロファイル） |
| `.claude/launch.json` | デモ用サーバー（`python3 -m http.server 8765`）の起動設定 |
| `work-log.md` | 検証の作業ログ |
| `screenshots/` | スクリーンショットと動画 |
| `diagrams/` | 記事の図。`mcp-vs-webmcp-flow.gif` は同じフォルダの HTML を録画したもの |

## 動かし方

必要なもの：Python 3（配信用）。Claude Code から呼ぶ場合は、Claude Code と Node.js（chrome-devtools-mcp を `npx` で起動するため）も必要です。

1. リポジトリをクローンして、ページを配信します。ES モジュールを使っているので、`file://` で直接開くと読み込めません。

   ```bash
   git clone https://github.com/aRaikoFunakami/webmcp-test.git
   cd webmcp-test
   python3 -m http.server 8765
   ```

2. 次のどちらかの方法で、WebMCP が有効な Chrome から開きます。
   - **手動で試す**：Chrome（158 以降）で `chrome://flags/#enable-webmcp-testing` を Enabled にして再起動し、`http://localhost:8765/kanban.html` を開きます。DevTools の Application → WebMCP パネルからツールを実行できます。
   - **Claude Code から呼ぶ**：別のターミナルで同じフォルダに移動して Claude Code を起動し、`.mcp.json` の `chrome-devtools` サーバーを承認します。そのあと、たとえば「localhost:8765/kanban.html を開いて、P1 のバグを In Progress に移して」と頼みます。chrome-devtools-mcp が WebMCP を有効にした Chrome を一時プロファイルで起動するので、`chrome://flags` の変更は不要です。

## kanban.html のツール

| ツール | 内容 | annotations |
|---|---|---|
| `list_cards` | 列・担当・タグ・優先度・タイトルで検索 | `readOnlyHint`, `untrustedContentHint` |
| `move_cards` | 複数のカードをまとめて移動 | |
| `update_cards` | 担当・優先度・タグをまとめて変更 | |
| `create_cards` | 最大 50 件をまとめて作成 | |
| `delete_cards` | 削除 | `consequentialHint` |

ボードの状態はメモリ上にだけ持っているので、ページを再読み込みすると初期状態に戻ります。
