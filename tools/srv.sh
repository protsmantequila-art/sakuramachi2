#!/bin/bash
# start the local static server if it is not answering
if ! curl -s -o /dev/null --max-time 2 http://127.0.0.1:8123/index.html; then
  cd /home/claude/sakura/local && nohup python3 -m http.server 8123 --bind 127.0.0.1 > /tmp/http.log 2>&1 &
  sleep 1
fi
curl -s -o /dev/null -w "server %{http_code}\n" http://127.0.0.1:8123/index.html
