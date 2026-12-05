# WebMCP 検証ログ（Chrome 158 / 2026-12-05）

Chrome 158 で WebMCP を動かし、最終的に Claude Code から公式の chrome-devtools-mcp 経由でページのツールを呼び出すまでの全記録。

## 環境

| 項目 | 内容 |
|---|---|
| OS | macOS |
| Chrome | 158.0.8127.108（Stable） |
| Node.js | v25.2.1（npx 11.6.2） |
| Python | python3（`http.server` で静的配信） |
| エージェント | Claude Code（デスクトップアプリ）＋ Claude in Chrome 拡張 ＋ chrome-devtools-mcp |
| 作業フォルダ | `webmcp-test/` |

## 最終的なファイル構成

```
webmcp-test/
├── index.html            # WebMCP デモページ（add ツール）
├── .mcp.json             # chrome-devtools-mcp の設定
├── .claude/launch.json   # デモサーバー（python3 -m http.server 8765）の起動設定
└── work-log.md           # このログ
```

---

## 1. 事前調査：Chrome 158 での WebMCP の試し方

### 公式ドキュメントで確認したこと

参照ページ：
- https://developer.chrome.com/docs/ai/webmcp
- https://developer.chrome.com/docs/ai/webmcp/imperative-api
- https://developer.chrome.com/docs/ai/webmcp/declarative-api
- https://developer.chrome.com/docs/devtools/application/webmcp

わかったこと：
- **ローカルで有効にする**：`chrome://flags/#enable-webmcp-testing` を Enabled にして Chrome を再起動する。
- **API の入口**：`document.modelContext`。WebMCP を有効にした Chrome 158 では、`navigator.modelContext` は `undefined` だった（2026-12-05 に確認）。非推奨や削除がどのバージョンで行われたかは、公式ドキュメントに記載がなく不明。
- **ツールの登録**：`document.modelContext.registerTool({ name, description, inputSchema, execute })`
- **ツールの削除**：`registerTool` に `{ signal }` を渡しておき、`AbortController.abort()` を呼ぶ。
- **一覧と実行**：`getTools()` と `executeTool(tool, input)`。`input` は普通のオブジェクトで渡す。文字列化した JSON で渡す方法は Chrome 155 から非推奨。
- **バージョンごとの差**：`outputSchema` は Chrome 159 から、`waitForToolsUntil()` は Chrome 160 から。Chrome 158 ではどちらも使えない。
- **宣言的 API**：`<form toolname="..." tooldescription="...">` と書けば、JavaScript なしでフォームがツールになる。
- **Permissions Policy**：`tools`。デフォルトは `self` で、別オリジンの iframe で使うには `allow="tools"` が必要。
- **確認方法**：DevTools の Application → WebMCP パネル。登録済みツールの一覧、手動実行、呼び出し履歴が見られる。

### 古い記事との差分（注意点）

2026年3月の記事（Chrome 146 の Early Preview 時点）とは API とフラグ名が違う。

| | Chrome 146 当時 | Chrome 158 |
|---|---|---|
| 入口 | `navigator.modelContext` | `document.modelContext` |
| フラグ | `#webmcp-for-testing` | `#enable-webmcp-testing` |
| 登録 | `provideContext({ tools })` | `registerTool()` |
| 削除 | `unregisterTool(name)` | `AbortSignal` |

---

## 2. サーバー側から有効にする方法の調査（オリジントライアル）

- 利用者がフラグを触らずに有効にするには、**オリジントライアルのトークン**が必要。
  - 登録ページ：https://developer.chrome.com/origintrials/#/register_trial/4163014905550602241 （Chrome 149 から）
  - 配信方法は次のどちらか。
    - レスポンスヘッダー：`Origin-Trial: <token>`
    - `<meta http-equiv="origin-trial" content="<token>">`
- トークンは登録したオリジン専用（スキーム・ホスト・ポートの完全一致）なので、**自分が管理するオリジンでしか使えない**。
  - 独自ドメインがなくても、GitHub Pages などのサブドメインで足りる。GitHub Pages はヘッダーを設定できないので `<meta>` を使う。
- トライアルの終了バージョンは公式ドキュメントに記載がなかった。

---

## 3. デモページの作成

`index.html`（最初の版。戻り値を返すだけ）：

