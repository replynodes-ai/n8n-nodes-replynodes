# ReplyNodes for n8n

Give your n8n workflows and AI agents clean web data. Turn any URL into Markdown, get a company's logo, colors, and fonts from its domain, and search, scrape, map, or crawl the web.

It works as a free logo API with quick sign-up for a key and 500 free credits. Brand data works the same way: **Get Brand, Get Logo Image, Get Logo Kit, and every other operation except URL to Markdown need a ReplyNodes API key.** **URL to Markdown needs no API key or signup.**

[ReplyNodes](https://replynodes.com?utm_source=n8n&utm_medium=integration&utm_campaign=n8n-readme) is a web data API and MCP server built for AI agents.

## Install

On a self-hosted n8n instance:

1. Go to **Settings > Community Nodes**.
2. Click **Install**.
3. Enter `@replynodes/n8n-nodes-replynodes` and confirm.

The **ReplyNodes** node then shows up in the node panel. See n8n's [community node installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) for details.

## Credentials

URL to Markdown is the only operation that works without a credential. Every other operation, including Get Brand, Get Logo Image, and Get Logo Kit, needs a ReplyNodes API key, and the node stops with a clear error before sending anything if none is set. A key takes a quick sign-up and comes with 500 free credits.

To get one:

1. [Create a free ReplyNodes account](https://platform.replynodes.com/sign-up?utm_source=n8n&utm_medium=integration&utm_campaign=n8n-readme).
2. Copy an API key from [your API keys page](https://platform.replynodes.com/api-keys?utm_source=n8n&utm_medium=integration&utm_campaign=n8n-readme).
3. In n8n, open the ReplyNodes node, choose **Create new credential**, and paste the key.

The key is sent only to the ReplyNodes hosts that take it: `api.replynodes.com`, `brand.replynodes.com`, and `img.replynodes.com`. It is never sent to `md.replynodes.com` (URL to Markdown) or to any other host, and requests that carry the key do not follow redirects. n8n tests the key against a status endpoint that uses no credits.

## Operations

| Resource | Operation | What you get | API key |
| --- | --- | --- | --- |
| Web | URL to Markdown | The main content of a page as clean Markdown | Not needed (free daily allowance) |
| Brand | Get Brand | Name, description, logos, colors, fonts, and social links for a domain | Required |
| Brand | Get Logo Image | The logo as an image file (n8n binary data) | Required |
| Brand | Get Logo Kit | Logo, favicon, and social image URLs as JSON | Required |
| Web | Search | Ranked web results with title, URL, and snippet | Required |
| Web | Scrape | One page as Markdown plus metadata, links, and images | Required |
| Brand | Get Fonts | Font families and where they are used | Required |
| Brand | Get Styleguide | Colors, typography, spacing, and component styles | Required |
| Brand | Search Brands | Companies matching a name, with domain and logo | Required |
| Web | Map Site | All the URLs of a website | Required |
| Web | Crawl Site | The content of up to 50 pages, following links from a start URL | Required |

URL to Markdown's free limit is per caller per UTC day. When you hit it, the node tells you when it resets and how to get a key. Keyed operations use credits from your ReplyNodes account. See the [ReplyNodes docs](https://docs.replynodes.com?utm_source=n8n&utm_medium=integration&utm_campaign=n8n-readme) for current pricing.

Domain fields accept either `stripe.com` or a full URL like `https://stripe.com/pricing`. URL fields add `https://` if you leave it out.

## Examples

Copy a workflow below and paste it into an empty n8n canvas (Ctrl+V or Cmd+V).

More complete workflows are in [`recipes/`](recipes/): URL to Markdown, brand lookup, competitor research, and an AI agent with ReplyNodes tools. Import one with **Workflows > Import from File**. Every recipe node except URL to Markdown needs a ReplyNodes credential: that covers Search, Get Brand, and Get Logo Image.

### 1. Read a web page as Markdown

Manual Trigger, then URL to Markdown. The output has `url` and `markdown` fields, ready to pass to an LLM node.

```json
{
  "nodes": [
    { "parameters": {}, "name": "Start", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 0] },
    {
      "parameters": { "resource": "web", "operation": "urlToMarkdown", "url": "https://n8n.io" },
      "name": "URL to Markdown", "type": "@replynodes/n8n-nodes-replynodes.replyNodes", "typeVersion": 1, "position": [220, 0]
    }
  ],
  "connections": { "Start": { "main": [[{ "node": "URL to Markdown", "type": "main", "index": 0 }]] } }
}
```

### 2. Look up a company's brand and logo

Get Brand returns colors, fonts, and logo URLs. Get Logo Image returns the logo file itself, which you can upload to Google Drive, Slack, or a CMS. Both need a ReplyNodes credential (see [Credentials](#credentials)); select it on each node after pasting.

```json
{
  "nodes": [
    { "parameters": {}, "name": "Start", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 0] },
    {
      "parameters": { "resource": "brand", "operation": "getBrand", "domain": "stripe.com" },
      "name": "Get Brand", "type": "@replynodes/n8n-nodes-replynodes.replyNodes", "typeVersion": 1, "position": [220, -100]
    },
    {
      "parameters": { "resource": "brand", "operation": "getLogoImage", "domain": "stripe.com" },
      "name": "Get Logo Image", "type": "@replynodes/n8n-nodes-replynodes.replyNodes", "typeVersion": 1, "position": [220, 100]
    }
  ],
  "connections": {
    "Start": { "main": [[
      { "node": "Get Brand", "type": "main", "index": 0 },
      { "node": "Get Logo Image", "type": "main", "index": 0 }
    ]] }
  }
}
```

### 3. Search the web, then read the top result

Search returns ranked results. The second node reads the first result's URL as Markdown. Search needs a ReplyNodes credential (see [Credentials](#credentials)); URL to Markdown does not.

```json
{
  "nodes": [
    { "parameters": {}, "name": "Start", "type": "n8n-nodes-base.manualTrigger", "typeVersion": 1, "position": [0, 0] },
    {
      "parameters": { "resource": "web", "operation": "search", "text": "n8n community nodes", "options": { "limit": 3 } },
      "name": "Search", "type": "@replynodes/n8n-nodes-replynodes.replyNodes", "typeVersion": 1, "position": [220, 0]
    },
    {
      "parameters": { "resource": "web", "operation": "urlToMarkdown", "url": "={{ $json.data.data[0].url }}" },
      "name": "Read Top Result", "type": "@replynodes/n8n-nodes-replynodes.replyNodes", "typeVersion": 1, "position": [440, 0]
    }
  ],
  "connections": {
    "Start": { "main": [[{ "node": "Search", "type": "main", "index": 0 }]] },
    "Search": { "main": [[{ "node": "Read Top Result", "type": "main", "index": 0 }]] }
  }
}
```

## Use it as an AI Agent tool

The node works as a tool for n8n's **AI Agent** node, so your agent can read pages, look up brands, and search the web on its own.

1. Add an **AI Agent** node and connect a chat model.
2. Under **Tools**, click **+** and search for **ReplyNodes**.
3. Pick an operation, such as URL to Markdown. To let the agent fill a field, click the sparkle icon next to it (**Let the model define this parameter**).
4. Add one ReplyNodes tool per operation the agent should have.

Every operation has a description that tells the agent what it returns and whether it needs an API key. All of them do except URL to Markdown, so give each ReplyNodes tool a credential.

**Self-hosted n8n 1.x:** older versions only show community nodes as AI tools when n8n runs with this environment variable. Current n8n 2.x versions don't need it.

```sh
N8N_COMMUNITY_PACKAGES_ALLOW_TOOL_USAGE=true
```

Get Logo Image returns a file, which AI agents can't read. Use Get Brand or Get Logo Kit as tools instead.

## Errors and limits

- **Free daily limit reached (429):** this applies to URL to Markdown. The error says when the limit resets (UTC midnight). Sign up for an API key for higher limits.
- **API key missing or rejected (401):** brand, logo, search, and scrape operations need a valid key. The node reports a missing key before sending a request.
- **Temporarily unavailable (5xx):** usually brief. Turn on **Retry On Fail** in the node settings.
- **Invalid domain or URL:** fails before any request is sent.
- Turn on **Continue On Fail** to keep processing the other items. Failed items get an `error` field.

## Privacy

The node only calls ReplyNodes hosts (`md.`, `brand.`, `img.`, and `api.replynodes.com`), and only when your workflow runs an operation. Your API key goes only to `api.`, `brand.`, and `img.replynodes.com`, never to `md.`. Each request includes an `x-replynodes-source: n8n` header and the node version, so ReplyNodes can count usage from n8n. It sends no other telemetry or identifiers. Requests sent with an `X-ReplyNodes-Analytics: exclude` header are left out of ReplyNodes usage analytics; the node's own test runs use it.

## Development

See [`agents.md`](agents.md) for setup, tests, and lint.

A Zapier integration is planned separately.

## License

[MIT](LICENSE)
