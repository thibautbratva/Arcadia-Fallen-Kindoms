# ArcadiaFK Panda 1.8.8 candidate

Candidate only, not for unreviewed deployment. Rebuild with node .\build.cjs using the pinned local Panda API cache and JDK 25 targeting Java 8. The runtime checks run on Java 8u503. No network downloads are required for rebuilding or unit checks.

The output JAR contains the real SlotPlugin, FkFactory service provider and the legacy content hooks. It has no test payloads, bundled platform API, test config, or fake identity. ArcadiaGuard remains mandatory and the binding requires loopback 127.0.0.1:30001 or :30002, backend offline mode behind an authenticated proxy, and the exact port + explicit JVM opt-in. Preserve whitelist and proxy-side authentication; do not make a backend port public.

Candidate smoke: node .\smoke.mjs --private-smoke --eula-reviewed. Covers default refusal, opted-in 1.8.9, and opted-in 1.7 profile ABI/activation on Panda 1.8.8. No Via chain or legacy client assertion is made for 1.7.10 by this smoke; older translation evidence used a separate QA stack and Java 25 for Via.

Exact candidate match: node .\match.mjs --private-match --eula-reviewed. Uses localhost-only ports 30001 and 35885, stock Velocity BungeeGuard, synthetic protocol-47 clients, and a flat map. It does not cover player identity linking, public routing, HTTP stats integration, deployment, or a full 1.7.10 translated game. Test worlds, command logs and synthetic forwarding keys are disposable and must remain private.