"""ホームページ（website/）と S3 の中身を照合する（RDT-1906）。

deploy.yml から呼ぶ。標準ライブラリだけで動く。

- check: 同期するフォルダーを AWS の認証より前に確かめる
- plan:  `aws s3api list-objects-v2` の結果とフォルダーを比べ、追加・変更・削除を出す

S3 の ETag は、マルチパートでないアップロードなら本文の MD5 になる。
aws s3 sync がマルチパートにするのは 8 MiB 以上のファイルなので、check でそれを止めておく。
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
from dataclasses import dataclass, field
from pathlib import Path

# aws s3 sync（aws cli v2）がマルチパートアップロードに切り替える大きさの既定値
MULTIPART_THRESHOLD = 8 * 1024 * 1024
FORBIDDEN_NAMES = {".DS_Store", "Thumbs.db"}
# Job Summary が長くなりすぎないよう、一覧に出す件数の上限
MAX_LISTED = 200


@dataclass
class Plan:
    added: list[str] = field(default_factory=list)
    changed: list[str] = field(default_factory=list)
    deleted: list[str] = field(default_factory=list)
    unchanged: int = 0

    @property
    def clean(self) -> bool:
        return not (self.added or self.changed or self.deleted)


def local_files(source: Path) -> dict[str, Path]:
    """S3 のキー（source からの相対パス、区切りは /）→ ファイルのパス。"""
    files = {}
    for root, _dirs, names in os.walk(source):
        for name in names:
            path = Path(root) / name
            files[path.relative_to(source).as_posix()] = path
    return files


def md5_hex(path: Path) -> str:
    digest = hashlib.md5(usedforsecurity=False)
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def check(source: Path, required: list[str]) -> list[str]:
    """問題の一覧を返す。空なら同期してよい。"""
    if not source.is_dir():
        return [f"{source} がありません"]
    problems = []
    files = local_files(source)
    for key in required:
        if key not in files:
            problems.append(f"必須のファイル {key} がありません")
    for key, path in sorted(files.items()):
        if path.name in FORBIDDEN_NAMES:
            problems.append(f"{key} は置かないでください")
        size = path.stat().st_size
        if size >= MULTIPART_THRESHOLD:
            problems.append(
                f"{key} が {size} バイトあります。8 MiB 以上はマルチパートになり、照合できません"
            )
    return problems


def remote_etags(listing: dict) -> dict[str, str]:
    """list-objects-v2 の JSON（Contents が無い＝空のバケット）→ キー → ETag（引用符なし）。"""
    return {obj["Key"]: obj["ETag"].strip('"') for obj in listing.get("Contents") or []}


def make_plan(source: Path, listing: dict) -> Plan:
    local = local_files(source)
    remote = remote_etags(listing)
    plan = Plan()
    for key in sorted(local):
        if key not in remote:
            plan.added.append(key)
        elif remote[key] != md5_hex(local[key]):
            # マルチパートの ETag（"<md5>-<part 数>"）もここに入る
            plan.changed.append(key)
        else:
            plan.unchanged += 1
    plan.deleted = sorted(set(remote) - set(local))
    return plan


def render(plan: Plan, title: str) -> str:
    lines = [f"### {title}", ""]
    lines.append(
        f"追加 {len(plan.added)} / 変更 {len(plan.changed)} / 削除 {len(plan.deleted)} / 変更なし {plan.unchanged}"
    )
    for label, keys in (("追加", plan.added), ("変更", plan.changed), ("削除（S3 にだけある）", plan.deleted)):
        if not keys:
            continue
        lines += ["", f"**{label}**", ""]
        lines += [f"- `{key}`" for key in keys[:MAX_LISTED]]
        if len(keys) > MAX_LISTED:
            lines.append(f"- ほか {len(keys) - MAX_LISTED} 件")
    return "\n".join(lines) + "\n"


def write_summary(text: str) -> None:
    print(text)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as f:
            f.write(text + "\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command", required=True)

    p_check = sub.add_parser("check")
    p_check.add_argument("--source", type=Path, required=True)
    p_check.add_argument("--required", action="append", default=[])

    p_plan = sub.add_parser("plan")
    p_plan.add_argument("--source", type=Path, required=True)
    p_plan.add_argument("--listing", type=Path, required=True, help="aws s3api list-objects-v2 の出力（JSON）")
    p_plan.add_argument("--title", required=True)
    p_plan.add_argument("--expect-clean", action="store_true", help="差分があれば失敗する")

    args = parser.parse_args(argv)

    if args.command == "check":
        problems = check(args.source, args.required)
        for problem in problems:
            print(f"::error::{problem}")
        return 1 if problems else 0

    text = args.listing.read_text(encoding="utf-8").strip()
    listing = json.loads(text) if text else {}
    plan = make_plan(args.source, listing)
    write_summary(render(plan, args.title))
    if args.expect_clean and not plan.clean:
        print("::error::同期のあとも S3 とフォルダーに差分があります")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
