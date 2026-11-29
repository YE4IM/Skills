---
name: website-macos-icon
description: Download official website favicons or brand icons, or turn a specified image into a macOS ICNS icon sized for Finder and the Dock. When a website offers multiple visually distinct candidates and the user has not selected one, deliver the originals for selection before making the ICNS. Not for Xcode layered App Icon / Icon Composer projects.
---

# Website Icons for macOS

Match the language of the user's request. Preserve the brand mark. Installing or replacing an application's icon requires an explicit request. This workflow produces an ICNS for manual replacement. It is not an Xcode Icon Composer project. [App icons HIG](https://developer.apple.com/design/human-interface-guidelines/app-icons)

## Choose the workflow

- **Download only.** Deliver the original files and source URLs. Finish after delivery.
- **Specified source.** A local image, or an asset the user names (including a direct asset URL), is the source. Do not search the official site again. Start preparing the icon.
- **Website to ICNS.** A homepage URL means discover assets. Deliver the originals. If the user asks to choose, or there are multiple visually distinct candidates and the user has not picked one, stop after delivery and wait for an explicit selection. If there is one visual-design group and the user requested an ICNS without asking to review the source first, continue with that candidate.

## Find and deliver official assets

1. Open the official site using the browser guidance for the environment. Check the homepage for `rel=icon`, `shortcut icon`, `apple-touch-icon`, `mask-icon`, icons in a declared web app manifest, and the homepage brand mark.
2. Group candidates by visual design. Different formats and resolutions of the same mark are one choice. Distinct marks or color treatments are separate choices. Choose the best-quality source within each group. Prefer an SVG favicon, then PNG, then ICO. Label monochrome Safari mask icons and include the color candidate when available. Verify that each candidate is the requested brand.
3. Download the unmodified files, verify that their contents match the format, and record their source URLs. Use safe filenames. Download only relevant candidates.
4. Put originals in the workspace delivery directory and use `work/` for intermediate files. For each candidate provide the absolute path, source URL, format, dimensions or SVG viewBox, and whether it is monochrome or color. Show previews when possible.

## Prepare the icon

- Use a centered rounded-square backplate on a transparent square canvas, with transparent margin around the backplate. Compare the outline with a Finder icon layer or an Apple template at the same scale when one is available. Measure the opaque body at alpha ≥ 50% so soft shadows do not set the bounds. Report a measurement only if it was made in this run.
- Size the mark separately from the backplate. Preserve its proportions and center it visually. Keep the full brand mark visible. Reuse a suitable existing backplate and scale the complete icon when the source already has one.
- A standalone transparent mark gets a rounded-square backplate unless the user asked for another treatment. Pick a subtle light or dark color that contrasts with the mark, and use it without a color-review step unless the user asked to review it. Preserve the mark's shape, proportions, and colors. Keep any border or shadow subtle. Omit added text.
- Simple backplates can be SVG geometry. For creative raster edits, follow the environment's image-editing guidance and check for distortion and stray edge pixels.

The packaging script owns the default body size, canvas, and margin. Treat those defaults as local design guidance, not as Human Interface Guidelines values.

## Package and verify

- Render SVGs at high resolution and downsample with a high-quality filter. Use the best available PNG resolution and preserve alpha. If you upscale a raster image, say so and report its original resolution.
- Package with [scripts/package_icns.py](scripts/package_icns.py) (`<skill-dir>` is this skill's root). The script requires Python 3, ImageMagick (`magick`), and macOS `iconutil`. SVG input also requires `rsvg-convert`.
- Default mode measures the alpha ≥ 50% body, fits it on the script's default canvas, and keeps antialiasing and faint shadows that remain inside the canvas. Content past the canvas is clipped. Use `--body-size N` (1–1024) for a different body size. It cannot be combined with `--preserve-layout`. Remove stray marks before packaging. Use `--preserve-layout` for a checked 1024×1024 layout whose spacing, edges, or shadows should be kept.
- The script writes a master PNG and an ICNS and checks that the packaged layers decode. Read script errors for filename, PNG, or dimension failures. `iconutil` can report `Invalid Iconset` for a valid iconset inside a sandbox. Follow the environment's approval process and rerun outside the sandbox with the same output name.
- Inspect the master PNG for transparency, smooth corners, stray pixels, and mark proportions. Report Dock appearance only if it was observed.
- Deliver absolute paths for the ICNS and the master PNG, plus the source asset path and source URL. Name the backplate color and any approximation. If a raster source was upscaled, include its original resolution. Save new versions under new names and retain the originals.

Normalize a prepared icon to the script's default bounds.

```sh
python3 "<skill-dir>/scripts/package_icns.py" /absolute/path/prepared-icon.svg \
  --output-dir /absolute/path/outputs --name Brand-macOS
```

Preserve a checked 1024×1024 layout with a soft shadow.

```sh
python3 "<skill-dir>/scripts/package_icns.py" /absolute/path/prepared-shadow.png \
  --output-dir /absolute/path/outputs --name Brand-macOS-shadow --preserve-layout
```

## Regression checks

Run `python3 -m unittest discover -s "<skill-dir>/tests" -v` (or from `<skill-dir>`, `python3 -m unittest discover -s tests -v`) after changing the packaging script. Tests use temporary files and require the same macOS tools as packaging.
