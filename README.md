# Rescue Memories

A private digital altar for preserving family memories. Families upload photographs, an AI service (Amazon Bedrock) suggests descriptions and questions, and the family reviews and confirms what becomes a memory.

Stack: Next.js (App Router), Prisma 6 with MySQL, Amazon S3 (private bucket), Amazon Bedrock. The background job runner starts inside the app process (`src/instrumentation.ts`), so one app container is enough.

## Environment variables

Copy `.env.example` to `.env`. Never commit `.env`; it is excluded from git and from the Docker image.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | MySQL connection string. Set automatically by docker-compose. |
| `SESSION_SECRET` | At least 32 random characters (`openssl rand -hex 32`). |
| `AWS_REGION` | Region of the bucket and Bedrock model. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Credentials for the IAM user below. |
| `S3_BUCKET_NAME` | Private bucket for photographs. |
| `BEDROCK_MODEL_ID` | Model or inference profile ID used for photo analysis. |
| `SEED_DEMO_DATA` | `true` creates demonstration data on start (see Seeding). |
| `DEMO_USER_PASSWORD` | Demo user password (12 to 128 characters). Needed only when seeding. |

Docker Compose also reads two database variables from `.env`:

| Variable | Purpose |
| --- | --- |
| `MYSQL_ROOT_PASSWORD` | MySQL root password. |
| `MYSQL_PASSWORD` | Password of the `rescue` database user the app connects as. |

## Local development

```bash
npm ci
cp .env.example .env        # fill in values; DATABASE_URL must point at a MySQL you run
npx prisma migrate deploy
npm run dev
```

Checks: `npm run lint`, `npm run typecheck`, `npm run test`.

### Smoke tests
`tests/smoke/smoke.test.ts` runs offline with `npm run test`. Two live checks are skipped unless you set variables:
```bash
# Anonymous GET and LIST against the bucket must return 403
SMOKE_S3_BUCKET=BUCKET AWS_REGION=REGION npx vitest run tests/smoke
# Health endpoint and security headers on a running deployment (a production build, for the headers)
SMOKE_BASE_URL=https://your.domain npx vitest run tests/smoke
```

## AWS setup

Do this before deploying. Replace `REGION`, `BUCKET`, `ACCOUNT_ID`, `MODEL_ID` and `https://your.domain` with your values.

### 1. Private S3 bucket

1. Create the bucket in `REGION` with ACLs disabled (Bucket owner enforced) and default encryption (SSE-S3 or SSE-KMS).
2. Turn on all four Block Public Access settings:

