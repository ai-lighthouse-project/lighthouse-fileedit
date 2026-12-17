"""Filer (tests/filer/), the test app this library's own tests use: its folder, and its backend's setup (loaded from
its package's file, filer/backend.py, as its process runs it). Lighthouse's own (and its lighthouse_app) imported first, as
an app's repository's tests import it (Lighthouse's lighthouse/testing/README.md)."""
import importlib.util
import os

import lighthouse.testing  # noqa: F401 - Lighthouse's (and its lighthouse_app) first

FILER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "filer")


def filer():
    """Filer's backend's setup(lighthouse) (filer/backend.py's), for FakeLighthouse."""
    spec = importlib.util.spec_from_file_location("filer_backend", os.path.join(FILER, "filer", "backend.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module.setup