```html
<!doctype html>
<meta charset="utf-8">
<title>WebMCP test</title>
<p id="status">loading…</p>
<script type="module">
const status = document.getElementById('status');
if (!document.modelContext) {
  status.textContent = 'WebMCP が無効です（フラグを確認）';
} else {
  await document.modelContext.registerTool({
    name: 'add',
    description: '2つの数を足す',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'number' } },
      required: ['a', 'b'],
    },
    execute: async ({ a, b }) => `${a + b}`,
  });
  status.textContent = 'add ツールを登録しました';
}
</script>
```

### 配信

- 最初は Bash から `python3 -m http.server 8765` を起動しようとしたが、Claude Code の自動許可判定に拒否された。
- 代わりに `.claude/launch.json` を作り、デスクトップアプリのプレビュー機能でサーバーを起動した。

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "webmcp-demo",
      "runtimeExecutable": "python3",
      "runtimeArgs": ["-m", "http.server", "8765"],
      "port": 8765
    }
  ]
}
```

- アプリ内ブラウザ（Chrome 本体ではない）で開くと「WebMCP が無効です」と表示された。フラグを有効にしていないブラウザなので、これは想定どおり。

---

## 4. 普段の Chrome（フラグ有効化済み）で試す：Claude in Chrome 経由

### 4-1. つまずき：別の Mac のブラウザを操作していた

- Claude in Chrome には 2 台のブラウザが接続されていた。
- 1 台目を選んで `http://localhost:8765` を開くとエラーページになった。サーバーのログにもリクエストが届いていなかった。
- 原因：選んだブラウザが**別の Mac**で動いていた。別の Mac から見た `localhost` はその Mac 自身を指す。

### 4-2. つまずき：フラグが効いていない

- この Mac のブラウザに切り替えるとページは開けたが、`document.modelContext` も `navigator.modelContext` も存在しなかった。
- `isSecureContext` は `true` だったので、ページ側の問題ではない。
- フラグを有効にした後に Chrome を再起動して解消した。

### 4-3. つまずき：再起動後に操作対象のブラウザが戻った

- Chrome を再起動したら、Claude in Chrome の操作対象が別の Mac のブラウザに戻っていた。
- 接続中のブラウザ一覧で確認し、この Mac のブラウザを選び直した。

### 4-4. 成功

ページ上で次を実行した。

```js
const tools = await document.modelContext.getTools();
const add = tools.find(t => t.name === 'add');
await document.modelContext.executeTool(add, { a: 1, b: 2 });
```

結果：

```json
{ "hasMC": true, "status": "add ツールを登録しました", "tools": ["add"], "result": "3", "ua": "Chrome/158.0.0.0" }
```

---

## 5. 「誰がツールを呼ぶのか」の整理

- ページはツールを**登録するだけ**。呼ぶのはブラウザ側のエージェント（または人）。
- Chrome で手動で呼ぶ方法：
  1. DevTools の Application → WebMCP → ▶ → 入力 `{"a":1,"b":2}` → Run tool
  2. Console で `getTools()` と `executeTool()` を実行する
  3. 拡張機能の Model Context Tool Inspector を使う
- AI に呼ばせる方法：
  - **Gemini in Chrome（組み込み）**：Google I/O 2026 で「近いうちに WebMCP に対応する」と発表された。Chrome 158 で使えるようになったことを示す情報は見つからなかった（今回は試していない）。
  - **Model Context Tool Inspector**：「Interact with the page」に自然文で頼むと、Gemini API がツールを選んで呼ぶ。Gemini API キーが必要（参考：https://dev.classmethod.jp/articles/exploring-webmcp-and-testing-it/ 。Chrome 146 時点の記事）。
  - **webmcp-extension**（GoogleChromeLabs）：サンプルのエージェント拡張。ローカルの Node サーバーと API キーが必要。
  - **chrome-devtools-mcp**：Claude Code などの MCP クライアントから呼べる。**今回はこれを採用した。**
- 検討して見送った案：CDP（`--remote-debugging-port`）に直接つなぎ、`Runtime.evaluate` で `executeTool` を呼ぶ自作スクリプト。chrome-devtools-mcp が内部で同じことをしているので、公式ツールを使うことにした。

---

## 6. chrome-devtools-mcp で Claude Code から呼ぶ

