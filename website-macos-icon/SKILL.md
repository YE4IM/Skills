---
name: website-macos-icon
description: Download official website favicons or brand icons, or turn a specified image into a macOS ICNS icon sized for Finder and the Dock. When a website offers multiple visually distinct candidates and the user has not selected one, deliver the originals for selection before making the ICNS. Not for Xcode layered App Icon / Icon Composer projects.
---

# Website Icons for macOS

Match the language of the user's request. Preserve the brand mark. Installing or replacing an application's icon requires an explicit request.

## Choose the workflow

- **Download only.** Deliver the original files and source URLs. Finish after delivery.
- **Specified source.** If the user provides a local image or explicitly selects an asset, start preparing the icon. Treat a homepage URL as a request to discover assets.
- **Website to ICNS.** Find the relevant official assets and deliver the originals. If the user asks to choose or there are multiple visually distinct candidates and the user has not picked one, stop after delivery and wait for an explicit selection. If there is one visual-design group and the user requested an ICNS without asking to review the source first, continue with that candidate.

## Find and deliver official assets

1. Open the official site using the browser guidance for the environment. Check the homepage for `rel=icon`, `shortcut icon`, `apple-touch-icon`, `mask-icon`, icons in a declared web app manifest, and the homepage brand mark.
2. Group candidates by visual design: different formats and resolutions of the same mark are one choice; distinct marks or color treatments are separate choices. Choose the best-quality source within each group automatically. Prefer an SVG favicon, followed by PNG and ICO. Label monochrome Safari mask icons and include the color candidate when available. Verify that each candidate represents the requested brand.
3. Download the unmodified files, verify that their contents match the format, and record their source URLs. Use safe filenames and download only relevant candidates.
4. Put originals in the workspace delivery directory and use `work/` for intermediate files. Provide clickable absolute paths, source URLs, file formats, available dimensions or SVG viewBox, and whether each candidate is monochrome or color. Show previews when possible.

## Prepare the icon

### Canvas and shape

- Use a centered rounded-square backplate on a 1024×1024 transparent canvas. The working target is an 824×824 backplate with 100 px of transparent space on each side. This target comes from a local Finder measurement of 206×206 pixels with 25 px margins in a 256×256 layer, using an alpha threshold of 50%.
- Compare the corner transition with an available Finder layer or Apple template at the same scale. A simple corner radius of 185 px gives a visual approximation. On macOS, use `iconutil -c iconset /System/Library/CoreServices/Finder.app/Contents/Resources/Finder.icns -o /absolute/path/work/Finder.iconset` to extract the available layers. Use the largest available layer to compare only the outline. Measure the body at alpha ≥ 50% so soft shadows do not affect the measurement. Report local measurements only if they were actually made.
- Size the mark separately from the backplate. A mark height of 550–600 px is a useful starting point. Preserve its proportions and center it visually with enough room around it.
- Reuse a suitable existing backplate and scale the complete icon. If the outline needs adjustment, keep the full brand mark visible.

### Backplate and color

- A complete icon can already have a backplate surrounded by transparency. When the source is a standalone transparent mark, add a rounded-square backplate by default. Honor explicit requests about transparency or color.
- Pick a subtle light or dark color with clear contrast against the brand mark. For example, a purple Proton mark can sit on a soft gradient from `#FAF8FF` to `#EDE7FF`. Choose a reasonable color directly unless the user asks to review it.
- Preserve the mark's shape, proportions, and colors. Keep any border or shadow subtle and omit added text. Simple backplates can be drawn with SVG geometry. For creative raster edits, follow the environment's image-editing guidance and check the result for distortion and stray edge pixels.

## Package and verify

- Render SVGs at high resolution and downsample with a high-quality filter. Use the best available PNG resolution and preserve alpha. If you upscale a raster image, report its original resolution.
- Use [scripts/package_icns.py](scripts/package_icns.py) (resolved relative to the skill root `<skill-dir>`) with an already designed square icon. The script requires Python 3, ImageMagick (`magick`), and macOS `iconutil`. SVG input also requires `rsvg-convert` from librsvg.
- The default mode measures the alpha ≥ 50% body bounds, fits that body proportionally within 824×824, and centers it on a 1024×1024 canvas. It transforms the full source to retain antialiasing and faint shadows within the canvas; content extending beyond the canvas is clipped. Use `--body-size N` (1–1024) to adjust the body size when a different margin is needed; it cannot be combined with `--preserve-layout`. Remove any stray marks before packaging. Use `--preserve-layout` for a checked 1024×1024 layout whose spacing, edges, or shadows should be retained.
- The script produces a master PNG, ten iconset PNGs at 16, 32, 128, 256, and 512 points at 1× and 2×, and an ICNS. It fully decodes the layer PNGs, checks their dimensions and the ICNS structure, then extracts and decodes the 1024×1024 ICNS layer and checks for visible content before publishing the outputs.
- If `iconutil` reports `Invalid Iconset`, check filenames, PNG format, and dimensions. The execution environment can produce this error for a valid iconset. Follow the environment's approval process if a run outside the sandbox is needed. After resolving a packaging failure, retry using the same output name.
- Inspect the master PNG for transparency, smooth corners, stray pixels, and correct mark proportions. Compare with Finder at the same canvas size if a reference is available. The script verifies decoding of the largest ICNS layer; visually inspect it too if the preview or packaging result looks unexpected. Report actual Dock appearance only if observed.
- Deliver clickable absolute paths to the ICNS and master PNG. Identify the source asset, backplate color, and any approximation used. Save new versions under new names and retain the originals.

Normalize a prepared icon to the default bounds (`<skill-dir>` is this skill's root directory).

```sh
python3 "<skill-dir>/scripts/package_icns.py" /absolute/path/prepared-icon.svg \
  --output-dir /absolute/path/outputs --name Brand-macOS
```

Preserve a checked 1024×1024 layout with a soft shadow.

```sh
python3 "<skill-dir>/scripts/package_icns.py" /absolute/path/prepared-shadow.png \
  --output-dir /absolute/path/outputs --name Brand-macOS-shadow --preserve-layout
```

## Apple references

This workflow targets ICNS files for manual app-icon replacement. For a modern macOS app shipped through Xcode, use the current Icon Composer workflow for layered app icons. Apple documents a 1024×1024 Mac canvas and system masking. Treat 824 px, 100 px, and the example corner radius as local design guidance. [App icons HIG](https://developer.apple.com/design/human-interface-guidelines/app-icons) · [Icon Composer](https://developer.apple.com/documentation/xcode/creating-your-app-icon-using-icon-composer) · [Apple Design Resources](https://developer.apple.com/design/resources/)

## Regression checks

Run `python3 -m unittest discover -s "<skill-dir>/tests" -v` (or from `<skill-dir>`, `python3 -m unittest discover -s tests -v`) after changing the packaging script. Tests use temporary files and require the same macOS tools as packaging.
