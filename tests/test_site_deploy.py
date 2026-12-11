import hashlib
import json
import tempfile
import unittest
from pathlib import Path

from deploy import site_deploy


def write(root: Path, key: str, body: bytes) -> None:
    path = root / key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(body)


def etag(body: bytes) -> str:
    return '"' + hashlib.md5(body).hexdigest() + '"'


class SiteDeployTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        write(self.root, "index.html", b"<html>top</html>")
        write(self.root, "news/index.html", b"<html>news</html>")

    def tearDown(self):
        self._tmp.cleanup()

    def test_plan_is_clean_when_s3_matches(self):
        listing = {
            "Contents": [
                {"Key": "index.html", "ETag": etag(b"<html>top</html>")},
                {"Key": "news/index.html", "ETag": etag(b"<html>news</html>")},
            ]
        }
        plan = site_deploy.make_plan(self.root, listing)
        self.assertTrue(plan.clean)
        self.assertEqual(plan.unchanged, 2)

    def test_plan_reports_added_changed_and_deleted(self):
        listing = {
            "Contents": [
                {"Key": "index.html", "ETag": etag(b"old")},
                {"Key": "only-in-s3.txt", "ETag": etag(b"x")},
            ]
        }
        plan = site_deploy.make_plan(self.root, listing)
        self.assertEqual(plan.added, ["news/index.html"])
        self.assertEqual(plan.changed, ["index.html"])
        self.assertEqual(plan.deleted, ["only-in-s3.txt"])
        self.assertFalse(plan.clean)

    def test_multipart_etag_counts_as_changed(self):
        listing = {
            "Contents": [
                {"Key": "index.html", "ETag": '"' + hashlib.md5(b"<html>top</html>").hexdigest() + '-2"'},
                {"Key": "news/index.html", "ETag": etag(b"<html>news</html>")},
            ]
        }
        plan = site_deploy.make_plan(self.root, listing)
        self.assertEqual(plan.changed, ["index.html"])

    def test_empty_bucket_listing_has_no_contents(self):
        # 空のバケットでは list-objects-v2 の出力に Contents が無い
        plan = site_deploy.make_plan(self.root, {})
        self.assertEqual(plan.added, ["index.html", "news/index.html"])
        self.assertEqual(plan.deleted, [])

    def test_only_deleted_is_not_clean(self):
        # sync --delete が消し損ねたもの（S3 にだけある）だけでも、同期後の照合は失敗させる
        listing = {
            "Contents": [
                {"Key": "index.html", "ETag": etag(b"<html>top</html>")},
                {"Key": "news/index.html", "ETag": etag(b"<html>news</html>")},
                {"Key": "left-over.html", "ETag": etag(b"x")},
            ]
        }
        plan = site_deploy.make_plan(self.root, listing)
        self.assertEqual((plan.added, plan.changed), ([], []))
        self.assertEqual(plan.deleted, ["left-over.html"])
        self.assertFalse(plan.clean)

    def test_main_check_exit_code(self):
        # deploy.yml と website-ci.yml は、この終了コードでジョブを止める
        self.assertEqual(site_deploy.main(["check", "--source", str(self.root), "--required", "index.html"]), 0)
        write(self.root, ".DS_Store", b"x")
        self.assertEqual(site_deploy.main(["check", "--source", str(self.root), "--required", "index.html"]), 1)

    def test_check_passes_for_normal_folder(self):
        self.assertEqual(site_deploy.check(self.root, ["index.html"]), [])

    def test_check_rejects_missing_required_ds_store_and_large_file(self):
        write(self.root, "images/.DS_Store", b"x")
        write(self.root, "big.bin", b"0" * site_deploy.MULTIPART_THRESHOLD)
        problems = site_deploy.check(self.root, ["index.html", "robots.txt"])
        self.assertEqual(len(problems), 3, problems)
        self.assertTrue(any("robots.txt" in p for p in problems))
        self.assertTrue(any(".DS_Store" in p for p in problems))
        self.assertTrue(any("big.bin" in p for p in problems))

    def test_check_rejects_missing_folder(self):
        self.assertTrue(site_deploy.check(self.root / "nope", []))

    def test_main_plan_expect_clean_fails_on_diff(self):
        listing_path = self.root.parent / (self.root.name + "-listing.json")
        listing_path.write_text(json.dumps({"Contents": []}), encoding="utf-8")
        try:
            args = ["plan", "--source", str(self.root), "--listing", str(listing_path), "--title", "t"]
            self.assertEqual(site_deploy.main(args), 0)
            self.assertEqual(site_deploy.main(args + ["--expect-clean"]), 1)
        finally:
            listing_path.unlink()

    def test_main_plan_accepts_empty_listing_output(self):
        # 空のバケットで --query を使うと出力が空になることがあるので、空のファイルも受け付ける
        listing_path = self.root.parent / (self.root.name + "-empty.json")
        listing_path.write_text("", encoding="utf-8")
        try:
            args = ["plan", "--source", str(self.root), "--listing", str(listing_path), "--title", "t"]
            self.assertEqual(site_deploy.main(args), 0)
        finally:
            listing_path.unlink()


if __name__ == "__main__":
    unittest.main()
