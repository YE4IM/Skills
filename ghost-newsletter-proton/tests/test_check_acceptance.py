import contextlib
import importlib.util
import io
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/check_acceptance.py'
spec = importlib.util.spec_from_file_location('check_acceptance', SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class CheckAcceptanceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.orig_cwd = os.getcwd()
        os.chdir(self.root)
        self.addCleanup(os.chdir, self.orig_cwd)

    def run_main(self, args):
        stdout, stderr = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(stdout), contextlib.redirect_stderr(stderr):
            code = mod.main(args)
        return code, stdout.getvalue(), stderr.getvalue()

    def test_queued_success_and_repeat_protection(self):
        (self.root / 'send-status.private').write_bytes(b'200')
        (self.root / 'send-response.private.json').write_text(
            json.dumps({'id': 'msg-123'}), encoding='utf-8')
        code, out, err = self.run_main(['queued'])
        self.assertEqual(code, 0, err)
        self.assertEqual(out.strip(), '{"queued":1}')
        self.assertEqual((self.root / 'queued-id.private').read_text(encoding='utf-8'), 'msg-123')

        # Re-running queued must fail clearly without overwriting queued-id.private.
        (self.root / 'send-response.private.json').write_text(
            json.dumps({'id': 'msg-999'}), encoding='utf-8')
        code2, _, err2 = self.run_main(['queued'])
        self.assertEqual(code2, 1)
        self.assertIn('queued-id.private already exists', err2)
        self.assertEqual((self.root / 'queued-id.private').read_text(encoding='utf-8'), 'msg-123')

    def test_queued_rejects_non_200_and_blank_id(self):
        (self.root / 'send-status.private').write_bytes(b'302')
        (self.root / 'send-response.private.json').write_text(
            json.dumps({'id': 'msg-123'}), encoding='utf-8')
        code, _, err = self.run_main(['queued'])
        self.assertEqual(code, 1)
        self.assertIn('HTTP 200', err)
        self.assertFalse((self.root / 'queued-id.private').exists())

        (self.root / 'send-status.private').write_bytes(b'200')
        (self.root / 'send-response.private.json').write_text(
            json.dumps({'id': '   '}), encoding='utf-8')
        code2, _, _ = self.run_main(['queued'])
        self.assertEqual(code2, 1)
        self.assertFalse((self.root / 'queued-id.private').exists())

    def test_json_rejects_duplicate_keys_and_constants(self):
        dup = self.root / 'dup.json'
        dup.write_text('{"id": "a", "id": "b"}', encoding='utf-8')
        with self.assertRaises(mod.Invalid):
            mod.load(dup)

        nan_file = self.root / 'nan.json'
        nan_file.write_text('{"value": NaN}', encoding='utf-8')
        with self.assertRaises(mod.Invalid):
            mod.load(nan_file)

    def test_endpoint_validation(self):
        self.assertEqual(
            mod.endpoint('https://MG.Example.com/v3/example.com/events'),
            ('mg.example.com', 443, '/v3/example.com/events'),
        )
        for bad in [
            'http://mg.example.com/v3/example.com/events',
            'https://user:pass@mg.example.com/v3/example.com/events',
            'https://mg.example.com/v3/example.com/events#frag',
            'https://mg.example.com/v3\\events',
        ]:
            with self.subTest(bad=bad), self.assertRaises(mod.Invalid):
                mod.endpoint(bad)

    def test_page_cursor_accepts_valid_and_blocks_drift(self):
        base = 'https://mg.example.com/v3/example.com/events'
        scope = {'to': 'u@example.com', 'begin': '1700000000', 'end': '1700000100', 'limit': '300'}

        self.assertEqual(mod.page_cursor(f'{base}/abc123==', base, scope), ('path', 'abc123=='))
        self.assertEqual(
            mod.page_cursor(
                f'{base}?to=u%40example.com&begin=1700000000&end=1700000100&limit=300&page=next1',
                base, scope),
            ('page', 'next1'),
        )
        self.assertIsNone(
            mod.page_cursor(
                f'{base}?to=u%40example.com&begin=1700000000&end=1700000100&limit=300',
                base, scope, allow_first_page=True),
        )

        # Cross-origin, altered scope, mixed path+query cursor, and unexpected query keys must fail.
        for bad in [
            'https://evil.example.com/v3/example.com/events/abc123==',
            f'{base}?to=other%40example.com&begin=1700000000&end=1700000100&limit=300&page=next1',
            f'{base}/abc123==?page=next1',
            f'{base}?to=u%40example.com&extra=1',
        ]:
            with self.subTest(bad=bad), self.assertRaises(mod.Invalid):
                mod.page_cursor(bad, base, scope)

    def test_walk_follows_pages_and_rejects_repeated_cursor(self):
        base = 'https://mg.example.com/v3/example.com/events'
        scope = {'to': 'u@example.com', 'begin': '1700000000', 'end': '1700000100', 'limit': '300'}
        pages = [
            {
                'items': [],
                'paging': {'next': f'{base}/cursor1'},
            },
            {
                'items': [{
                    'recipient': 'u@example.com',
                    'event': 'accepted',
                    'message': {'headers': {'subject': 'sub-1'}},
                }],
                'paging': {'next': None},
            },
        ]

        def fake_fetch(_url, target, _remaining):
            target.write_text(json.dumps(pages.pop(0)), encoding='utf-8')

        with patch.object(mod, 'fetch', side_effect=fake_fetch):
            matched = mod.walk(base, scope, 'sub-1', self.root, 1, 10**12)
        self.assertEqual(len(matched), 1)
        self.assertEqual(matched[0]['event'], 'accepted')

        loop_page = {'items': [], 'paging': {'next': f'{base}/loop1'}}

        def fake_loop_fetch(_url, target, _remaining):
            target.write_text(json.dumps(loop_page), encoding='utf-8')

        with patch.object(mod, 'fetch', side_effect=fake_loop_fetch):
            with self.assertRaises(mod.Invalid) as ctx:
                mod.walk(base, scope, 'sub-1', self.root, 2, 10**12)
        self.assertIn('repeated', str(ctx.exception))

    def test_poll_exit_codes(self):
        base = 'https://mg.example.com/v3/example.com/events'
        cases = [
            ([{'event': 'accepted'}], 0),
            ([{'event': 'failed'}], 1),
            ([{'event': 'delivered'}], 1),
            ([{'event': 'accepted'}, {'event': 'accepted'}], 1),
        ]
        for events, expected_code in cases:
            with self.subTest(events=events):
                with patch.object(mod, 'walk', return_value=events):
                    code, out, _ = self.run_main(
                        ['poll', base, 'u@example.com', 'sub-1', '1700000000'])
                self.assertEqual(code, expected_code)
                summary = json.loads(out.strip())
                self.assertEqual(summary['matched'], len(events))


if __name__ == '__main__':
    unittest.main()
