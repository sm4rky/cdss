"""Small internal HTTP client. Never expose server bodies, URLs or credentials in errors."""

import json
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from cdss_worker.core.config import Settings


class ApiError(Exception):
    def __init__(self, status: int):
        super().__init__("Training API request failed")
        self.status = status
        self.temporary = status >= 500 or status in {408, 429}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class TrainingApi:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.opener = build_opener(NoRedirect())

    def request(self, method: str, run_id: str, action: str, body=None):
        if method == "POST" and body is None:
            body = {}
        data = None if body is None else json.dumps(body, allow_nan=False).encode("utf-8")
        request = Request(
            f"{self.settings.training_api_url}/internal/training-runs/{run_id}/{action}",
            data=data,
            headers={
                "Authorization": "Bearer " + self.settings.training_worker_token.get_secret_value(),
                "Content-Type": "application/json",
            },
            method=method,
        )
        try:
            with self.opener.open(request, timeout=self.settings.training_http_timeout) as response:
                return json.load(response)
        except HTTPError as error:
            error.close()
            raise ApiError(error.code) from None
        except (URLError, TimeoutError, OSError, ValueError, HTTPException):
            raise ApiError(503) from None