```bash
aws s3api put-public-access-block --bucket BUCKET \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

3. Bucket policy that rejects non-TLS requests (Block Public Access already blocks anonymous reads, so no policy grants public access):

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::BUCKET", "arn:aws:s3:::BUCKET/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

4. CORS. The browser uploads directly to S3 with a presigned `PUT`, so the bucket must allow your site origin:

```json
[
  {
    "AllowedOrigins": ["https://your.domain"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

Apply with `aws s3api put-bucket-cors --bucket BUCKET --cors-configuration file://cors.json` (wrap the array as `{"CORSRules": [...]}` for the CLI). Photographs are displayed through short-lived presigned download URLs, so no `GET` origin rule is needed unless you fetch them from browser scripts.

### 2. Least-privilege IAM user

Create an IAM user (programmatic access only) with this policy, and create an access key for it. It can only write, read and delete objects under `photographs/` (plus `demo/` if you seed), and invoke one model.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PhotographObjects",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": [
        "arn:aws:s3:::BUCKET/photographs/*",
        "arn:aws:s3:::BUCKET/demo/*"
      ]
    },
    {
      "Sid": "InvokeSingleModel",
      "Effect": "Allow",
      "Action": "bedrock:InvokeModel",
      "Resource": "arn:aws:bedrock:REGION::foundation-model/MODEL_ID"
    }
  ]
}
```

Notes:
- Drop the `demo/*` line if you do not seed. Seeded photographs have no S3 objects; the UI shows a placeholder.
- If `BEDROCK_MODEL_ID` is a cross-region inference profile (for example starts with `us.` or `eu.`), the resource must be the profile ARN `arn:aws:bedrock:REGION:ACCOUNT_ID:inference-profile/MODEL_ID`. The profile also routes to the underlying foundation model in each destination region, so add `arn:aws:bedrock:*::foundation-model/BASE_MODEL_ID` as a second resource.
- On an EC2 instance you can attach the policy to an instance role instead and leave the key variables out. The compose file as written expects keys.

### 3. Bedrock model access

In the Bedrock console for `REGION`, open Model access and request access to the model you set in `BEDROCK_MODEL_ID`. It must support image input. Access can take a few minutes to activate.

## Deploy on a VPS (clean host, Ubuntu 22.04/24.04)

1. Create the AWS resources above and keep the bucket name, region, model ID and access key.
2. Point a DNS `A` record for your domain at the VPS.
3. Log in and update the host: `sudo apt update && sudo apt -y upgrade`.
4. Open only SSH, HTTP and HTTPS:
   ```bash
   sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
   ```
   Do not open port 3000 or 3306.
5. Install Docker Engine and the Compose plugin following https://docs.docker.com/engine/install/ubuntu/. Then `sudo usermod -aG docker $USER` and log in again.
6. Clone the repository: `git clone https://github.com/gsoftnic/rescue-memories.git && cd rescue-memories`.
7. Create the environment file: `cp .env.example .env`, then edit it. Set `SESSION_SECRET` (`openssl rand -hex 32`), the AWS variables, `BEDROCK_MODEL_ID`, `S3_BUCKET_NAME`, and add `MYSQL_ROOT_PASSWORD` and `MYSQL_PASSWORD` with strong values. Leave `DATABASE_URL` as is; compose overrides it. Then `chmod 600 .env`.
8. Build and start: `docker compose up -d --build`. On each start the app runs `prisma migrate deploy` first, then starts the server.
9. Check status: `docker compose ps` should show both services `healthy`. Check `curl -i http://127.0.0.1:3000/api/health`: it returns `200 {"status":"ok"}`, or `503` if the database is unreachable. Logs: `docker compose logs -f app`.
10. Put a TLS reverse proxy in front. The app listens only on `127.0.0.1:3000`. With Caddy:
    ```bash
    sudo apt install -y caddy
    printf 'your.domain {\n  reverse_proxy 127.0.0.1:3000\n}\n' | sudo tee /etc/caddy/Caddyfile
    sudo systemctl reload caddy
    ```
    Caddy obtains and renews the certificate automatically. HTTPS is required for the Secure session cookie and for HSTS.
11. Verify the S3 CORS origin matches `https://your.domain`, then sign up, create a memorial and upload a photograph.

Update to a new version: `git pull && docker compose up -d --build`. Migrations apply on start.

Back up the `db-data` volume (for example `docker compose exec db mysqldump -uroot -p"$MYSQL_ROOT_PASSWORD" rescue_memories > backup.sql`). Photographs live in S3.

### Security notes

- MySQL has no published port; only the app container can reach it.
- The app container runs as the non-root `node` user. Secrets are read from the environment at run time and are not part of the image.
- The bucket is private. Photographs are served through presigned URLs that expire (upload 300 s, download 900 s).

## Seeding demonstration data

Seeding creates a demo user, altar and memorial with photographs in each candle state (unlit, awaiting review, confirmed). It is off by default and does nothing if the demo user already exists.

With Docker: set `SEED_DEMO_DATA=true` and `DEMO_USER_PASSWORD` (12 to 128 characters) in `.env`, then `docker compose up -d`. The app seeds after migrating, on start. Set `SEED_DEMO_DATA=false` afterwards. To seed once by hand:

```bash
docker compose exec app npm run db:seed
```

Without Docker: `SEED_DEMO_DATA=true DEMO_USER_PASSWORD=... npm run db:seed`. The demo sign-in email is `demo-user@rescue-memories.invalid`.

## Health endpoint

`GET /api/health` is public. It runs `SELECT 1` against the database and returns `200 {"status":"ok"}`, or `503 {"status":"unavailable"}` with no internal details. Docker Compose uses it for the app healthcheck.

## License

Rescue Memories is licensed under the MIT License. See [LICENSE](LICENSE).
