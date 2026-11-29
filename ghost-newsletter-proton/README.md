# ghost-newsletter-proton (Maintainer Notes)

Maintainer packaging for this skill. Runtime execution lives in [SKILL.md](SKILL.md) and [references/](references/). The regression-test command is in the [repository root README](../README.md#tests). Run it from the repository root.

## Package the skill

Write the release archive outside this directory. Exclude local caches, macOS metadata, and anything that can carry secrets (`.env`, netrc files, acceptance run directories, backups):

```sh
COPYFILE_DISABLE=1 tar --exclude='.DS_Store' --exclude='__pycache__' --exclude='*.pyc' \
  --exclude='.env' --exclude='*.netrc' --exclude='*.private' --exclude='*.private.*' \
  -czf ../ghost-newsletter-proton.tar.gz SKILL.md references scripts
```
