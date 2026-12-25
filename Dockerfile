# --- 1. Build C++ engine ---
FROM gcc:13 AS cpp-builder
RUN apt-get update && apt-get install -y --no-install-recommends cmake && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY . .
RUN cmake -S . -B build -DCMAKE_BUILD_TYPE=Release && cmake --build build -j$(nproc)

# --- 2. Build React/Vite frontend ---
FROM node:20-alpine AS web-builder
WORKDIR /frontend
COPY web/frontend/package*.json ./
RUN npm ci
COPY web/frontend/ ./
RUN npm run build

# --- 3. Runtime (Flask + SocketIO + compiled engine) ---
FROM python:3.12-slim
WORKDIR /app

RUN pip install --no-cache-dir flask flask-socketio

COPY web/ ./web/
COPY scripts/ ./scripts/
COPY --from=cpp-builder /src/build/hnefatafl_engine ./build/hnefatafl_engine
COPY --from=web-builder /static ./web/static

RUN mkdir -p /app/data && chmod +x /app/build/hnefatafl_engine

EXPOSE 5000
CMD ["python3", "-m", "web.app"]
