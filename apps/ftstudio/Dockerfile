# Finance Transformation Intelligence Studio backend. Built by render.yaml (service volt-studio) with the repository
# root as the build context. Private service: no public URL, only the VOLT console reaches it, with a bearer token.
FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app/src
COPY apps/ftstudio/requirements.txt ./
# Runtime lines only; pytest stays out of the image.
RUN grep -v -e '^pytest' -e '^#' requirements.txt > runtime.txt && pip install --no-cache-dir -r runtime.txt
COPY apps/ftstudio/src ./src
# The demo database is synthetic and seeded on start, so it needs no disk.
ENV FTSTUDIO_ENV=render FTSTUDIO_HOST=0.0.0.0 FTSTUDIO_PORT=8642 FTSTUDIO_DB_PATH=/tmp/ftstudio/demo.db
EXPOSE 8642
CMD ["python", "-m", "ftstudio.api.run"]
