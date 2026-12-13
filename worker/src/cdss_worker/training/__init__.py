"""Offline ordinal training; no messaging, settings or persistence dependencies."""

from .core import TrainingInputError, score, train

__all__ = ["TrainingInputError", "score", "train"]
