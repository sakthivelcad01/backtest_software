FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends libarchive-tools && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY *.mjs *.html synthetic-audusd.txt ./
RUN mkdir HistData_M1
USER node
ENV REPLAY_PUBLIC=1 PORT=8080
EXPOSE 8080
CMD ["node","replay.mjs"]
