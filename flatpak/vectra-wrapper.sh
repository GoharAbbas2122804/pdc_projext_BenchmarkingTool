#!/usr/bin/env bash
export PDC_ENGINE_BIN="/app/vectra/resources/pdc-engine"
exec zypak-wrapper /app/main/electron /app/vectra/resources/app "$@"