### 設定（`.mcp.json`）

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx",
      "args": [
        "chrome-devtools-mcp@latest",
        "--categoryExperimentalWebmcp",
        "--isolated",
        "--chrome-arg=--enable-features=WebMCP"
      ]
    }
  }
}
```

- `--categoryExperimentalWebmcp`：`list_webmcp_tools` と `execute_webmcp_tool` を有効にする。
- `--isolated`：一時プロファイルで Chrome を起動する。普段のプロファイルには触れず、終了すると消える。
- `--chrome-arg=--enable-features=WebMCP`：その Chrome で WebMCP を有効にする。`chrome://flags` を使う必要はない。
- 別の方法：`--autoConnect` で普段の Chrome（`chrome://inspect/#remote-debugging` で許可が必要）につなぐこともできる。今回は採用していない。

### 手順と結果

1. Claude Code のセッションを開き直し、プロジェクトの MCP サーバー `chrome-devtools` を承認した。
2. 開き直したタイミングでデモサーバーが止まっていたので、プレビューから起動し直した。
3. `navigate_page` で `http://localhost:8765/` を開くと、レスポンスに WebMCP ツールが自動で一覧表示された。

```
## WebMCP tools
name="add", description="2つの数を足す", inputSchema={"type":"object","properties":{"a":{"type":"number"},"b":{"type":"number"}},"required":["a","b"]}, annotations=undefined
```

4. `execute_webmcp_tool`（`toolName: "add"`、`input: "{\"a\":1,\"b\":2}"`）を呼んだ結果：

```json
{ "status": "Completed", "output": 3 }
```

- わかったこと：`--enable-features=WebMCP` は Chrome 158 でも効く。
- コンソールに 404 が出たのは `favicon.ico` がないためで、動作には影響しない。

---

## 7. 結果を画面にも表示する（最終版）

ツールの戻り値は呼び出した側（AI）にしか返らず、画面は変わらない。そこで `execute` の中で DOM も更新するようにした。

最終版の `index.html`：

```html
<!doctype html>
<meta charset="utf-8">
<title>WebMCP test</title>
<p id="status">loading…</p>
<script type="module">
const status = document.getElementById('status');
if (!document.modelContext) {
  status.textContent = 'WebMCP が無効です（フラグを確認）';
} else {
  await document.modelContext.registerTool({
    name: 'add',
    description: '2つの数を足す',
    inputSchema: {
      type: 'object',
      properties: { a: { type: 'number' }, b: { type: 'number' } },
      required: ['a', 'b'],
    },
    execute: async ({ a, b }) => {
      const r = a + b;
      status.textContent = `${a} + ${b} = ${r}`;
      return `${r}`;
    },
  });
  status.textContent = 'add ツールを登録しました';
}
</script>
```

確認：ページを再読み込みして `execute_webmcp_tool` で `add(1, 2)` を呼んだ。

- 戻り値：`{ "status": "Completed", "output": 3 }`
- 画面（`#status`）：`1 + 2 = 3`

---

## 8. まとめ（記事の骨子候補）

1. Chrome 158 では `chrome://flags/#enable-webmcp-testing` か、起動引数 `--enable-features=WebMCP` で WebMCP が有効になる。
2. API は `document.modelContext.registerTool()` を使う。古い記事にある `navigator.modelContext` や `provideContext` は使わない。
3. ページはツールを登録するだけで、呼ぶのはエージェント。戻り値は呼び出し元に返る。画面に出したければ `execute` の中で DOM を更新する。
4. 公式の chrome-devtools-mcp に `--categoryExperimentalWebmcp --isolated --chrome-arg=--enable-features=WebMCP` を付ければ、Claude Code から `list_webmcp_tools` と `execute_webmcp_tool` で呼べる。
5. ハマりどころ：
   - フラグを変えたら Chrome の再起動が必要。
   - ブラウザ拡張で複数のブラウザが接続されていると、別の Mac を操作してしまうことがある。
   - MCP の設定はセッションを開き直すまで読み込まれない。
   - `file://` ではなく `http://localhost` で配信する。
6. 公開サイトで使うには、オリジントライアルのトークンを、自分が管理するオリジンで配信する。

## 9. 本格サンプル：WebMCP カンバン（`kanban.html`）

