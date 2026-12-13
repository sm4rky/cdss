FROM python:3.12-slim-bookworm
COPY --from=ghcr.io/astral-sh/uv:0.9.17 /uv /uvx /bin/
WORKDIR /worker
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy PYTHONUNBUFFERED=1
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY src ./src
RUN uv sync --frozen --no-dev --no-editable && useradd --uid 10001 --create-home worker
USER 10001
ENTRYPOINT ["/worker/.venv/bin/python", "-m", "cdss_worker"]
