"""Legacy precision v1: independent from generic comparison v2."""
from fastapi import APIRouter


def precision_router(analyze, response_model):
    router = APIRouter()
    router.add_api_route(
        "/internal/analyze/precision",
        analyze,
        methods=["POST"],
        response_model=response_model,
        response_model_exclude_unset=True,
    )
    return router