狙い：マウスでは何十回もクリックやドラッグが必要な、リッチな UI の操作を、AI への一言で済ませる。

- **画面**：5 列（Backlog / Todo / In Progress / Review / Done）のカンバン。カードは 32 枚。
  - 手作業の操作：ドラッグ&ドロップ、カードごとの担当・優先度のプルダウン、検索とフィルタ
  - 右側に「AI の操作ログ」を表示する。AI が変えたカードは黄色く光る。
- **ツール（5 つ）**
  | ツール | 内容 | annotations |
  |---|---|---|
  | `list_cards` | 列・担当・タグ・優先度・タイトルで検索 | `readOnlyHint`, `untrustedContentHint` |
  | `move_cards` | 複数のカードをまとめて移動 | |
  | `update_cards` | 担当・優先度・タグをまとめて変更 | |
  | `create_cards` | 最大 50 件をまとめて作成 | |
  | `delete_cards` | 削除 | `consequentialHint` |
- **設計のポイント**
  - ツールはまとめて操作できるようにする（`ids` は配列）。AI は 1 回の呼び出しで済み、画面の更新も 1 回で済む。
  - 戻り値は JSON 文字列にする。存在しない ID は `notFound` で返す。
  - 共通のラッパーで「実行 → `render()` → ログ」をまとめ、AI の操作をすべて画面に反映する。
  - タイトルは `esc()` でエスケープしてから描画する。AI が作ったタイトルも利用者の入力と同じに扱う。
- **検証**：依頼文「P1 のバグを進行中にして、未割当は佐藤さんに。回帰テストと監視のカードも作って」を、chrome-devtools-mcp から実行した。
  1. `list_cards {tag:"bug", priority:"P1"}` → 5 件見つかった。Review と Done にあるものは移動しないと判断した。
  2. `move_cards {ids:["T-1","T-2","T-12"], column:"In Progress"}`
  3. `update_cards {ids:["T-1"], assignee:"佐藤"}`
  4. `create_cards`（2 件）→ T-33 と T-34 ができた。
  - 手作業なら、ドラッグ 3 回、プルダウン 1 回、カード作成 2 回（それぞれ入力 5 項目）が必要。AI ならツール呼び出し 4 回で済んだ。
  - スクリーンショット：`screenshots/kanban-before.png`、`screenshots/kanban-after.png`
- **発見：inputSchema の enum はブラウザが検証しない**
  - `move_cards {column:"Nowhere"}` は、そのまま `execute` まで届いた。
  - ページ側の `check()` がエラーを投げ、`{"status":"Error"}` が返った。
  - したがって、AI からの入力は**ページ側でも検証が必要**。
- chrome-devtools-mcp は annotations を `readOnly` / `untrustedContent` / `consequential` という名前で表示する。
- レイアウト調整：幅 1200px で 5 列すべてが収まるよう、列の最小幅を 160px にした。

### 9-2. AI の操作を見える化（アニメーション）

AI がツールを実行したとき、何をしているかが画面でわかるようにした。

| ツール | 演出 |
|---|---|
| `list_cards` | 見つかったカードに青い選択枠を付ける（AI は待たせない） |
| `move_cards` | ①対象カードを選択 → ②移動先の列を青く強調して「▼ ここへ移動」を表示（0.9 秒） → ③カードが弧を描いて移動先へ飛ぶ（0.9 秒、カードごとに 0.15 秒ずらす） → ④着地したカードが緑に光る |
| `update_cards` | 対象を選択（0.7 秒）→ 変更して黄色く光る |
| `create_cards` | 新しいカードが黄色く光り、見える位置までスクロール |
| `delete_cards` | 赤枠（0.7 秒）→ フェードアウト |
| 共通 | 画面下にトースト（例：「AI: 3 枚を『In Progress』へ移動中…」） |

- **実装のポイント**
  - `execute` を `async` にして、演出が終わってから AI に結果を返す。
    - AI の連続した呼び出しが画面上で順番に再生される。
  - 各列の `.list` は `overflow: auto` なので、列をまたぐ `transform` は列の境界で切れてしまう。
    - 対策：移動先のカードを `cloneNode` で複製して `body` 直下に `position: fixed` で置き、Web Animations API の `animate()` で飛ばす（FLIP の応用）。
  - 選択枠の `outline` が外側にはみ出すと、同じく `.list` の境界で切れる。`outline-offset: -3px` で内側に描くようにした。
  - `prefers-reduced-motion: reduce` のときは、演出を省いて即時に反映する。
