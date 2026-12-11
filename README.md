# ai-monban-public-doc

AI MONBAN の公開情報を置くリポジトリです。

| パス | 中身 | 公開のされ方 |
| --- | --- | --- |
| `website/` | ホームページ（[ai-monban.com](https://ai-monban.com/)）の HTML・CSS・JS・画像 | S3 と CloudFront で配信 |
| `scripts/` | ニュースとコラムの一覧を生成するスクリプト | 配信しない |
| `terms-of-service.md` | 利用規約 | ホームページの `/tos/` が main ブランチの内容を読み込んで表示 |
| `privacy-policy.md` | プライバシーポリシー | ホームページの `/privacy-policy/` が main ブランチの内容を読み込んで表示 |

> **移行中（RDT-1906）**: 自動デプロイの初回の確認（develop と本番での dry-run と同期）が終わるまで、`website/` を変える PR はマージしないでください。終わったらこの注記を消します。

## このリポジトリは公開されています

コミット・PR・コメントは誰でも読めます。発表前の記事やプレスリリースなど、まだ公開できない内容は、公開してよい時点まで PR を出さないでください。

## ホームページを変えるとき

1. `develop` から作業ブランチを切り、`website/` を変えて `develop` に PR を出す
2. マージすると develop 環境のホームページに自動でデプロイされるので、見た目を確認する
3. `develop` → `main` の PR を出してマージすると、ai-monban.com に自動でデプロイされる

デプロイでは S3 を `website/` の中身にそろえます（`aws s3 sync --delete`）。**S3 に直接置いたファイルは、次のデプロイで上書きされるか消えます。** ファイルは必ずこのリポジトリから変えてください。

ニュースやコラムを足したときは、一覧を生成し直してからコミットします（Node.js だけで動きます）。

```bash
node scripts/build-news.js
node scripts/build-column.js
```

## 規約・プライバシーポリシーを変えるとき

- `main` にマージした時点で、ホームページの `/tos/` と `/privacy-policy/` に反映されます（デプロイは要りません）
- `develop` に入れた変更は、次の `develop` → `main` の PR でホームページの変更と一緒に公開されます。公開してよい状態になってから `develop` に入れ、リリース PR では `*.md` の差分を必ず確認してください
- Google ドキュメントの案から反映するときは `.claude/skills/legal-doc-sync/` の手順に従います

## デプロイの仕組み

- `.github/workflows/deploy.yml` が、`website/**` を変えた push で動きます（develop → develop 環境、main → 本番）
- AWS へは GitHub Environment（`develop` / `production`）ごとのロールで入ります。ロールとバケット名などの設定は ai-monban-infra-ops の Terraform が作ります
- 同期の前後に、`website/` と S3 の中身を照合して Job Summary に出します（`deploy/site_deploy.py`）
- Actions の画面から `Deploy` を手で実行すると、既定では照合だけ（dry run）を行います

## 戻し方

S3 にバージョニングはありません。戻すときは、戻したいコミットを revert する PR を出してデプロイし直します。
