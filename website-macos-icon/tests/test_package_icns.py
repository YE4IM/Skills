import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/package_icns.py'
spec = importlib.util.spec_from_file_location('package_icns', SCRIPT)
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)


class PackagingTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.source = self.root / 'source.png'

    def image(self, *args):
        mod.run(['magick', *args, self.source])

    def cli(self, *args):
        return subprocess.run(['python3', str(SCRIPT), str(self.source),
                               '--output-dir', str(self.root / 'out'), '--name', 'Test',
                               *args], capture_output=True, text=True)

    def test_shadow_survives_normalization(self):
        self.image('-size', '1024x1024', 'xc:none', '-fill', 'rgba(0,0,0,0.2)',
                   '-draw', 'rectangle 90,90 933,933', '-fill', 'red',
                   '-draw', 'rectangle 100,100 923,923')
        dest = self.root / 'normalized.png'
        mod.normalize(self.source, dest)
        alpha = subprocess.check_output(['magick', str(dest), '-format',
                                         '%[fx:p{95,512}.a]', 'info:'], text=True)
        self.assertGreater(float(alpha), 0.1)
        self.assertLess(float(alpha), 0.5)

    def test_transparent_input_fails_without_outputs(self):
        self.image('-size', '64x64', 'xc:none')
        result = self.cli()
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(list((self.root / 'out').iterdir()), [])

    def test_multiple_frames_rejected(self):
        self.source = self.root / 'source.gif'
        self.image('-size', '16x16', 'xc:red', 'xc:blue')
        result = self.cli()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('exactly one image/frame', result.stderr)

    def test_existing_output_untouched(self):
        self.image('-size', '64x64', 'xc:red')
        out = self.root / 'out'
        out.mkdir()
        existing = out / 'Test.icns'
        existing.write_bytes(b'keep me')
        self.assertNotEqual(self.cli().returncode, 0)
        self.assertEqual(existing.read_bytes(), b'keep me')
        self.assertEqual(list(out.iterdir()), [existing])

    def test_failed_packaging_cleans_staging(self):
        self.image('-size', '64x64', 'xc:red')
        argv = ['package_icns', str(self.source), '--output-dir', str(self.root / 'out'),
                '--name', 'Test']
        with patch('sys.argv', argv), patch.object(mod, 'validate_icns',
                                                  side_effect=ValueError('injected failure')) as validate:
            with self.assertRaises(SystemExit):
                mod.main()
            validate.assert_called_once()
        self.assertEqual(list((self.root / 'out').iterdir()), [])

    def test_roundtrip_and_custom_body_size(self):
        self.image('-size', '64x64', 'xc:red')
        result = self.cli('--body-size', '700')
        self.assertEqual(result.returncode, 0, result.stderr)
        out = self.root / 'out'
        mod.validate_icns(out / 'Test.icns')
        self.assertEqual(len(list((out / 'Test.iconset').glob('*.png'))), 10)
        bounds = subprocess.check_output(['magick', str(out / 'Test-1024.png'),
                                          '-alpha', 'extract', '-threshold', '50%',
                                          '-format', '%@', 'info:'], text=True)
        self.assertEqual(bounds, '700x700+162+162')

    def test_rectangular_svg_keeps_proportions(self):
        self.source = self.root / 'source.svg'
        self.source.write_text('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">'
                               '<rect width="200" height="100" fill="red"/></svg>')
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        bounds = subprocess.check_output(['magick', str(self.root / 'out/Test-1024.png'),
                                          '-alpha', 'extract', '-threshold', '50%',
                                          '-format', '%@', 'info:'], text=True)
        self.assertEqual(bounds, '824x412+100+306')

    def test_padded_svg_renders_high_res_and_normalizes(self):
        self.source = self.root / 'padded.svg'
        self.source.write_text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000">'
                               '<rect x="250" y="250" width="500" height="500" fill="red"/></svg>')
        seen = []
        real_run = mod.run

        def spy_run(args):
            seen.append([str(a) for a in args])
            return real_run(args)

        out = self.root / 'out'
        out.mkdir()
        with patch.object(mod, 'run', side_effect=spy_run):
            mod.package(self.source, out / 'Test-1024.png', out / 'Test.icns',
                        out / 'Test.iconset', preserve_layout=False)
        rsvg_cmds = [cmd for cmd in seen if cmd[0] == 'rsvg-convert']
        self.assertEqual(len(rsvg_cmds), 1)
        self.assertIn('2048', rsvg_cmds[0])
        bounds = subprocess.check_output(['magick', str(out / 'Test-1024.png'),
                                          '-alpha', 'extract', '-threshold', '50%',
                                          '-format', '%@', 'info:'], text=True)
        self.assertEqual(bounds, '824x824+100+100')

    def test_preserve_layout_and_invalid_options(self):
        self.image('-size', '1024x1024', 'xc:none', '-fill', 'red',
                   '-draw', 'rectangle 20,30 70,90')
        result = self.cli('--preserve-layout')
        self.assertEqual(result.returncode, 0, result.stderr)
        comparison = subprocess.run(['magick', 'compare', '-metric', 'AE', str(self.source),
                                     str(self.root / 'out/Test-1024.png'), 'null:'],
                                    capture_output=True, text=True)
        self.assertEqual(comparison.returncode, 0, comparison.stderr)
        for args, message in [
            (('--body-size', '0'), 'between 1 and 1024'),
            (('--body-size', '1025'), 'between 1 and 1024'),
            (('--body-size', '700', '--preserve-layout'), 'cannot be combined'),
        ]:
            with self.subTest(args=args):
                result = self.cli(*args)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(message, result.stderr)

    def test_truncated_png_rejected(self):
        self.image('-size', '64x64', 'xc:red')
        self.source.write_bytes(self.source.read_bytes()[:24])
        with self.assertRaises(subprocess.CalledProcessError):
            mod.validate_png(self.source, 64)


if __name__ == '__main__':
    unittest.main()