- **確認**：chrome-devtools-mcp で `list_cards` → `move_cards` → `update_cards` → `create_cards` を実行した。
  - 動画：`screenshots/kanban-move.mp4`（`screencast_start` / `screencast_stop` で録画）
  - 静止画：`kanban-1-select.png`（選択）、`kanban-2-flying.png`（移動中）、`kanban-3-landed.png`（着地後）
  - 移動中の静止画は、`executeTool` を待たずに呼び、1.5 秒後に `document.getAnimations()` で一時停止して撮影した。

### 9-3. AI 操作中は画面をロックし、処理内容を表示する

- **目的**：AI が操作している途中で人が触って状態が食い違うのを防ぐ。いま自動処理中であることと、その内容をはっきり示す。
- **表示**
  - 画面の縁を青枠で囲み、全体をうっすら暗くする。
  - 画面下にパネルを出す。
    - 見出し：「● AI が自動操作中 — 画面をロックしています」と「ステップ n」
    - 内容：例「3 枚を『In Progress』へ移動中…」「1 枚を更新中…（担当 → 佐藤）」「カードを検索（tag=bug, priority=P1）→ 5 件」
    - 対象カード：ID とタイトルの一覧
  - トーストは廃止し、このパネルに統合した。
- **操作の遮断**：`header` と `#board` に **`inert` 属性**を付ける。
  - クリック、ドラッグ、キーボード操作、フォーカスをネイティブにまとめて止められる。
  - 右の操作ログ（`aside`）は対象外なので、ロック中もスクロールして読める。
  - オーバーレイ自体は `pointer-events: none` の見た目専用。
- **ちらつき対策**：AI はツールを続けて呼ぶので、呼び出しの合間ごとにロックが外れると点滅してしまう。
  - そこで、ツールの終了後 1.5 秒は「次の操作を待っています…」と表示してロックを維持する。
  - 1.5 秒以内に次のツールが呼ばれたら、そのままロックを続けて「ステップ」を加算する。
- **確認**：移動中は `#lock` が表示され、`board.inert` と `header.inert` が `true`、ステップは 2 だった。ツールが終わった直後は「次の操作を待っています…」と表示され、約 1.7 秒後にロックが解除されて `inert` が `false` に戻った。
  - 静止画：`kanban-2-flying.png`（ロックパネルが写っている）。動画 `kanban-move.mp4` も撮り直した。
- **見た目の調整**
  - 画面を覆う網かけを濃くした（`#091e4214` → `#091e4259`、不透明度は約 8% → 35%）。
    - 飛んでいくカード（z-index 1000）は網かけ（900）より手前にあるので、暗い背景の中で動くカードが目立つ。
  - パネルの文字を大きくした：見出し 20px、処理内容 18px、対象カード 15px、パネル幅 720px。
- **録画の注意**：`screencast_start` の mp4 は AV1 形式。Chrome では再生できるが、プレイヤーによっては止まって見える。Qiita に載せるなら H.264 か GIF への変換が必要（ffmpeg が必要）。
  - ffmpeg 9.1 を Homebrew でインストールし、次のように変換した。
    ```bash
    ffmpeg -i kanban-move.mp4 -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart -r 30 kanban-move-h264.mp4
    ffmpeg -i kanban-move.mp4 -vf "fps=12,scale=800:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" kanban-move.gif
    ```
  - 結果：`kanban-move-h264.mp4`（1200×1132、9 秒、1.4MB）、`kanban-move.gif`（幅 800px、12fps、3.7MB）
  - 録画のとり方：`evaluate_script` の中で `executeTool` を順番に呼び、呼び出しの間に 0.6 秒の待ちを入れて AI が考えている間を再現した。ツールの合間もロックが外れず、ステップ 1 から 4 まで続いて表示されることを確認した。

## 未検証

- Gemini in Chrome（組み込みエージェント）から呼べるかどうか
- Model Context Tool Inspector の AI 実行機能（Gemini API キーが必要）
- 宣言的 API（`<form toolname>`）
- オリジントライアルのトークンを `localhost` で登録できるか
