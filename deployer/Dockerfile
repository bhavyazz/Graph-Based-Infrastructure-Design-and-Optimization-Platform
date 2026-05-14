FROM python:3.11-slim

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc docker.io curl && \
    rm -rf /var/lib/apt/lists/*

COPY deployer/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY deployer/ ./deployer/
COPY locust/ ./locust/
COPY configs/ ./configs/

RUN mkdir -p /app/deployer/workdir

EXPOSE 8020

CMD ["python", "-m", "uvicorn", "deployer.deployer:deployer_app", "--host", "0.0.0.0", "--port", "8020"]
