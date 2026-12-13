# クラスチャット

ブラウザで使える、リンク限定のクラス用チャットです。

- 招待リンクを知っている人だけ参加できます
- `@`を入力すると参加者候補が出ます
- メンションされた投稿が強調されます
- ブラウザ通知を許可すると、メンション時に通知されます
- 管理者は投稿削除、参加停止、招待リンク変更ができます
- 生徒ID7桁と、自分で決めたパスワードでログイン・ログアウトできます
- ログインIDは学校メール形式（`生徒ID@jhs.edu.iwate-u.ac.jp`）として扱います
- はじめて参加する人は、なりすまし防止のため管理者の承認が必要です

## 構成

- GitHub Pages: チャット画面
- Supabase: メッセージ保存、参加者管理、リアルタイム同期

## セットアップ

### 1. Supabaseプロジェクトを作る

1. Supabaseで新しいプロジェクトを作成します。
2. `SQL Editor` を開き、`supabase/schema.sql` の内容を貼って実行します。
3. `Authentication` → `Sign In / Providers` で `Email` を有効にし、`Confirm email` をオフにします。`Anonymous sign-ins` はオフのままで大丈夫です。
4. `Project Settings` → `API` で `Project URL` と `Publishable key` を確認します。

### 2. 接続情報を入れる

`config.js` を編集します。

```js
window.CHAT_CONFIG = {
  supabaseUrl: "https://xxxxxxxxxxxx.supabase.co",
  supabasePublishableKey: "sb_publishable_..."
};
```

`Secret key` は絶対に入れないでください。ブラウザで使うのは `Publishable key` です。

### 3. GitHub Pagesで公開する

1. このフォルダの中身をGitHubリポジトリに入れます。
2. リポジトリの `Settings` → `Pages` を開きます。
3. `Build and deployment` の `Source` で `GitHub Actions` を選びます。
4. `main` ブランチにpushすると、`.github/workflows/pages.yml` で公開されます。

### 4. 部屋を作る

公開されたページを開き、「はじめて使う」から生徒ID7桁とチャット専用パスワードを登録します。
次に部屋の名前・表示名・メンション用IDを入力します。
部屋ができたら招待リンクをコピーして、クラスの人にだけ送ってください。

参加者は招待リンクを開き、自分の生徒IDとパスワードで登録・ログインして参加申請します。
管理者はメンバー一覧の「承認待ち」から、生徒IDと表示名を確認して承認してください。

## 注意

- 招待リンクを知っている人は参加できます。SNSなどに公開しないでください。
- リンクが漏れた場合は、設定画面から招待リンクを変更してください。
- パスワードは学校アカウントのものを使い回さず、このチャット専用にしてください。
- メール確認を使わないため、他人の生徒IDで先に登録される可能性があります。管理者は承認前に生徒IDと本人を確認してください。
- パスワードを忘れた場合は、Supabase管理者がAuthentication画面で対応する必要があります。
- Supabase無料プロジェクトは、長く使われないと一時停止する場合があります。
- 個人情報や、他人に見られたら困る内容は投稿しないでください。
