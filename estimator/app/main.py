from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.routes.estimates import router as estimates_router
from app.core.errors import EstimateError


app = FastAPI(
    title="eArchitect Estimator",
    description="Material quantity and construction cost estimation service",
    version="0.1.0",
)


@app.exception_handler(RequestValidationError)
def invalid_request(_: Request, exc: RequestValidationError) -> JSONResponse:
    """Say what is wrong and where, without repeating what was sent."""
    return JSONResponse(
        status_code=422,
        content={
            "detail": [
                {"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]}
                for e in exc.errors()
            ]
        },
    )


@app.exception_handler(EstimateError)
def cannot_estimate(_: Request, exc: EstimateError) -> JSONResponse:
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.get("/api/v1/health")
def health():
    return {
        "status": "ok",
        "service": "eArchitect-estimator",
    }


@app.get("/api/v1/version")
def version():
    return {
        "service": "eArchitect-estimator",
        "version": "0.1.0",
    }


app.include_router(estimates_router)
