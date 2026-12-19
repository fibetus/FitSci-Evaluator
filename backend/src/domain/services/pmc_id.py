"""PMCID validation and normalization (pure stdlib)."""


def normalize_pmc_id(value: str) -> str:
    """Validate and normalize a PMCID to canonical 'PMC<digits>' form."""
    candidate = value.strip().upper()
    if not candidate:
        raise ValueError("PMCID cannot be empty.")

    suffix = candidate.removeprefix("PMC")
    if not suffix or not suffix.isascii() or not suffix.isdigit():
        raise ValueError(f"Invalid PMCID format: {value!r}")

    return f"PMC{suffix}"
