export const helpText = `tinify-cli

Unofficial CLI for the Tinify API.

Usage:
  tinify login [--key <key>]
  tinify logout
  tinify config
  tinify usage
  tinify <file-or-dir...> [flags]

Commands:
  login                 Store an API key in local config
  logout                Remove the stored API key
  config                Show config path, key status, and cached monthly usage
  usage                 Show cached monthly Tinify API usage
  help                  Show this help

Flags:
  -r, --recursive       Walk directories recursively
  -o, --out-dir <dir>   Write files under another directory
  --format <format>     same, webp, avif, jpeg, png, or smallest (default: same)
  --suffix <text>       Add a suffix before the output extension (default: -tinified)
  --overwrite           Replace source files; only with --format same
  --background <color>  white, black, or #rrggbb for JPEG transparency fills
  --key <key>           Use this API key for the current command
  --config <path>       Use a custom config file
  --dry-run             Print planned outputs without API calls
  -q, --quiet           Print only errors
  -h, --help            Show this help
  --version             Show version`;
