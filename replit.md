# Canopy Auto Claim Bot

## Overview
Automated Node.js bot that claims daily rewards from Canopy Network rewards platform. Runs on a configurable schedule and sends Discord notifications for each claim attempt.

## Project Structure
- `index.js` - Main bot with API client, Discord logger, and scheduler
- `package.json` - Dependencies and scripts

## Dependencies
- **axios** - HTTP client for API requests
- **discord.js** - Discord webhook for notifications
- **node-schedule** - Cron job scheduling
- **dotenv** - Environment variable loading
- **ethers** - Ethereum utilities
- **siwe** - Sign-In with Ethereum support

## Configuration
Set these environment variables (secrets) in your Replit project:

**Required:**
- `USER_ID` - Your Canopy Network user ID
- `SESSION_TOKEN` - Session authentication token from Canopy Network
- `DISCORD_WEBHOOK_URL` - Discord webhook URL for status notifications

**Optional:**
- `PRIVATE_KEY` - Wallet private key for auto-refresh when session expires
- `JADWAL_WAKTU` - Cron schedule expression (default: `0 0 * * *` = daily at midnight)
- `ZONA_WAKTU` - Timezone name (default: `Asia/Jakarta`)

## Workflow & Execution
- Bot runs automatically via configured Node.js workflow
- Validates session on startup
- Runs claim cycle once immediately
- Schedules recurring claims per cron expression
- Sends success/failure notifications to Discord

## Auto-Refresh Feature
When `PRIVATE_KEY` is provided:
- **Automatic refresh**: If session expires (401/403), bot uses PRIVATE_KEY to regenerate token
- **Uses ethers.js**: Signs refresh message with wallet to get new session token
- **Seamless retries**: Automatically retries claim after successful refresh
- **Fallback**: If refresh fails, falls back to manual token update in .env

Without PRIVATE_KEY:
- Bot logs warning and requires manual token refresh

## Response Handling
Bot detects successful claims when API returns:
- Status 200 OK
- `ok: true` field OR message containing "added to queue"

Discord notifications show:
- ✅ Daily Check In - with completion message
- 💰 Rewards Claimed - with confirmation message
- 🔄 Session Refreshed - when auto-refresh succeeds
- ⚠️ Warnings - for partial failures or API issues
