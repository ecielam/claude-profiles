#!/usr/bin/env bun
/**
 * claude-profiles — Claude Code MAX multi-account profile switcher
 *
 * Manages named credential sets for switching between Anthropic MAX subscription accounts.
 *
 * Storage:
 *   ~/.claude/.credentials-<name>.json   — OAuth tokens (copy of .credentials.json)
 *   ~/.claude/.profile-<name>.json       — oauthAccount metadata from .claude.json
 *   ~/.claude/.active-profile            — plain text name of current profile
 *
 * Usage:
 *   claude-profiles save <name>
 *   claude-profiles switch <name>
 *   claude-profiles list
 *   claude-profiles current
 *   claude-profiles remove <name>
 *   claude-profiles doctor
 */

import { readFile, writeFile, copyFile, unlink, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

// ── Paths ──────────────────────────────────────────────────────────

const HOME = homedir();
const CLAUDE_DIR = join(HOME, ".claude");
const CREDENTIALS_PATH = join(CLAUDE_DIR, ".credentials.json");
const CLAUDE_JSON_PATH = join(HOME, ".claude.json");
const ACTIVE_PROFILE_PATH = join(CLAUDE_DIR, ".active-profile");

function credentialsPath(name: string): string {
  return join(CLAUDE_DIR, `.credentials-${name}.json`);
}

function profilePath(name: string): string {
  return join(CLAUDE_DIR, `.profile-${name}.json`);
}

// ── Helpers ────────────────────────────────────────────────────────

function validateName(name: string): void {
  if (!name) {
    console.error("Error: Profile name is required.");
    process.exit(1);
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
    console.error("Error: Profile name must be alphanumeric (hyphens and underscores allowed).");
    process.exit(1);
  }
}

function profileExists(name: string): boolean {
  return existsSync(credentialsPath(name)) && existsSync(profilePath(name));
}

async function listProfileNames(): Promise<string[]> {
  const files = await readdir(CLAUDE_DIR);
  const names = new Set<string>();
  for (const f of files) {
    const match = f.match(/^\.credentials-(.+)\.json$/);
    if (match) {
      const name = match[1];
      // Only include if both files exist
      if (existsSync(profilePath(name))) {
        names.add(name);
      }
    }
  }
  return [...names].sort();
}

async function getActiveProfile(): Promise<string | null> {
  try {
    const content = await readFile(ACTIVE_PROFILE_PATH, "utf-8");
    return content.trim() || null;
  } catch {
    return null;
  }
}

async function readJson(path: string): Promise<any> {
  return JSON.parse(await readFile(path, "utf-8"));
}

async function writeJson(path: string, data: any): Promise<void> {
  await writeFile(path, JSON.stringify(data, null, 2) + "\n");
}

// ── Commands ───────────────────────────────────────────────────────

async function save(name: string): Promise<void> {
  validateName(name);

  if (!existsSync(CREDENTIALS_PATH)) {
    console.error("Error: No credentials found at", CREDENTIALS_PATH);
    console.error("Log in to Claude Code first, then save the profile.");
    process.exit(1);
  }

  if (!existsSync(CLAUDE_JSON_PATH)) {
    console.error("Error: No .claude.json found at", CLAUDE_JSON_PATH);
    process.exit(1);
  }

  // Copy credentials
  await copyFile(CREDENTIALS_PATH, credentialsPath(name));

  // Extract and save oauthAccount
  const claudeJson = await readJson(CLAUDE_JSON_PATH);
  if (!claudeJson.oauthAccount) {
    console.error("Error: No oauthAccount found in .claude.json");
    process.exit(1);
  }
  await writeJson(profilePath(name), claudeJson.oauthAccount);

  // Mark as active
  await writeFile(ACTIVE_PROFILE_PATH, name);

  const email = claudeJson.oauthAccount.emailAddress || "unknown";
  console.log(`✓ Saved profile "${name}" (${email})`);
}

async function switchProfile(name: string): Promise<void> {
  validateName(name);

  if (!profileExists(name)) {
    console.error(`Error: Profile "${name}" not found.`);
    console.error("Available profiles:");
    const names = await listProfileNames();
    if (names.length === 0) {
      console.error("  (none — use 'save <name>' to create one)");
    } else {
      for (const n of names) console.error(`  - ${n}`);
    }
    process.exit(1);
  }

  // Auto-save current profile before switching
  const currentProfile = await getActiveProfile();
  if (currentProfile && existsSync(CREDENTIALS_PATH)) {
    await copyFile(CREDENTIALS_PATH, credentialsPath(currentProfile));
    try {
      const claudeJson = await readJson(CLAUDE_JSON_PATH);
      if (claudeJson.oauthAccount) {
        await writeJson(profilePath(currentProfile), claudeJson.oauthAccount);
      }
    } catch {
      // If .claude.json can't be read, skip auto-save of profile metadata
    }
  }

  // Load target credentials
  await copyFile(credentialsPath(name), CREDENTIALS_PATH);

  // Patch oauthAccount in .claude.json
  const profileData = await readJson(profilePath(name));
  const claudeJson = await readJson(CLAUDE_JSON_PATH);
  claudeJson.oauthAccount = profileData;
  await writeJson(CLAUDE_JSON_PATH, claudeJson);

  // Update active marker
  await writeFile(ACTIVE_PROFILE_PATH, name);

  const email = profileData.emailAddress || "unknown";
  console.log(`✓ Switched to profile "${name}" (${email})`);
  console.log("  New Claude Code sessions will use this account.");
}

async function list(): Promise<void> {
  const names = await listProfileNames();
  const active = await getActiveProfile();

  if (names.length === 0) {
    console.log("No profiles saved. Use 'save <name>' to create one.");
    return;
  }

  console.log("Claude Code profiles:\n");
  for (const name of names) {
    const marker = name === active ? " ← active" : "";
    try {
      const profile = await readJson(profilePath(name));
      const email = profile.emailAddress || "unknown";
      const display = profile.displayName ? ` (${profile.displayName})` : "";
      console.log(`  ${name === active ? "●" : "○"} ${name} — ${email}${display}${marker}`);
    } catch {
      console.log(`  ${name === active ? "●" : "○"} ${name} — (unreadable)${marker}`);
    }
  }
  console.log();
}

async function current(): Promise<void> {
  const active = await getActiveProfile();
  if (!active) {
    console.log("No active profile set.");
    return;
  }

  console.log(`Active profile: ${active}`);
  try {
    const profile = await readJson(profilePath(active));
    if (profile.emailAddress) console.log(`  Email: ${profile.emailAddress}`);
    if (profile.displayName) console.log(`  Name: ${profile.displayName}`);
    if (profile.organizationUuid) console.log(`  Org: ${profile.organizationUuid}`);
  } catch {
    console.log("  (profile metadata unreadable)");
  }
}

async function remove(name: string): Promise<void> {
  validateName(name);

  if (!profileExists(name)) {
    console.error(`Error: Profile "${name}" not found.`);
    process.exit(1);
  }

  const active = await getActiveProfile();
  if (name === active) {
    console.error(`Error: Cannot remove the active profile "${name}".`);
    console.error("Switch to a different profile first.");
    process.exit(1);
  }

  await unlink(credentialsPath(name));
  await unlink(profilePath(name));
  console.log(`✓ Removed profile "${name}"`);
}

async function doctor(): Promise<void> {
  console.log("Claude Profiles Health Check\n");
  let issues = 0;

  // Check main credentials exist
  if (existsSync(CREDENTIALS_PATH)) {
    console.log("  ✓ .credentials.json exists");
    try {
      const creds = await readJson(CREDENTIALS_PATH);
      const oauth = creds.claudeAiOauth;
      if (oauth) {
        if (oauth.expiresAt) {
          const expiresAt = new Date(oauth.expiresAt);
          const now = new Date();
          if (expiresAt < now) {
            console.log(`  ✗ Active credentials EXPIRED at ${expiresAt.toISOString()}`);
            issues++;
          } else {
            const hoursLeft = Math.round((expiresAt.getTime() - now.getTime()) / 3600000);
            console.log(`  ✓ Active credentials valid (expires in ${hoursLeft}h)`);
          }
        }
        if (oauth.subscriptionType) {
          console.log(`  ✓ Subscription: ${oauth.subscriptionType}`);
        }
        if (oauth.rateLimitTier) {
          console.log(`  ✓ Rate limit tier: ${oauth.rateLimitTier}`);
        }
      } else {
        console.log("  ✗ No claudeAiOauth key in credentials");
        issues++;
      }
    } catch {
      console.log("  ✗ .credentials.json is not valid JSON");
      issues++;
    }
  } else {
    console.log("  ✗ .credentials.json missing");
    issues++;
  }

  // Check .claude.json oauthAccount
  if (existsSync(CLAUDE_JSON_PATH)) {
    try {
      const claudeJson = await readJson(CLAUDE_JSON_PATH);
      if (claudeJson.oauthAccount) {
        console.log(`  ✓ oauthAccount present (${claudeJson.oauthAccount.emailAddress || "no email"})`);
      } else {
        console.log("  ✗ No oauthAccount in .claude.json");
        issues++;
      }
    } catch {
      console.log("  ✗ .claude.json is not valid JSON");
      issues++;
    }
  } else {
    console.log("  ✗ .claude.json missing");
    issues++;
  }

  // Check active profile
  const active = await getActiveProfile();
  if (active) {
    console.log(`  ✓ Active profile: ${active}`);
    if (!profileExists(active)) {
      console.log(`  ✗ Active profile "${active}" has missing files`);
      issues++;
    }
  } else {
    console.log("  ○ No active profile set (not an error if you haven't saved one yet)");
  }

  // Check all profiles
  const names = await listProfileNames();
  console.log(`\n  Profiles: ${names.length} found`);
  for (const name of names) {
    const marker = name === active ? " (active)" : "";
    try {
      const creds = await readJson(credentialsPath(name));
      const oauth = creds.claudeAiOauth;
      const profile = await readJson(profilePath(name));

      if (oauth?.expiresAt) {
        const expiresAt = new Date(oauth.expiresAt);
        const now = new Date();
        if (expiresAt < now) {
          console.log(`  ✗ ${name}${marker}: tokens EXPIRED (${profile.emailAddress || "?"})`);
          console.log(`    → Switch to this profile and re-login to refresh`);
          issues++;
        } else {
          const hoursLeft = Math.round((expiresAt.getTime() - now.getTime()) / 3600000);
          console.log(`  ✓ ${name}${marker}: ${profile.emailAddress || "?"} (valid ${hoursLeft}h)`);
        }
      } else {
        console.log(`  ? ${name}${marker}: no expiry info`);
      }
    } catch {
      console.log(`  ✗ ${name}${marker}: unreadable files`);
      issues++;
    }
  }

  // Check for orphaned files
  const files = await readdir(CLAUDE_DIR);
  const orphanedCreds = files.filter(f => {
    const m = f.match(/^\.credentials-(.+)\.json$/);
    return m && !existsSync(profilePath(m[1]));
  });
  const orphanedProfiles = files.filter(f => {
    const m = f.match(/^\.profile-(.+)\.json$/);
    return m && !existsSync(credentialsPath(m[1]));
  });

  if (orphanedCreds.length > 0) {
    console.log(`\n  ✗ Orphaned credential files (missing profile):`);
    for (const f of orphanedCreds) console.log(`    ${f}`);
    issues++;
  }
  if (orphanedProfiles.length > 0) {
    console.log(`\n  ✗ Orphaned profile files (missing credentials):`);
    for (const f of orphanedProfiles) console.log(`    ${f}`);
    issues++;
  }

  console.log(`\n${issues === 0 ? "✓ All healthy" : `✗ ${issues} issue(s) found`}`);
}

// ── CLI Router ─────────────────────────────────────────────────────

const [command, ...args] = process.argv.slice(2);

switch (command) {
  case "save":
    await save(args[0]);
    break;
  case "switch":
    await switchProfile(args[0]);
    break;
  case "list":
  case "ls":
    await list();
    break;
  case "current":
    await current();
    break;
  case "remove":
  case "rm":
    await remove(args[0]);
    break;
  case "doctor":
    await doctor();
    break;
  default:
    console.log(`claude-profiles — Claude Code MAX multi-account switcher

Usage:
  claude-profiles save <name>      Save current login as a named profile
  claude-profiles switch <name>    Switch to a different profile
  claude-profiles list             List all saved profiles
  claude-profiles current          Show the active profile
  claude-profiles remove <name>    Remove a saved profile
  claude-profiles doctor           Health check all profiles

Examples:
  claude-profiles save main        # Save current login as "main"
  claude-profiles save acme        # Save as "acme" after logging into that account
  claude-profiles switch main      # Switch back to main account
  claude-profiles list             # See all profiles`);
    if (command && command !== "help" && command !== "--help" && command !== "-h") {
      console.error(`\nUnknown command: ${command}`);
      process.exit(1);
    }
    break;
}
