"""GRIDLOCK, the TraceGrid routing lexicon: which intake words point to which tool capabilities, built the way VADER built its lexicon.

Modules:
    text         VADER-aligned tokenizer, negation, degree modifiers and contrast weighting
    identifiers  validated identifiers (CIK, DOI, ISBN and the like) that name a capability outright
    build        candidate gathering, filtering, rater aggregation, acceptance gates and the written artifacts
    evaluate     the anchored full-intake formula (F2e) on synthetic intakes and on the gold set of past missions

Rebuild and evaluate with ``python3 -m mission_router.lexicon build`` and ``... evaluate`` from ``src``.
"""
