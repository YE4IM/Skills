# ghost-newsletter-proton (Maintainer Notes)

Maintainer instructions for verifying and packaging this skill. Runtime execution guidance lives in [SKILL.md](SKILL.md) and [references/](references/).

## Regression tests

Run the acceptance helper unit tests from this directory:

```sh
python3 -m unittest discover -s tests -v
```

## Package the skill

Write the release archive outside this directory (excluding local caches and macOS metadata):

```sh
COPYFILE_DISABLE=1 tar --exclude='.DS_Store' --exclude='__pycache__' --exclude='*.pyc' \
  -czf ../ghost-newsletter-proton.tar.gz SKILL.md references scripts
```
