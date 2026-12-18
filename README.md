# Nosana Dashboard

Nuxt 3 site for the [Nosana Explorer](https://dashboard.nosana.com).

![Nosana Dashboard](/static/img/screenshot.jpg)

## Build Setup

Make sure to install the dependencies:

```bash
# install dependencies
npm ci

# Start the development server on `http://localhost:3000`:
npm run dev

# Or build the application for production:
npm run generate

# Preview the production build
npx http-server .output/public
```

## Job template hardware requirements

Set host requirements in the job definition of a template or variant. For
example, this requests at least 50 GB of free disk and 16 GB of RAM.

```json
{
  "meta": {
    "system_requirements": {
      "disk_gb": 50,
      "ram_gb": 16
    }
  }
}
```

The deployment form uses these values for host availability and submission.
Users can edit them or choose **Reset to recommended** to restore the template
defaults. Use positive numbers for `disk_gb`, `ram_gb`, `logical_cores`,
`download_mbps` and `upload_mbps`. Use a version string such as `"12.8"` for
`cuda_driver_version` and a two-letter code such as `"NL"` for `country`.
`vram_total_mb` still filters GPU models separately. Unknown keys are ignored.

## Devnet Development

To run the dashboard against the devnet backend at `https://local.devnet.nosana.com`:

### Run

```bash
sudo npm run dev -- --dotenv .env.dev --host local.devnet.nosana.com --port 443 --https
```

The dashboard will be available at `https://local.devnet.nosana.com/`.
Your browser will show a self-signed certificate warning that you'll need to accept.
