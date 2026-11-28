# K4 deployment client bundle security report

Updated: 2026-11-28
Status: **production artifact inspected with synthetic canaries; remote AI off**

The root `Dockerfile` builds the deployment client with `NODE_ENV=production` and public build arguments; the default `NEXT_PUBLIC_AI_REMOTE_READY` is `false`. To inspect the same Next production build without touching the running app, `client/scripts/verify-k4-deployment-bundle.cjs` launches `next build` in an isolated `.next-e2ee-k4-*` directory. It supplies the Dockerfile's public defaults, an HTTPS-only synthetic `AUTH_BACKEND_URL`, and a deliberately restricted child environment. Only synthetic canaries represent a Gemini key, consent secret, accidentally public Gemini key, private prompt, private response and auth secret. No real credential or live provider request is used.

The completed build generated `.next-e2ee-k4-b5195210`: **128 files, including 35 static files and zero source maps**. The scanner checked every generated file, including server output, manifests, traces and static assets, for all six canary values plus `GEMINI_API_KEY`, `AI_CONSENT_SECRET`, `NEXT_PUBLIC_GEMINI_API_KEY`, the Google API-key header and the Gemini endpoint. **Zero matches** were found. The route manifest contained exactly `/api/ai/consent` and `/api/ai/requests`, both rewritten to the same synthetic HTTPS backend; the browser provider continues to use relative URLs, same-origin credentials, CSRF header, no-store and redirect refusal. Existing server tests enforce consent, session and CSRF, and DATA production auth tests enforce HTTPS origins and secure cookies. No production HTTPS or consent control was changed.

An initial build compiled but stopped on a lint error in a newly added test using `require()`. The test now uses a typed dynamic import; the completed build and the later client TypeScript check passed. The later TypeScript-only fix added a guard for the optional Next rewrite function; it did not change runtime client code.

This is an artifact test for the current source and build settings, not a proof that any future `NEXT_PUBLIC_*` credential is safe. Next can expose deliberately referenced public variables. The server validator rejects Gemini variables with a `NEXT_PUBLIC_` prefix, and the synthetic public-key trap confirms the present artifact does not contain one. Repeat the scan on the exact deployment artifact and build arguments before an eligible team member enables remote AI. Generated source maps were absent in this build; if later enabled, the scanner must inspect them too.

No Docker image was deployed, no existing database volume was touched, and all feature flags remain disabled as required.
