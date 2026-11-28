"""Run the local demo server:  python -m ftstudio.api.run"""
from __future__ import annotations

import uvicorn

from ftstudio.config import get_settings


def main() -> None:
    settings = get_settings()
    uvicorn.run("ftstudio.api.server:create_app", factory=True,
                host=settings.host, port=settings.port, log_level="info")


if __name__ == "__main__":
    main()
