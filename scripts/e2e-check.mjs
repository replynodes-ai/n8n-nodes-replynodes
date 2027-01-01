// Checks the output of `n8n execute --rawOutput` and n8n's node type list in the e2e workflow.
// Only URL to Markdown runs without a credential; every other operation needs a ReplyNodes API key.
// Usage:
//   node scripts/e2e-check.mjs types <nodes.json> <workflow.json>...
//   node scripts/e2e-check.mjs free <n8n log file or execute stdout>
//   node scripts/e2e-check.mjs keyed <execution-output>
//   node scripts/e2e-check.mjs recipe <name> <execution-output>
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const [mode, ...args] = process.argv.slice(2);
const skipSearch = process.env.E2E_SKIP_SEARCH === 'true';

/**
 * `n8n execute --rawOutput` writes the run through n8n's logger, so with N8N_LOG_OUTPUT=file the
 * result is the message of the latest log entry that holds an execution. Plain stdout output works too.
 */
function readExecution(path) {
	const text = readFileSync(path, 'utf8');
	let run;
	for (const line of text.split('\n')) {
		const candidate = parseRun(line);
		if (candidate) run = candidate;
	}
	run ??= parseRun(text.slice(Math.max(0, text.indexOf('{'))));
	assert.ok(run, `${path}: no execution result found`);
	assert.equal(run.data.resultData.error, undefined, 'workflow failed');
	return run.data.resultData.runData;
}

function parseRun(text) {
	try {
		let value = JSON.parse(text);
		if (typeof value.message === 'string' && value.message.startsWith('{')) {
			value = JSON.parse(value.message);
		}
		return value?.data?.resultData ? value : undefined;
	} catch {
		return undefined;
	}
}

function items(runData, node) {
	const runs = runData[node];
	assert.ok(runs, `node "${node}" did not run`);
	assert.equal(
		runs[0].error,
		undefined,
		`node "${node}" errored: ${JSON.stringify(runs[0].error)}`,
	);
	return runs[0].data.main[0];
}

function ok(label) {
	console.log(`ok  ${label}`);
}

if (mode === 'types') {
	const [typesPath, ...workflows] = args;
	const list = JSON.parse(readFileSync(typesPath, 'utf8'));
	const known = new Map();
	for (const type of list) {
		const versions = Array.isArray(type.version) ? type.version : [type.version];
		known.set(type.name, [...(known.get(type.name) ?? []), ...versions]);
	}
	// Nodes loaded from n8n's custom folder are registered as CUSTOM.<name>.
	for (const name of ['CUSTOM.replyNodes', 'CUSTOM.replyNodesTool']) {
		assert.ok(known.has(name), `${name} is not registered`);
		ok(`registered: ${name}`);
	}
	let failed = false;
	for (const file of workflows) {
		const workflow = JSON.parse(readFileSync(file, 'utf8'));
		for (const node of workflow.nodes) {
			const versions = known.get(node.type);
			if (!versions || !versions.includes(node.typeVersion)) {
				failed = true;
				console.log(
					`BAD ${file}: ${node.name} uses ${node.type}@${node.typeVersion}; available: ${versions ? versions.join(', ') : 'none'}`,
				);
			}
		}
		if (!failed) ok(`types and versions valid: ${file}`);
	}
	process.exit(failed ? 1 : 0);
}

if (mode === 'free') {
	const run = readExecution(args[0]);

	for (const node of [
		'Get Brand Without Key',
		'Get Logo Image Without Key',
		'Get Logo Kit Without Key',
	]) {
		const [item] = items(run, node);
		assert.match(item.json.error, /needs a ReplyNodes API key/);
		ok(`${node}: clear error item, no request sent`);
	}

	const [md] = items(run, 'URL to Markdown');
	assert.equal(md.json.url, 'https://example.com/');
	assert.match(md.json.markdown, /^---/);
	ok(`URL to Markdown: ${md.json.markdown.length} chars with front matter`);

	if (!skipSearch) {
		const [search] = items(run, 'Search');
		assert.match(search.json.error, /needs a ReplyNodes API key/);
		ok('Search without a key: clear error item');
	}

	const [scrape] = items(run, 'Scrape');
	assert.match(scrape.json.error, /needs a ReplyNodes API key/);
	ok('Scrape without a key: clear error item');

	const [crawl] = items(run, 'Crawl Without Key');
	assert.match(crawl.json.error, /needs a ReplyNodes API key/);
	ok('Crawl Site without a key: clear error item');
	process.exit(0);
}

if (mode === 'keyed') {
	const run = readExecution(args[0]);
	for (const node of [
		'Get Fonts',
		'Get Styleguide',
		'Search Brands',
		'Map Site',
		'Crawl Site',
		'Search With Key',
		'Get Brand With Key',
		'Get Logo Image With Key',
		'Get Logo Kit With Key',
		'Scrape With Key',
	].filter((node) => !(skipSearch && node === 'Search With Key'))) {
		const [item] = items(run, node);
		assert.equal(item.json.error, undefined, `${node}: ${item.json.error}`);
		if (node === 'Scrape With Key') assert.equal(typeof item.json.data.markdown, 'string');
		if (node === 'Get Brand With Key') assert.equal(item.json.domain, 'n8n.io');
		if (node === 'Get Logo Image With Key') {
			assert.match(item.binary.data.mimeType, /^image\//);
			assert.equal(item.json.fileName, item.binary.data.fileName);
		}
		if (node === 'Get Logo Kit With Key') assert.ok(item.json.data, 'logo kit envelope');
		ok(`${node}: ${Object.keys(item.json).join(', ')}`);
	}

	// With a key present, input validation is reached and rejects a malformed domain.
	const [invalid] = items(run, 'Invalid Domain With Key');
	assert.match(invalid.json.error, /not a valid domain/);
	ok('Invalid domain with a key: clear error item');
	process.exit(0);
}

if (mode === 'recipe') {
	const [name, path] = args;
	const run = readExecution(path);
	if (name === 'url-to-markdown') {
		const output = items(run, 'URL to Markdown');
		assert.equal(output.length, 2);
		for (const item of output) assert.ok(item.json.markdown.length > 0);
	} else if (name === 'brand-lookup') {
		assert.equal(items(run, 'Get Brand').length, 2);
		assert.ok(items(run, 'Get Logo Image').every((item) => item.binary?.data));
	} else if (name === 'competitor-research') {
		const pages = items(run, 'Read Page');
		assert.ok(pages.length > 0 && pages.length <= 3);
		assert.ok(items(run, 'Get Brand').length === pages.length);
	} else {
		throw new Error(`unknown recipe ${name}`);
	}
	ok(`recipe ran: ${name}`);
	process.exit(0);
}

console.error(`unknown mode ${mode}`);
process.exit(2);
