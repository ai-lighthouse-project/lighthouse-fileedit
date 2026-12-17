"""Filer's backend (app.toml): lighthouse_fileedit's FileEdit, as it is -- a plain program, run as its manifest says
(`python -m filer.backend`); the library's tests give `setup` to FakeLighthouse (tests/filer_app.py)."""
from lighthouse_app import connect

from lighthouse_fileedit import FileEdit


def setup(lighthouse):
    """Filer's handlers, registered on `lighthouse`: FileEdit's, all of them -- its panel's code served too."""
    return FileEdit(lighthouse, called="Filer")


if __name__ == "__main__":
    lighthouse = connect()
    setup(lighthouse)
    lighthouse.run()
