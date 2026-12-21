music_dir := "/data/music"

# Run preamp and rig
dev:
    #!/usr/bin/env bash
    set -euo pipefail
    set -m
    pids=()
    cleanup() {
        echo "Shutting down..."
        for pid in "${pids[@]}"; do
            kill -- -"$pid" 2>/dev/null || true
        done
        wait 2>/dev/null
    }
    trap cleanup EXIT INT TERM

    mkdir -p {{music_dir}}

    # Preamp (Subsonic API :4533, Admin :4534)
    (cd ../preamp && PREAMP_MUSIC_DIR={{music_dir}} PREAMP_DATA_DIR=/tmp/preamp PREAMP_NO_AUTH=1 PREAMP_ADMIN_LISTEN=:4534 exec go run ./cmd/preamp/) &
    pids+=($!)

    # Rig (Next.js :3000)
    (PREAMP_ADMIN_URL=http://localhost:4534 MUSIC_DIR={{music_dir}} exec npx next dev --hostname 0.0.0.0) &
    pids+=($!)

    wait

