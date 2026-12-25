# red: handoff-unnamed

No handoff file on purpose: `fidelity-test.mjs` runs `compact-resume.sh`
(`source: compact`) with the fixture ledger and the local handoff DELETED. The
directive must not name the local handoff path, and `compare` on the
extraction (handoff missing) must exit 1 naming the handoff fields.
