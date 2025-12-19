# Canopy Auto Claim Bot

## Overview
This is a Node.js bot that automatically claims daily rewards from Canopy Network. It runs on a schedule (cron job) and sends notifications to Discord via webhook.

## Project Structure
- `index.js` - Main bot logic containing the claim functionality and scheduler
- `package.json` - Node.js dependencies and scripts

## Dependencies
- axios - HTTP client for API requests
- discord.js - Discord webhook integration
- node-schedule - Cron-style job scheduling
- dotenv - Environment variable management
- ethers - Ethereum utilities
- siwe - Sign-In with Ethereum

## Required Environment Variables (Secrets)
The bot requires the following secrets to be set:
- `USER_ID` - Your Canopy Network user ID
- `SESSION_TOKEN` - Your session authentication token
- `DISCORD_WEBHOOK_URL` - Discord webhook URL for notifications

Optional:
- `JADWAL_WAKTU` - Cron schedule (default: `0 0 * * *` = midnight daily)
- `ZONA_WAKTU` - Timezone (default: `Asia/Jakarta`)

## How It Works
1. Bot validates the session token on startup
2. Runs initial claim immediately
3. Schedules recurring claims based on cron expression
4. Sends status notifications to Discord webhook

## Running
The bot runs automatically via the configured workflow.
