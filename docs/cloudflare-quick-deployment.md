# SecuBuzz Protected Quick Tunnel

The competition Quick Tunnel uses the existing app image, the `secubuzz-competition-data` volume and the internal service `http://app:8080`. The pinned `cloudflared` 2026.11.2 image supports exact-email access. Cloudflare provides the temporary HTTPS hostname without a domain purchase, account or tunnel fee. It offers no uptime guarantee, supports up to 200 in-flight requests, and requires an interactive browser for email sign-in. [Quick Tunnel documentation](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) · [Protected Quick Tunnels](https://blog.cloudflare.com/protected-quick-tunnels/)

An eligible adult operator handles external activation and confirms the approved judge roster. Cloudflare applies its Online Services Terms to accountless tunnels and says its services are intended for people 18 and older. [Online Services Terms](https://www.cloudflare.com/website-terms/) · [Cloudflare privacy policy](https://www.cloudflare.com/privacypolicy/)

## Before activation

1. Provision the synthetic SecuBuzz logins using the existing loopback app while it is private. An email PIN admits a judge to the tunnel. Each judge still signs in to SecuBuzz separately.
2. The operator saves the approved email addresses, one per line, in the ignored local file `docker/secrets/cloudflare/quick-judges.txt`. Include the operator's exact address if they will run browser acceptance. The launcher rejects empty rosters and domain wildcards. Keep the roster out of Git and chat.
3. Obtain explicit approval to activate. Verify any competition Named Tunnel is stopped before switching profiles. Group Messaging and Gemini stay off. Eligible LiveKit media can be prepared separately and is optional for core judging. [Media configuration](cloudflare-tunnel-deployment.md#local-configuration-templates)

## Activate and test

Run the launcher from the repository root after approval.

```powershell
powershell -File docker/cloudflare-quick.ps1 -EmailFile docker/secrets/cloudflare/quick-judges.txt
```

The launcher applies the [Quick Tunnel Compose overlay](../compose.cloudflare-quick.yaml), closes registration in the Auth API and starts the protected connector with a separate `--allowed-mail` for each approved address. During allocation the app accepts only a reserved origin. Once the connector reports protection and its hostname, the launcher writes the exact generated HTTPS origin in the ignored `quick-app.env`, then recreates only the competition app. The same allowed-origin configuration drives HTTPS request, CSRF and Socket.IO checks. The browser uses same-origin API and WebSocket URLs and host-only Secure cookies. DATA source files for the registration gate are mounted read-only in this profile, so hostname changes and registration closure reuse the existing image.

Keep the resulting URL private until browser acceptance passes.

- Open the URL over HTTPS. Verify that an unauthenticated browser sees the PIN flow, an approved email completes it, and an unlisted email cannot reach SecuBuzz.
- After PIN sign-in, verify that app registration returns HTTP 403 and `REGISTRATION_CLOSED`. Confirm both pre-provisioned accounts can log in.
- In two fresh browser profiles, enroll both devices. Exchange direct E2EE messages in both directions and confirm the `/socket.io` upgrade. Upload an attachment, download it, compare the bytes, and find it in File Center.
- Verify Group Info and the expected disabled Group Chat state. Repeat sign-in, messaging and file access on a mobile browser. Honor `Retry-After` if the shared app limits are reached.

## Stop or rotate the hostname

```powershell
docker stop secubuzz-competition-quick
```

Stopping the connector retires its URL. Rerun the approved launcher when the hostname or roster changes. It captures the replacement hostname, rebinds the app origin and keeps the same production image and competition data. Repeat the browser checks and send the new URL privately. Judges sign in and enroll their browsers again on the new origin. Browser encryption keys are origin-scoped, so seed fresh synthetic messages and files if the previous demo content cannot be decrypted there.

To return the competition app to its prior rehearsal origin after stopping the connector, run `docker compose -f compose.cloudflare.yaml up -d --no-build --wait app`. The original app env and [Named Tunnel runbook](cloudflare-tunnel-deployment.md) remain available for that profile.
