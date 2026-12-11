FROM golang:1.24-alpine@sha256:8bee1901f1e530bfb4a7850aa7a479d17ae3a18beb6e09064ed54cfd245b7191 AS build
WORKDIR /app
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# Stamp the version: docker build --build-arg VERSION=v0.4.2 (defaults to "dev").
# .git isn't in this context, so dev builds pass COMMIT to get "dev+<sha>".
ARG VERSION=dev
ARG COMMIT=
RUN CGO_ENABLED=0 go build -ldflags "-X main.version=${VERSION} -X main.commit=${COMMIT}" -o bridge ./cmd/bridge
# The camera source's detector (source = "cameras"), from the release dartcade-vision.version pins
ARG TARGETARCH
RUN wget -qO dartcade-vision "https://github.com/W3D3/dartcade-vision/releases/download/$(cat dartcade-vision.version)/dartcade-vision-linux-${TARGETARCH}" \
  && chmod +x dartcade-vision

# glibc, not Alpine's musl: dartcade-vision is built against glibc. ffmpeg reads the cameras.
FROM debian:bookworm-slim@sha256:e67eeead736ff7bbe258ef088bff683635c561b1fcfefad0806c1df4ab49ce0e
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates ffmpeg \
  && rm -rf /var/lib/apt/lists/*
# Persist the paired token + bridge_id across container restarts: mount a
# volume at /data. (Without this, a paired bridge re-pairs on every restart.)
ENV DARTCADE_CONFIG_DIR=/data
COPY --from=build /app/bridge /app/dartcade-vision /usr/local/bin/
ENTRYPOINT ["bridge"]
