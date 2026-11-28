#!/usr/bin/env python3
"""Package a prepared icon; source choice and background design happen beforehand."""
import argparse
import os
import re
import shutil
import struct
import subprocess
import tempfile
from pathlib import Path


def run(args):
    subprocess.run([str(a) for a in args], check=True)


def normalize(source, png, body_size=824):
    # A black border makes the bounding box measurable even for a fully opaque mask.
    geometry = subprocess.check_output(
        ['magick', str(source), '+repage', '-alpha', 'extract', '-threshold', '50%',
         '-bordercolor', 'black', '-border', '1', '-format', '%@', 'info:'],
        text=True).strip()
    bounds = re.fullmatch(r'(\d+)x(\d+)\+(\d+)\+(\d+)', geometry)
    if not bounds:
        raise ValueError(f'could not measure alpha bounds: {geometry}')
    width, height, x, y = map(int, bounds.groups())
    if not width or not height:
        raise ValueError('source has no visible content at alpha >= 50%')
    source_width, source_height = map(int, subprocess.check_output(
        ['magick', str(source), '-format', '%w %h', 'info:'], text=True).split())
    scale = body_size / max(width, height)
    resized_width = max(1, round(source_width * scale))
    resized_height = max(1, round(source_height * scale))
    # Measure the body, but transform the full image so faint edges survive.
    offset_x = round(512 - (x - 1 + width / 2) * resized_width / source_width)
    offset_y = round(512 - (y - 1 + height / 2) * resized_height / source_height)
    run(['magick', '-size', '1024x1024', 'xc:none', '(', source, '+repage',
         '-filter', 'Lanczos', '-resize', f'{resized_width}x{resized_height}!', ')',
         '-geometry', f'{offset_x:+d}{offset_y:+d}', '-compose', 'over', '-composite', png])


def validate_icns(icns):
    data = icns.read_bytes()
    if len(data) < 8 or data[:4] != b'icns' or int.from_bytes(data[4:8], 'big') != len(data):
        raise ValueError('invalid ICNS header')
    index, tags = 8, set()
    while index < len(data):
        size = int.from_bytes(data[index + 4:index + 8], 'big')
        if size < 8 or index + size > len(data):
            raise ValueError('invalid ICNS entry size')
        tags.add(data[index:index + 4])
        index += size
    if b'ic10' not in tags:
        raise ValueError('ICNS is missing its 1024x1024 layer')
    with tempfile.TemporaryDirectory(prefix='decoded-', dir=icns.parent) as temp:
        decoded = Path(temp) / 'decoded.iconset'
        run(['iconutil', '-c', 'iconset', icns, '-o', decoded])
        largest = decoded / 'icon_512x512@2x.png'
        validate_png(largest, 1024, require_visible=True)


def validate_png(path, pixels, require_visible=False):
    with path.open('rb') as image:
        header = image.read(24)
    if (len(header) != 24 or header[:8] != b'\x89PNG\r\n\x1a\n'
            or struct.unpack('>II', header[16:24]) != (pixels, pixels)):
        raise ValueError(f'invalid PNG or dimensions for {path.name}')
    # Force a complete pixel decode, rather than relying on metadata alone.
    run(['magick', '-regard-warnings', path, 'null:'])
    if require_visible:
        alpha = subprocess.check_output(
            ['magick', str(path), '-alpha', 'extract', '-format', '%[fx:maxima]', 'info:'],
            text=True).strip()
        if float(alpha) <= 0:
            raise ValueError('decoded largest ICNS layer has no visible content')


def publish(staging, png, icns, iconset):
    # Claim this name without replacing a directory created by another run.
    iconset.mkdir()
    published = []
    try:
        for target in (png, icns):
            os.link(staging / target.name, target)
            published.append(target)
        for layer in (staging / iconset.name).iterdir():
            layer.rename(iconset / layer.name)
    except (OSError, KeyboardInterrupt):
        for target in published:
            target.unlink()
        shutil.rmtree(iconset)
        raise


def package(source, png, icns, iconset, preserve_layout, body_size=824):
    if source.suffix.lower() == '.svg':
        raster = png.parent / 'rendered.svg.png'
        # Oversample normalized SVGs so padded viewBoxes downsample cleanly instead of upscaling.
        svg_size = '1024' if preserve_layout else '2048'
        run(['rsvg-convert', '--keep-aspect-ratio', '-w', svg_size, '-h', svg_size,
             source, '-o', raster])
        source = raster
    dimensions = subprocess.check_output(
        ['magick', str(source), '-format', '%w %h', 'info:'], text=True).split()
    if len(dimensions) != 2:
        raise ValueError('source must contain exactly one image/frame')
    if preserve_layout:
        if dimensions != ['1024', '1024']:
            raise ValueError('--preserve-layout requires a 1024x1024 source')
        run(['magick', source, png])
    else:
        normalize(source, png, body_size)

    iconset.mkdir()
    for base in (16, 32, 128, 256, 512):
        for scale in (1, 2):
            suffix = '@2x' if scale == 2 else ''
            target = iconset / f'icon_{base}x{base}{suffix}.png'
            pixels = base * scale
            run(['magick', png, '-filter', 'Lanczos', '-resize', f'{pixels}x{pixels}', target])
            validate_png(target, pixels)

    run(['iconutil', '-c', 'icns', iconset, '-o', icns])
    validate_icns(icns)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output-dir', type=Path, required=True)
    parser.add_argument('--name', required=True)
    parser.add_argument('--body-size', type=int, default=None,
                        help='Visible body size in pixels, 1–1024 (default: 824)')
    parser.add_argument('--preserve-layout', action='store_true',
                        help='Keep an already verified 1024x1024 layout unchanged')
    args = parser.parse_args()
    if args.body_size is not None and not 1 <= args.body_size <= 1024:
        parser.error('--body-size must be between 1 and 1024')
    if args.preserve_layout and args.body_size is not None:
        parser.error('--body-size cannot be combined with --preserve-layout')
    if not args.name or Path(args.name).name != args.name or args.name in ('.', '..'):
        parser.error('--name must be a single filename stem')
    if not args.source.is_file():
        parser.error('source does not exist')
    needed = ['magick', 'iconutil']
    if args.source.suffix.lower() == '.svg':
        needed.append('rsvg-convert')
    for tool in needed:
        if not shutil.which(tool):
            parser.error(f'missing required tool: {tool}')
    out = args.output_dir.resolve()
    png = out / f'{args.name}-1024.png'
    icns = out / f'{args.name}.icns'
    iconset = out / f'{args.name}.iconset'
    for target in (png, icns, iconset):
        if target.exists() or target.is_symlink():
            parser.error(f'output already exists; choose a new name: {target}')
    try:
        out.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='.macos-icon-', dir=out) as temp:
            staging = Path(temp)
            package(args.source.absolute(), staging / png.name, staging / icns.name,
                    staging / iconset.name, args.preserve_layout,
                    args.body_size if args.body_size is not None else 824)
            publish(staging, png, icns, iconset)
    except subprocess.CalledProcessError as error:
        tool = error.cmd[0]
        parser.exit(1, f'error: {tool} failed (exit {error.returncode}). '
                    'Resolve the tool error and retry with the same output name.\n')
    except (ValueError, OSError) as error:
        parser.exit(1, f'error: {error}\n')
    print(f'Validated: {icns}\nPreview: {png}\nSizes: {iconset}')


if __name__ == '__main__':
    main()
