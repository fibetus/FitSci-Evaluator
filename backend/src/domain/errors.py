class FitSciError(Exception):
    """Base class for FitSci domain and application errors."""

    def __init__(self, message: str = "", *, retryable: bool = False) -> None:
        super().__init__(message)
        self.retryable = retryable


class IngestionError(FitSciError):
    """Raised when an ingestor cannot fetch or parse a source document."""


class ExtractionError(FitSciError):
    """Raised when an evaluator cannot produce schema-valid extraction output."""


class ScoringError(FitSciError):
    """Raised when study scoring fails outside evaluator extraction concerns."""


class ValidationError(FitSciError):
    """Raised when validated domain data cannot satisfy application invariants."""


class RepositoryError(FitSciError):
    """Raised when a repository cannot persist or retrieve evaluations."""


class DuplicateActiveJobError(RepositoryError):
    """Raised when an active evaluation job already exists for a PMCID."""


class ConfigurationError(FitSciError):
    """Raised when startup configuration is missing or invalid."""


class QueueError(FitSciError):
    """Raised when a message broker cannot publish or consume messages."""


class JobNotFoundError(FitSciError):
    """Raised when a job record does not exist."""


class StudyNotFoundError(FitSciError):
    """Raised when a study record does not exist."""
