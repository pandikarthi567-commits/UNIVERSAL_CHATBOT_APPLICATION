import sys
from pathlib import Path

import pytest
from fastapi import HTTPException

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "python"))
import local_llm


def test_hosted_model_requires_matching_service_token(monkeypatch):
    token = "fixture-token-" * 3
    monkeypatch.setenv("MODEL_REQUIRE_TOKEN", "1")
    monkeypatch.setenv("MODEL_SERVICE_TOKEN", token)
    with pytest.raises(HTTPException) as denied:
        local_llm.require_model_token("Bearer wrong")
    assert denied.value.status_code == 401
    local_llm.require_model_token(f"Bearer {token}")


def test_model_readiness_requires_successful_generation(monkeypatch):
    monkeypatch.setattr(local_llm, "generation_ready", False)
    with pytest.raises(HTTPException) as unavailable:
        local_llm.readiness()
    assert unavailable.value.status_code == 503


def test_busy_worker_bounds_generation_queue():
    assert local_llm.lock.acquire(blocking=False)
    try:
        with pytest.raises(HTTPException) as busy:
            local_llm.generate(local_llm.Request(messages=[]))
        assert busy.value.status_code == 503
        assert busy.value.headers == {"Retry-After": "1"}
    finally:
        local_llm.lock.release()
