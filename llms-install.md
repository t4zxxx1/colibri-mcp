# Installing Colibri (for AI agents such as Cline)

Colibri is a local MCP server that lets the agent drive the user's Chrome or Edge.
It needs **no API key, no account and no build step**.

## Requirements

- **Node.js 18 or newer** (`node --version`). `npx` comes with Node.
- **Google Chrome or Microsoft Edge** installed. Colibri finds it automatically.

## Steps

1. Open the MCP settings file of the client (for Cline: `cline_mcp_settings.json`, from *MCP Servers → Installed → Configure MCP Servers*).
2. Add this block inside `"mcpServers"`, keeping any servers already there:

   ```json
   "colibri": {
     "command": "npx",
     "args": ["-y", "@t4zxxx1/colibri-mcp"]
   }
   ```

   **On Windows**, if `npx` is not found, use instead:

   ```json
   "colibri": {
     "command": "cmd",
     "args": ["/c", "npx", "-y", "@t4zxxx1/colibri-mcp"]
   }
   ```

3. Save the file. The first start downloads the package, which can take up to a minute.
4. Check that the server `colibri` is connected and lists 8 tools (`browse_open`, `browse_do`, `browse_read`, `browse_view`, `browse_screenshot`, `browse_task`, `browse_search`, `browse_stats`).
5. Test it: call `browse_read` with `{"url": "https://example.com", "mode": "text"}`. The answer should contain "Example Domain".

## Notes for the agent

- Colibri never types passwords, OTPs, card numbers or IBANs (`!x` fields): ask the user to type them.
- Actions marked `!c` (submit, pay, delete, accept terms, upload) need the user's explicit OK before you repeat them with `"confirm": true`.
- Logins and CAPTCHAs are done by the user in the browser window Colibri opens.
