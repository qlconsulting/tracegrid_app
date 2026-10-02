"""Scoring scripts bundled with the CLI (aggregate, threads, compare).

These are the same stdlib-only modules the crowdflow skill ships, kept here so
the CLI is fully self-contained. They run as subprocess `__main__` scripts and
import each other by sibling module name.
"""
